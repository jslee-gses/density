"""UN WUP 2025의 1975~2050년 도시 자료: 국가 집중도, 도시별 인구·면적, 연도별 도시 범위.

도시 번호(City_Code)는 GHS-WUP-MTUC의 ID_UC_G0와 같다. 인구와 면적은 연중앙(Mid-Year) 값이다.
전국 인구는 UN WPP 2024의 증가 배율을 2025년 GHS-WUP-POP 국가 합계에 곱한다.

python pipeline/wup_history.py --wupdb WUP2025-DB-...csv.gz --wupcity ...MTUC...shp --wpp wpp2024/data --data web/public/data
"""
from __future__ import annotations
import argparse
import json
from pathlib import Path
import fiona
import numpy as np
import pandas as pd
from rasterio.features import rasterize
from rasterio.transform import from_origin

YEARS = list(range(1975, 2051, 5))
SIZE, LEFT, TOP = (18000, 36082), -18041000.0, 9000000.0


def read_db(path, cols=("LocID", "Location", "City_Code", "City_Name", "Year", "PWCent_Latitude", "PWCent_Longitude", "Pop", "AREA_km2")):
    d = pd.read_csv(path, usecols=list(cols), low_memory=False)
    return d[d.Year.isin(YEARS)]


def names(path) -> dict:
    d = read_db(path, ("Location", "City_Code", "City_Name", "Year"))
    return {int(c): (n, l) for c, n, l in d.drop_duplicates("City_Code")[["City_Code", "City_Name", "Location"]].itertuples(index=False)}


def extent_bits(shp, left=LEFT, top=TOP, size=SIZE) -> np.ndarray:
    """셀마다 연도별 도시 포함 여부. n번째 비트 = YEARS[n]"""
    geoms = {y: [] for y in YEARS}
    with fiona.open(shp) as src:
        for f in src:
            if f["properties"]["Year"] in geoms:
                geoms[f["properties"]["Year"]].append(f["geometry"])
    bits = np.zeros(size, "u2")
    for n, y in enumerate(YEARS):
        m = rasterize(((g, 1) for g in geoms.pop(y)), out_shape=size, transform=from_origin(left, top, 1000, 1000), dtype="uint8")
        print(y, "도시 셀", int(np.count_nonzero(m)), flush=True)
        for r in range(0, size[0], 512):
            bits[r:r + 512] |= m[r:r + 512].astype("u2") << n
    return bits


def main():
    from history import systems, wpp_growth
    import tiles
    ap = argparse.ArgumentParser()
    for k in ("wupdb", "wupcity", "wpp", "data"):
        ap.add_argument("--" + k, required=True)
    a = ap.parse_args()
    D = Path(a.data)
    d = read_db(a.wupdb)
    pop = d.pivot(index="City_Code", columns="Year", values="Pop").reindex(columns=YEARS) * 1000
    area = d.pivot(index="City_Code", columns="Year", values="AREA_km2").reindex(columns=YEARS)
    print("UN 도시 면적 합", {y: round(float(area[y].sum())) for y in (1975, 2000, 2025, 2050)})

    w = json.loads((D / "cities.json").read_text(encoding="utf-8"))["wup"]
    ids = [r[0] for r in w["rows"]]
    P, A = pop.reindex(ids), area.reindex(ids)
    pack = lambda f, k: [[None if np.isnan(v) else int(round(v / k)) for v in r] for r in f.to_numpy()]
    (D / "wup_history.json").write_text(json.dumps({"years": YEARS, "unit": 100, "pop": pack(P, 100), "area": pack(A, 1)}, separators=(",", ":")))

    # 2025년에 없는 도시는 순번을 뒤에 이어 붙인다.
    pos = {c: i for i, c in enumerate(ids)}
    meta = d.sort_values("Year").drop_duplicates("City_Code", keep="last").set_index("City_Code")
    order = np.array([pos.setdefault(int(c), len(pos)) for c in pop.index])
    back = {i: c for c, i in pos.items()}
    loc = meta.LocID.reindex(pop.index).to_numpy()
    V = np.nan_to_num(pop.to_numpy())
    nat = json.loads((D / "nations.json").read_text(encoding="utf-8"))
    num = {c["properties"]["i"]: c["properties"]["num"] for c in json.loads((D / "countries.geojson").read_text(encoding="utf-8"))["features"]}
    g, out, used = wpp_growth(a.wpp, YEARS), {}, set()
    for c in nat["countries"]:
        n = 412 if c["name"] == "Kosovo" else int(num[c["i"]] or 0)
        q = loc == n
        if n not in g or not q.any():
            continue
        y = []
        for j in range(len(YEARS)):
            k = q & (V[:, j] > 0)
            y.append(systems(V[k, j], order[k]) if k.any() else {"n": 0, "sum": 0, "hhi": 0, "top": []})
        used |= {t[0] for s in y for t in s["top"]}
        out[c["i"]] = {"pop": [round(c["pop"]["wup"] * v) for v in g[n]], "y": y}
    print("국가", len(out), "국가 화면에 없는 UN 지역", sorted(set(meta[~meta.LocID.isin([412 if c['name'] == 'Kosovo' else int(num[c['i']] or 0) for c in nat['countries'] if c['i'] in out])].Location)))
    extra = {i: [meta.City_Name[back[i]], round(float(meta.PWCent_Longitude[back[i]]), 3), round(float(meta.PWCent_Latitude[back[i]]), 3)] for i in sorted(used) if i >= len(ids)}
    (D / "history_wup.json").write_text(json.dumps({"years": YEARS, "countries": out, "names": {i: meta.City_Name[back[i]] if back[i] in meta.index else "" for i in sorted(used)}, "extra": extra},
                                                   ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("확장 타일", tiles.build_bits(extent_bits(a.wupcity), LEFT, TOP, str(D / "wup_extent.pmtiles"), "wup_extent"))


if __name__ == "__main__":
    main()
