"""국가별 인구 집중도. 세 도시 경계와 두 격자를 같은 국가 구분으로 계산한다.

국가 구분: Natural Earth 1:50m 국경을 1km 격자로 바꾼다. 해안선이 단순화되어 바다로 빠진 셀은 가까운 국가에 붙인다.
국경을 넘는 도시: 셀 단위로 나누어 각 국가에 속한 부분만 센다. 5만 명 미만이고 본체도 아닌 조각은 버린다.

지표
  p1/pop   수위도시 인구 비중 (분모는 전국 인구라 경계를 바꿔도 같다)
  p1/p2    1·2위 도시 배율
  hhi      도시 인구 비중의 제곱합 (분모는 그 경계의 도시 인구 합)
  half     인구 절반이 사는 땅의 비율. 밀도가 높은 셀부터 채운 값으로 도시 경계와 무관하다.
"""
from __future__ import annotations
import json
import cv2
import numpy as np
import pycountry
from rasterio.features import rasterize
from rasterio.transform import from_origin
import shapely
from shapely.geometry import shape
from shapely.ops import transform
from boundaries import KEYS
from grid import lat_to_moll, load

MIN_PART = 50_000
TOP = 8


def label_grid(path, size, left, top, reach=25):
    """(국가 번호 격자 uint8, 국가 속성, 국가별 육지 셀 수)"""
    feats = json.load(open(path, encoding="utf-8"))["features"]

    def project(x, y):
        yy, k = lat_to_moll(np.asarray(y))
        return np.asarray(x) * k, yy
    shapes = [(transform(project, shapely.segmentize(shapely.make_valid(shape(f["geometry"])), 0.2)), f["properties"]["i"]) for f in feats]
    lab = rasterize(shapes, out_shape=size, transform=from_origin(left, top, 1000, 1000), dtype="uint8")
    land = np.bincount(lab.ravel(), minlength=256) if lab.size < 1e8 else sum(np.bincount(lab[y:y + 512].ravel(), minlength=256) for y in range(0, size[0], 512))
    k = np.ones((3, 3), "u1")
    for _ in range(reach):                         # 빈 셀만 이웃 국가 번호로 채운다
        d = cv2.dilate(lab, k)
        for y in range(0, size[0], 512):
            a, b = lab[y:y + 512], d[y:y + 512]
            np.copyto(a, b, where=a == 0)
    return lab, [f["properties"] for f in feats], land


def half_area(p: np.ndarray, land: int) -> float:
    """인구 절반을 담는 가장 적은 셀 수 / 육지 셀 수"""
    if not len(p) or not land:
        return 0.0
    s = np.sort(p.astype("f8"))[::-1]
    return float((np.searchsorted(np.cumsum(s), s.sum() / 2) + 1) / max(land, len(p)))


def city_system(pops: np.ndarray) -> dict:
    """도시 인구 배열 -> 도시 수, 합, HHI, 상위 도시 순번"""
    o = np.argsort(-pops, kind="stable")
    s = float(pops.sum())
    return {"n": int(len(pops)), "sum": round(s), "hhi": round(float(((pops / s) ** 2).sum()), 4) if s else 0, "order": o[:TOP]}


def build(countries_path, cells: dict, titles: dict, sources: dict, left, top, out):
    """cells: {경계: [도시별 셀 번호]}, titles: {경계: [도시 이름]}, sources: {"ghs": tif, "wup": tif}"""
    recs, lab = None, None
    for key, src in sources.items():
        g = load(src)[0]
        if lab is None:
            lab, props, land = label_grid(countries_path, g.shape, left, top)
            recs = []
            for p in props:
                c = pycountry.countries.get(numeric=str(p["num"]).zfill(3)) if p["num"] else None
                recs.append({"i": p["i"], "a2": c.alpha_2 if c else {"Kosovo": "XK"}.get(p["name"], ""), "name": p["name"],
                             "area": int(land[p["i"]]), "pop": {}, "half": {}, "b": {b: {} for b in KEYS}})
        flat, lf = g.ravel(), lab.ravel()
        idx = np.concatenate([np.flatnonzero(g[y:y + 512].ravel() > 0) + y * g.shape[1] for y in range(0, g.shape[0], 512)])
        pop, who = flat[idx], lf[idx]
        o = np.argsort(who, kind="stable")
        pop, who = pop[o], who[o]
        edge = np.searchsorted(who, np.arange(257))
        print(key, "국가 미지정 인구", float(pop[:edge[1]].sum(dtype="f8")), flush=True)
        for r in recs:
            p = pop[edge[r["i"]]:edge[r["i"] + 1]]
            r["pop"][key], r["half"][key] = round(float(p.sum(dtype="f8"))), round(half_area(p, r["area"]), 5)
        del idx, pop, who, o
        for b in KEYS:
            city = np.repeat(np.arange(len(cells[b])), [len(c) for c in cells[b]])
            c = np.concatenate(cells[b])
            m = np.bincount(city * 256 + lf[c], weights=flat[c], minlength=len(cells[b]) * 256).reshape(-1, 256)
            m[(m < MIN_PART) & (m < m.max(1, keepdims=True))] = 0
            if b == "uc" and key == "ghs":         # 연도별 계산(history.py)에서 쓸 국가별 몫
                tot = np.bincount(city, weights=flat[c], minlength=len(cells[b]))
                ci, ni = np.nonzero(m)
                (out / "uc_parts.json").write_text(json.dumps([[int(n), int(i), round(float(m[i, n] / tot[i]), 5)] for i, n in zip(ci, ni) if n], separators=(",", ":")))
            for r in recs:
                v = m[:, r["i"]]
                ids = np.flatnonzero(v)
                s = city_system(v[ids])
                s["top"] = [[int(ids[j]), round(float(v[ids[j]]))] for j in s.pop("order")]
                r["b"][b][key] = s
        del g, flat
    recs = [r for r in recs if r["pop"]["ghs"] > 0]
    need = {b: sorted({t[0] for r in recs for s in r["b"][b].values() for t in s["top"]}) for b in KEYS}
    (out / "nations.json").write_text(json.dumps(
        {"countries": recs, "names": {b: {i: titles[b][i] for i in need[b]} for b in KEYS}}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return recs
