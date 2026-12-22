"""GHSL 1km Mollweide 격자 공용 도구. 좌표·면적·입출력을 한곳에 둔다."""
from __future__ import annotations
import numpy as np
import rasterio

R = 6378137.0                       # ESRI:54009(World Mollweide)의 구 반지름
SQRT2 = np.sqrt(2.0)


def moll_row_params(y: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """북거 y(m) -> (위도°, 1m당 경도°). Mollweide는 한 행에서 경도가 x에 비례한다."""
    s = np.clip(np.asarray(y, "f8") / (SQRT2 * R), -1, 1)
    th = np.arcsin(s)
    lat = np.degrees(np.arcsin(np.clip((2 * th + np.sin(2 * th)) / np.pi, -1, 1)))
    with np.errstate(divide="ignore"):
        k = np.degrees(np.pi / (2 * SQRT2 * R * np.cos(th)))
    return lat, k


def lat_to_moll(lat: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """위도° -> (y(m), 경도 1°당 x(m))."""
    phi = np.radians(np.asarray(lat, "f8"))
    th = phi.copy()
    for _ in range(60):
        d = (2 * th + np.sin(2 * th) - np.pi * np.sin(phi)) / np.maximum(2 + 2 * np.cos(2 * th), 1e-12)
        th -= d
        if np.max(np.abs(d)) < 1e-13:
            break
    return SQRT2 * R * np.sin(th), np.radians(2 * SQRT2 * R * np.cos(th) / np.pi)


def load(path: str) -> tuple[np.ndarray, float, float, float]:
    """인구 격자 -> (float32 배열, 좌단 x, 상단 y, 전체 합계). NoData와 음수는 0."""
    with rasterio.open(path) as d:
        if d.res != (1000.0, 1000.0) or "54009" not in d.crs.to_string():
            raise ValueError(f"1km Mollweide(ESRI:54009) 격자가 아닙니다: {path}")
        out = np.zeros(d.shape, "f4")
        total = 0.0
        for y in range(0, d.height, 512):
            h = min(512, d.height - y)
            a = d.read(1, window=((y, y + h), (0, d.width)))
            a[~np.isfinite(a) | (a < 0)] = 0
            total += float(a.sum())
            out[y:y + h] = a
        return out, d.bounds.left, d.bounds.top, total
