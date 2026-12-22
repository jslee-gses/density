"""eFUA 경계(GHS-FUA R2019A)를 GeoJSON으로 옮기고, 고정 경계 안에서 두 격자의 2025년 지표를 집계한다."""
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


def zonal(geom, grids, left, top):
    x0, y0, x1, y1 = geom.bounds
    c0, c1 = int(np.floor((x0 - left) / 1000)), int(np.ceil((x1 - left) / 1000))
    r0, r1 = int(np.floor((top - y1) / 1000)), int(np.ceil((top - y0) / 1000))
    m = geometry_mask([geom], (r1 - r0, c1 - c0), from_origin(left + c0 * 1000, top - r0 * 1000, 1000, 1000), invert=True)
    res = []
    for g in grids:
        p = g[r0:r1, c0:c1][m].astype("f8")
        s = p.sum()
        res.append((s, float((p * p).sum() / s) if s else 0.0))      # 인구, 체감밀도(1km 인구가중)
    return int(m.sum()), res


def rasterize_mask(gpkg: str, shape_, left, top) -> np.ndarray:
    """경계 안이면 1인 1km 격자. eFUA는 원래 1km 셀을 묶어 만든 경계라 손실이 없다."""
    with fiona.open(gpkg) as src:
        geoms = [f["geometry"] for f in src]
    return rasterize(((g, 1) for g in geoms), out_shape=shape_, transform=from_origin(left, top, 1000, 1000), dtype="uint8")


def to_lonlat(x, y):
    lat, k = moll_row_params(np.asarray(y))
    return np.round(np.asarray(x) * k, 3), np.round(lat, 3)


def build(gpkg: str, grids, left, top, out: str) -> list[dict]:
    feats, props = [], []
    with fiona.open(gpkg) as src:
        for f in src:
            a, g = f["properties"], shape(f["geometry"])
            area, ((p, pw), (w, ww)) = zonal(g, grids, left, top)
            c = g.representative_point()
            lon, lat = to_lonlat([c.x], [c.y])
            q = {"id": int(a["eFUA_ID"]), "name": a["eFUA_name"], "iso": a["Cntry_ISO"],
                 "country": re.sub(r"(?<=[a-z])(?=[A-Z])", " ", a["Cntry_name"] or ""),
                 "area": area, "area_src": a["FUA_area"], "p15": round(a["FUA_p_2015"]),
                 "uca": a["UC_area"], "ucp": round(a["UC_p_2015"]), "ucn": int(a["UC_num"]),
                 "ghs": round(p), "wup": round(w), "pwd_ghs": round(pw), "pwd_wup": round(ww),
                 "lon": float(lon[0]), "lat": float(lat[0])}
            props.append(q)
            feats.append({"type": "Feature", "id": q["id"], "properties": {"id": q["id"]},
                          "geometry": transform(to_lonlat, g).__geo_interface__})
    with open(out, "w", encoding="utf-8") as f:
        json.dump({"type": "FeatureCollection", "features": feats}, f, ensure_ascii=False, separators=(",", ":"))
    return props
