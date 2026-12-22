"""1975~2030년 국가 집중도와 도시중심부 인구.

도시: GHS-UCDB R2024A의 GH_POP_TOT (2025년 경계를 고정하고 GHS-POP을 연도별로 집계한 값)
국가: UN WPP 2022. GHS-POP과 같은 기준이다. 2025년 격자 합계에 WPP의 증가 배율을 곱해 국가 구분을 맞춘다.
      R 패키지 wpp2022의 연간 자료는 12월 31일 기준이라 앞뒤 두 해를 평균해 7월 1일로 바꾼다.

python pipeline/history.py --uc GHS_UCDB_GLOBE_R2024A.gpkg --wpp wpp2022/data --data web/public/data
"""
from __future__ import annotations
import argparse
import json
from pathlib import Path
import fiona
import numpy as np
import pandas as pd
import pyreadr

YEARS = list(range(1975, 2031, 5))
LAYER = "GHSL_UCDB_THEME_GHSL_GLOBE_R2024A"
MIN_CITY = 50_000
TOP = 6


def uc_series(gpkg, ids):
    """도시중심부 순번 순서의 (도시 수 × 연도) 인구"""
    pos, out = {v: i for i, v in enumerate(ids)}, np.zeros((len(ids), len(YEARS)))
    with fiona.open(gpkg, layer=LAYER) as src:
        for f in src:
            p = f["properties"]
            out[pos[int(p["ID_UC_G0"])]] = [p[f"GH_POP_TOT_{y}"] or 0 for y in YEARS]
    return out


def wpp_growth(folder, years=YEARS):
    """{국가 숫자 코드: 2025년을 1로 둔 연도별 인구 배율}"""
    est = pyreadr.read_r(str(Path(folder) / "popAge1dt.rda"))["popAge1dt"].groupby(["country_code", "year"], observed=True)["pop"].sum()
    prj = pyreadr.read_r(str(Path(folder) / "popproj1dt.rda"))["popproj1dt"].set_index(["country_code", "year"])[["popM", "popF"]].sum(axis=1)   # 중위 전망
    dec = pd.concat([est, prj[~prj.index.isin(est.index)]]).unstack("year")
    mid = pd.DataFrame({y: (dec[y - 1] + dec[y]) / 2 for y in years})
    return {int(k): (r / r[2025]).to_numpy() for k, r in mid.iterrows()}


def systems(pop_year: np.ndarray, ids: np.ndarray):
    """한 국가·한 해의 도시 체계. 5만 명 이상인 곳만 세고, 없으면 가장 큰 곳 하나를 남긴다."""
    k = pop_year >= MIN_CITY
    if not k.any():
        k = pop_year == pop_year.max()
    v, i = pop_year[k], ids[k]
    s, o = v.sum(), np.argsort(-v, kind="stable")[:TOP]
    return {"n": int(k.sum()), "sum": round(float(s)), "hhi": round(float(((v / s) ** 2).sum()), 4) if s else 0,
            "top": [[int(i[j]), round(float(v[j]))] for j in o]}


def main():
    ap = argparse.ArgumentParser()
    for k in ("uc", "wpp", "data"):
        ap.add_argument("--" + k, required=True)
    a = ap.parse_args()
    D = Path(a.data)
    uc = json.loads((D / "cities.json").read_text(encoding="utf-8"))["uc"]
    f = {n: i for i, n in enumerate(uc["fields"])}
    ser = uc_series(a.uc, [r[f["id"]] for r in uc["rows"]])
    now = ser[:, YEARS.index(2025)]
    print("2025년 인구 최대 차이", np.max(np.abs(now - [r[f["pop_ghs"]] for r in uc["rows"]])))
    nat = json.loads((D / "nations.json").read_text(encoding="utf-8"))
    parts = json.loads((D / "uc_parts.json").read_text())           # [국가 번호, 도시중심부 순번, 2025년 인구 중 몫]
    g = wpp_growth(a.wpp)
    num = {c["properties"]["i"]: c["properties"]["num"] for c in json.loads((D / "countries.geojson").read_text(encoding="utf-8"))["features"]}
    num.update({c["i"]: "412" for c in nat["countries"] if c["name"] == "Kosovo"})
    P = np.array(parts)
    out, used, miss = {}, set(), []
    for c in nat["countries"]:
        q = P[P[:, 0] == c["i"]]
        k = g.get(int(num[c["i"]] or 0))
        if k is None:
            miss.append((c["name"], c["pop"]["ghs"]))
            continue
        if not len(q):
            continue
        ids = q[:, 1].astype(int)
        y = [systems(ser[ids, j] * q[:, 2], ids) for j in range(len(YEARS))]
        used |= {t[0] for s in y for t in s["top"]}
        out[c["i"]] = {"pop": [round(c["pop"]["ghs"] * v) for v in k], "y": y}
    print("WPP에 없는 지역", miss)
    names = {i: uc["rows"][i][f["name"]] for i in sorted(used)}
    (D / "history.json").write_text(json.dumps({"years": YEARS, "countries": out, "names": names}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (D / "uc_history.json").write_text(json.dumps({"years": YEARS, "unit": 100, "pop": np.rint(ser / 100).astype(int).tolist()}, separators=(",", ":")))


if __name__ == "__main__":
    main()
