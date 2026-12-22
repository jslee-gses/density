"""전체 산출물 생성: python pipeline/build.py --pop A.tif --wup B.tif --fua C.gpkg --wupcity D.shp --wupdb F.csv.gz --uc E.gpkg --out web/public/data

--only-boundaries를 붙이면 격자 타일은 그대로 두고 도시 경계와 국가 집중도만 다시 만든다.
countries.geojson은 web에서 npm run basemap으로 먼저 만든다.
"""
from __future__ import annotations
import argparse
import json
from pathlib import Path
import boundaries
import columns
import nations
import tiles
import wup_history
from grid import load

SIZES = (50, 25, 10)


def main():
    ap = argparse.ArgumentParser()
    for k in ("pop", "wup", "fua", "wupcity", "wupdb", "uc", "out"):
        ap.add_argument("--" + k, required=True)
    ap.add_argument("--only-boundaries", action="store_true")
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    g1, left, top, t1 = load(a.pop)
    g2, l2, tp2, t2 = load(a.wup)
    if (left, top, g1.shape) != (l2, tp2, g2.shape):
        raise ValueError("두 격자의 범위가 다릅니다")
    cells, titles = boundaries.build({"efua": list(boundaries.read_efua(a.fua)), "wup": list(boundaries.read_wup(a.wupcity, wup_history.names(a.wupdb))),
                      "uc": list(boundaries.read_uc(a.uc))}, [g1, g2], left, top, out)
    if a.only_boundaries:
        del g1, g2
        nations.build(out / "countries.geojson", cells, titles, {"ghs": a.pop, "wup": a.wup}, left, top, out)
        return
    meta = {"year": 2025, "totals": {"ghs": t1, "wup": t2}, "dmax": tiles.DMAX}

    def save_columns(suffix, layers):
        """layers: {km: (lon, lat, area, [ghs, wup])}"""
        res = {}
        for km, (lon, lat, area, vals) in layers.items():
            res[str(km)] = {**columns.write(out / f"cells_{km}km{suffix}.bin", lon, lat, vals),
                            "area": float(area.mean()), "sums": [float(v.sum()) for v in vals]}
            print(km, "km", suffix, res[str(km)]["count"], res[str(km)]["sums"], flush=True)
        return res

    meta["columns"] = save_columns("", {km: columns.aggregate([g1, g2], left, top, km) for km in SIZES})
    size = g1.shape
    del g1, g2                                    # 전 지구 격자는 장당 2.6GB이므로 이후는 하나씩 처리한다
    mask = boundaries.rasterize_mask(a.fua, size, left, top)
    print("eFUA 셀", int(mask.sum()), "타일", tiles.build_mask(mask, left, top, str(out / "efua_mask.pmtiles"), "efua"), flush=True)
    inside = {}
    for key, src in (("ghs", a.pop), ("wup", a.wup)):
        g = load(src)[0]
        print(key, tiles.build(g, left, top, str(out / f"{key}_2025.pmtiles"), key), "tiles", flush=True)
        for y in range(0, size[0], 512):          # 경계 밖을 0으로 바꾸고 같은 합산을 반복한다
            g[y:y + 512] *= mask[y:y + 512]
        for km in SIZES:
            lon, lat, area, (v,) = columns.aggregate([g], left, top, km)
            inside.setdefault(km, (lon, lat, area, []))[3].append(v)
        del g
    meta["columns_efua"] = save_columns("_efua", inside)
    meta["totals_efua"] = dict(zip(("ghs", "wup"), meta["columns_efua"]["10"]["sums"]))
    nations.build(out / "countries.geojson", cells, titles, {"ghs": a.pop, "wup": a.wup}, left, top, out)
    (out / "meta.json").write_text(json.dumps(meta, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    main()
