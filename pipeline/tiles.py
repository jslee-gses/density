"""1km 격자를 Web Mercator PMTiles로 만든다. 픽셀 값은 밀도의 로그 부호화(8비트 회색조 PNG).

0=무인구, 1~255 -> 1~400,000명/km² 로그 등간격. 한 단계는 약 5%이므로 복원 오차는 ±2.6% 이내다.
z7은 원본 셀의 최근린값, 그 이하는 하위 4픽셀의 평균이다.
"""
from __future__ import annotations
import cv2
import numpy as np
from pmtiles.tile import Compression, TileType, zxy_to_tileid
from pmtiles.writer import Writer
from grid import lat_to_moll

DMAX = 400_000.0
MAXZ = 7


def encode(d: np.ndarray) -> np.ndarray:
    v = np.zeros(d.shape, "u1")
    m = d >= 0.5
    v[m] = np.clip(np.rint(1 + 254 * np.log(np.maximum(d[m], 1)) / np.log(DMAX)), 1, 255)
    return v


def decode(v):
    v = np.asarray(v, "f8")
    return np.where(v == 0, 0, np.exp((v - 1) / 254 * np.log(DMAX)))


def _write(tiles: dict[int, bytes], path: str, meta: dict):
    with open(path, "wb") as f:
        w = Writer(f)
        for t in sorted(tiles):
            w.write_tile(t, tiles[t])
        w.finalize({"tile_type": TileType.PNG, "tile_compression": Compression.NONE,
                    "min_zoom": 0, "max_zoom": MAXZ, "min_lon_e7": -1800000000, "min_lat_e7": -850000000,
                    "max_lon_e7": 1800000000, "max_lat_e7": 850000000, "center_zoom": 2,
                    "center_lon_e7": 1270000000, "center_lat_e7": 375000000}, meta)
    return len(tiles)


def build_mask(mask: np.ndarray, left: float, top: float, path: str, name: str) -> int:
    """0/1 격자를 최근린 표본으로 타일화한다(경계 안 = 255)."""
    tiles: dict[int, bytes] = {}
    for z in range(MAXZ + 1):
        n = 2 ** z * 256
        lon = (np.arange(n) + 0.5) / n * 360 - 180
        y, kx = lat_to_moll(np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * (np.arange(n) + 0.5) / n)))))
        ri = np.clip(np.floor((top - y) / 1000).astype("i8"), 0, mask.shape[0] - 1)
        for ty in range(2 ** z):
            strip = np.stack([mask[ri[j]].take(np.floor((lon * kx[j] - left) / 1000).astype("i8"), mode="clip")
                              for j in range(ty * 256, ty * 256 + 256)]) * np.uint8(255)
            for tx in np.flatnonzero(strip.any(0).reshape(-1, 256).any(1)):
                ok, buf = cv2.imencode(".png", strip[:, tx * 256:(tx + 1) * 256], [cv2.IMWRITE_PNG_COMPRESSION, 9])
                tiles[zxy_to_tileid(z, int(tx), ty)] = buf.tobytes()
    return _write(tiles, path, {"name": name, "encoding": "mask"})


def build_bits(bits: np.ndarray, left: float, top: float, path: str, name: str) -> int:
    """16비트 격자를 최근린 표본으로 타일화한다. PNG의 R에 아래 8비트, G에 위 8비트를 넣는다."""
    tiles: dict[int, bytes] = {}
    for z in range(MAXZ + 1):
        n = 2 ** z * 256
        lon = (np.arange(n) + 0.5) / n * 360 - 180
        y, kx = lat_to_moll(np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * (np.arange(n) + 0.5) / n)))))
        ri = np.clip(np.floor((top - y) / 1000).astype("i8"), 0, bits.shape[0] - 1)
        for ty in range(2 ** z):
            strip = np.stack([bits[ri[j]].take(np.floor((lon * kx[j] - left) / 1000).astype("i8"), mode="clip")
                              for j in range(ty * 256, ty * 256 + 256)])
            for tx in np.flatnonzero(strip.any(0).reshape(-1, 256).any(1)):
                t = strip[:, tx * 256:(tx + 1) * 256]
                bgr = np.dstack([np.zeros_like(t), t >> 8, t & 255]).astype("u1")
                ok, buf = cv2.imencode(".png", bgr, [cv2.IMWRITE_PNG_COMPRESSION, 9])
                tiles[zxy_to_tileid(z, int(tx), ty)] = buf.tobytes()
    return _write(tiles, path, {"name": name, "encoding": "bits16"})


def build(grid: np.ndarray, left: float, top: float, path: str, name: str) -> int:
    n = 2 ** MAXZ * 256
    lon = (np.arange(n) + 0.5) / n * 360 - 180
    lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * (np.arange(n) + 0.5) / n))))
    y, kx = lat_to_moll(lat)
    ri = np.floor((top - y) / 1000).astype("i8")
    tiles: dict[int, bytes] = {}

    def emit(z, ty, strip):
        enc = encode(strip)
        for tx in np.flatnonzero(enc.any(0).reshape(-1, 256).any(1)):
            ok, buf = cv2.imencode(".png", enc[:, tx * 256:(tx + 1) * 256], [cv2.IMWRITE_PNG_COMPRESSION, 9])
            tiles[zxy_to_tileid(z, int(tx), ty)] = buf.tobytes()

    half = np.zeros((n // 2, n // 2), "f4")
    for ty in range(2 ** MAXZ):
        strip = np.zeros((256, n), "f4")
        for j in range(256):
            r = ri[ty * 256 + j]
            if 0 <= r < grid.shape[0]:
                c = np.floor((lon * kx[ty * 256 + j] - left) / 1000).astype("i8")
                strip[j] = grid[r].take(c, mode="clip")
        emit(MAXZ, ty, strip)
        half[ty * 128:(ty + 1) * 128] = cv2.resize(strip, (n // 2, 128), interpolation=cv2.INTER_AREA)
    a = half
    for z in range(MAXZ - 1, -1, -1):
        for ty in range(2 ** z):
            emit(z, ty, a[ty * 256:(ty + 1) * 256])
        if z:
            a = cv2.resize(a, (a.shape[1] // 2, a.shape[0] // 2), interpolation=cv2.INTER_AREA)
    return _write(tiles, path, {"name": name, "encoding": "log8", "dmax": DMAX})
