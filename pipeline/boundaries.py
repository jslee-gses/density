"""세 도시 경계(eFUA, WUP 2025 도시, GHSL 도시중심부)를 같은 규칙으로 집계하고 서로 연결한다.

집계: 셀 중심이 경계 안에 있는 1km 셀의 인구, 면적(셀 수), 체감밀도 Σp²/Σp
연결: 두 경계가 공유하는 셀의 GHS-POP 인구가 가장 큰 상대를 같은 도시로 본다.
"""
from __future__ import annotations
import json
import re
import fiona
import numpy as np
from rasterio.features import geometry_mask, rasterize
from rasterio.transform import from_origin
from shapely.geometry import shape
from shapely.ops import transform
from grid import moll_row_params

KEYS = ("efua", "wup", "uc")
FIELDS = ["id", "name", "country", "area", "pop_ghs", "pop_wup", "pwd_ghs", "pwd_wup", "lon", "lat"]


def read_efua(path):
    with fiona.open(path) as src:
        for f in src:
            a = f["properties"]
            yield {"id": int(a["eFUA_ID"]), "name": a["eFUA_name"] or "", "area_src": a["FUA_area"], "alias": "",
                   "country": re.sub(r"(?<=[a-z])(?=[A-Z])", " ", a["Cntry_name"] or ""), "geom": shape(f["geometry"])}


def read_uc(path, layer="GHSL_UCDB_THEME_GENERAL_CHARACTERISTICS_GLOBE_R2024A"):
    clean = lambda s: "" if s in (None, "", "N/A", "NaN") else str(s).strip()
    with fiona.open(path, layer=layer) as src:
        for f in src:
            a = f["properties"]
            yield {"id": int(a["ID_UC_G0"]), "name": clean(a["GC_UCN_MAI_2025"]), "alias": clean(a["GC_UCN_LIS_2025"]),
                   "country": clean(a["GC_CNT_GAD_2025"]), "area_src": a["GC_UCA_KM2_2025"], "pop_src": a["GC_POP_TOT_2025"],
                   "geom": shape(f["geometry"])}


def read_wup(path, names, year=2025):
    """시계열 경계에서 한 해만 읽는다. 이 배포물에는 이름이 없어 UN WUP 2025의 {도시 번호: (이름, 국가)}를 붙인다."""
    with fiona.open(path) as src:
        for f in src:
            if f["properties"]["Year"] == year:
                i = int(f["properties"]["ID_UC_G0"])
                name, loc = names.get(i, ("", ""))
                yield {"id": i, "name": name, "country": "", "loc": loc, "alias": "", "geom": shape(f["geometry"])}


def cells_in(geom, left, top, ncols):
    """경계 안 1km 셀의 일련번호"""
    x0, y0, x1, y1 = geom.bounds
    c0, c1 = int(np.floor((x0 - left) / 1000)), int(np.ceil((x1 - left) / 1000))
    r0, r1 = int(np.floor((top - y1) / 1000)), int(np.ceil((top - y0) / 1000))
    m = geometry_mask([geom], (r1 - r0, c1 - c0), from_origin(left + c0 * 1000, top - r0 * 1000, 1000, 1000), invert=True)
    r, c = np.nonzero(m)
    return (r + r0).astype("i8") * ncols + c + c0


def zonal(cells, grid):
    p = grid.ravel()[cells].astype("f8")
    s = p.sum()
    return float(s), float((p * p).sum() / s) if s else 0.0


def link(cells_a, cells_b, weight):
    """a의 각 도시에 대해 (공유 인구가 가장 큰 b의 순번 또는 -1, 인구 절반 이상이 a 안에 있는 b의 수)"""
    ia, ib = (np.repeat(np.arange(len(c)), [len(x) for x in c]) for c in (cells_a, cells_b))
    ca, cb = np.concatenate(cells_a), np.concatenate(cells_b)
    common, pa, pb = np.intersect1d(ca, cb, return_indices=True)
    w = weight.ravel()[common].astype("f8")
    pair, inv = np.unique(ia[pa] * len(cells_b) + ib[pb], return_inverse=True)
    shared = np.bincount(inv, weights=w)
    a, b = pair // len(cells_b), pair % len(cells_b)
    best = np.full(len(cells_a), -1)
    o = np.argsort(shared, kind="stable")
    best[a[o]] = b[o]                              # 큰 값이 나중에 덮어쓴다
    best[a[shared <= 0]] = np.where(np.isin(a[shared <= 0], a[shared > 0]), best[a[shared <= 0]], -1)
    tot = np.array([weight.ravel()[c].sum(dtype="f8") for c in cells_b])
    inside = np.bincount(a[shared >= 0.5 * np.maximum(tot[b], 1e-9)], minlength=len(cells_a))
    return best, inside


def rasterize_mask(gpkg: str, shape_, left, top) -> np.ndarray:
    """경계 안이면 1인 1km 격자. eFUA는 원래 1km 셀을 묶어 만든 경계라 손실이 없다."""
    with fiona.open(gpkg) as src:
        geoms = [f["geometry"] for f in src]
    return rasterize(((g, 1) for g in geoms), out_shape=shape_, transform=from_origin(left, top, 1000, 1000), dtype="uint8")


def to_lonlat(x, y):
    lat, k = moll_row_params(np.asarray(y))
    return np.round(np.asarray(x) * k, 3), np.round(lat, 3)


def build(sources: dict, grids, left, top, out):
    """sources: {key: 레코드 목록}. {key}.geojson과 cities.json을 쓰고 (도시별 셀, 도시 이름)을 돌려준다."""
    ncols, cells = grids[0].shape[1], {}
    for key in KEYS:
        feats, cells[key] = [], []
        for q in sources[key]:
            g = q.pop("geom")
            c = cells_in(g, left, top, ncols)
            cells[key].append(c)
            q["area"] = len(c)
            for name, grid in zip(("ghs", "wup"), grids):
                p, pw = zonal(c, grid)
                q["pop_" + name], q["pwd_" + name] = round(p), round(pw)
            pt = g.representative_point()
            lon, lat = to_lonlat([pt.x], [pt.y])
            q["lon"], q["lat"] = float(lon[0]), float(lat[0])
            feats.append({"type": "Feature", "properties": {"id": q["id"]}, "geometry": transform(to_lonlat, g).__geo_interface__})
        with open(out / f"{key}.geojson", "w", encoding="utf-8") as f:
            json.dump({"type": "FeatureCollection", "features": feats}, f, separators=(",", ":"))
        print(key, len(feats), flush=True)
    links = {(a, b): link(cells[a], cells[b], grids[0]) for a in KEYS for b in KEYS if a != b}
    for i, q in enumerate(sources["wup"]):         # 국가 표기는 다른 경계와 맞추고, UN에 없는 도시만 이름을 빌린다
        for other in ("uc", "efua"):
            j = links["wup", other][0][i]
            if j >= 0:
                q["name"], q["country"] = q["name"] or sources[other][j]["name"], q["country"] or sources[other][j]["country"]
        q["country"] = q["country"] or q["loc"]
    doc = {}
    for a in KEYS:
        others = [b for b in KEYS if b != a]
        doc[a] = {"fields": FIELDS + others + ["n_" + b for b in others] + (["alias"] if a == "uc" else []),
                  "rows": [[q[f] for f in FIELDS] + [int(links[a, b][0][i]) for b in others] + [int(links[a, b][1][i]) for b in others]
                           + ([q["alias"]] if a == "uc" else []) for i, q in enumerate(sources[a])]}
    (out / "cities.json").write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return cells, {b: [q["name"] for q in sources[b]] for b in KEYS}
