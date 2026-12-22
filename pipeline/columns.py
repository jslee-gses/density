"""1km 격자를 약 50·25·10km 정방형 셀로 합산해 3차원 기둥용 이진 파일로 만든다.

위도를 등간격 행으로 자르고 행마다 셀 수를 달리해 셀 면적을 거의 같게 유지한다.
레코드 16바이트(little-endian): lon f32, lat f32, GHS-POP 명 f32, GHS-WUP-POP 명 f32
"""
from __future__ import annotations
import numpy as np
from grid import moll_row_params

KM_PER_DEG = np.pi * 6371.0072 / 180


def layout(size_km: float):
    rows = int(round(180 * KM_PER_DEG / size_km))
    dlat = 180 / rows
    edges = 90 - dlat * np.arange(rows + 1)
    s = np.sin(np.radians(edges))
    ring = 2 * np.pi * 6371.0072 ** 2 * (s[:-1] - s[1:])       # 행 면적 km²
    ncol = np.maximum(1, np.round(ring / size_km ** 2)).astype("i8")
    return dlat, ncol, np.concatenate([[0], np.cumsum(ncol)]), ring / ncol


def aggregate(grids: list[np.ndarray], left: float, top: float, size_km: float):
    dlat, ncol, off, area = layout(size_km)
    out = [np.zeros(off[-1], "f8") for _ in grids]
    x = left + (np.arange(grids[0].shape[1]) + 0.5) * 1000
    lat, k = moll_row_params(top - (np.arange(grids[0].shape[0]) + 0.5) * 1000)
    for i in range(grids[0].shape[0]):
        nz = np.flatnonzero(np.logical_or.reduce([g[i] > 0 for g in grids]))
        if not len(nz):
            continue
        r = min(int((90 - lat[i]) / dlat), len(ncol) - 1)
        lon = np.clip(x[nz] * k[i], -180, 179.999999)
        c = ((lon + 180) / 360 * ncol[r]).astype("i8")
        for o, g in zip(out, grids):
            o[off[r]:off[r + 1]] += np.bincount(c, weights=g[i, nz], minlength=ncol[r])
    row = np.repeat(np.arange(len(ncol)), ncol)
    col = np.arange(off[-1]) - off[row]
    lon = (col + 0.5) / ncol[row] * 360 - 180
    return lon, 90 - (row + 0.5) * dlat, area[row], out


def write(path, lon, lat, vals, min_pop=1.0, block_deg=15):
    """인구가 있는 셀만 15° 블록 순서로 기록하고 블록 색인을 돌려준다."""
    keep = np.maximum(*vals) >= min_pop
    lon, lat, vals = lon[keep], lat[keep], [v[keep] for v in vals]
    b = ((lat + 90) // block_deg).astype("i4") * 100 + ((lon + 180) // block_deg).astype("i4")
    o = np.argsort(b, kind="stable")
    np.stack([lon[o], lat[o], vals[0][o], vals[1][o]], 1).astype("<f4").tofile(path)
    ub, start, n = np.unique(b[o], return_index=True, return_counts=True)
    return {"count": int(len(o)), "blocks": [
        [int(u % 100 * block_deg - 180 + block_deg / 2), float(u // 100 * block_deg - 90 + block_deg / 2), int(s), int(c)]
        for u, s, c in zip(ub, start, n)]}
