"""전체 산출물 생성: python pipeline/build.py --pop A.tif --wup B.tif --fua C.gpkg --out web/public/data"""
from __future__ import annotations
import argparse
import json
from pathlib import Path
import boundaries
import columns
import tiles
from grid import load


def main():
    ap = argparse.ArgumentParser()
    for k in ("pop", "wup", "fua", "out"):
        ap.add_argument("--" + k, required=True)
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    g1, left, top, t1 = load(a.pop)
    g2, l2, tp2, t2 = load(a.wup)
    if (left, top, g1.shape) != (l2, tp2, g2.shape):
        raise ValueError("두 격자의 범위가 다릅니다")
    meta = {"year": 2025, "totals": {"ghs": t1, "wup": t2}, "dmax": tiles.DMAX, "columns": {}}
    for km in (50, 25, 10):
        lon, lat, area, vals = columns.aggregate([g1, g2], left, top, km)
        meta["columns"][str(km)] = {**columns.write(out / f"cells_{km}km.bin", lon, lat, vals),
                                    "area": float(area.mean()), "sums": [float(v.sum()) for v in vals]}
        print(km, "km", meta["columns"][str(km)]["count"], meta["columns"][str(km)]["sums"], flush=True)
    props = boundaries.build(a.fua, [g1, g2], left, top, str(out / "efua.geojson"))
    (out / "efua.json").write_text(json.dumps(props, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("eFUA", len(props), flush=True)
    del g1, g2                                    # 전 지구 격자는 장당 2.6GB이므로 타일은 하나씩 만든다
    for key, src in (("ghs", a.pop), ("wup", a.wup)):
        g = load(src)[0]
        print(key, tiles.build(g, left, top, str(out / f"{key}_2025.pmtiles"), key), "tiles", flush=True)
        del g
    (out / "meta.json").write_text(json.dumps(meta, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    main()
