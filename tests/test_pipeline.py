import sys
from pathlib import Path
import numpy as np
import pyproj
from shapely.geometry import box
sys.path.insert(0, str(Path(__file__).parents[1] / "pipeline"))
import boundaries, columns, history, nations, tiles
from grid import lat_to_moll, moll_row_params

P = pyproj.Transformer.from_crs(4326, "ESRI:54009", always_xy=True)


def test_mollweide_matches_proj():
    lon, lat = np.array([127.0, -74, 151.2, -179]), np.array([37.55, 40.7, -33.9, 71])
    x, y = P.transform(lon, lat)
    la, k = moll_row_params(y)
    assert np.allclose(la, lat, atol=1e-6) and np.allclose(x * k, lon, atol=1e-6)
    yy, kx = lat_to_moll(lat)
    assert np.allclose(yy, y, atol=0.01) and np.allclose(kx * lon, x, atol=0.01)


def test_columns_preserve_population():
    g = np.zeros((18000, 36082), "f4")
    x, y = P.transform(126.98, 37.57)
    g[int((9e6 - y) / 1000), int((x + 18041000) / 1000)] = 12345
    lon, lat, area, (v,) = columns.aggregate([g], -18041000, 9e6, 50)
    i = v.argmax()
    assert v.sum() == 12345 and abs(lon[i] - 126.98) < .4 and abs(lat[i] - 37.57) < .3
    assert np.allclose(area[np.abs(lat) < 80], 2500, rtol=.02)


def test_encoding_error_within_3_percent():
    d = np.geomspace(1, 350000, 5000)
    assert np.max(np.abs(tiles.decode(tiles.encode(d)) / d - 1)) < .03
    assert tiles.encode(np.array([0.0, 0.2]))[0] == 0


def test_zonal_counts_only_cells_inside_polygon():
    g = np.ones((100, 100), "f4") * 10
    c = boundaries.cells_in(box(10000, -40000, 30000, -20000), 0, 0, 100)
    assert len(c) == 400 and boundaries.zonal(c, g) == (4000, 10)


def test_link_picks_largest_shared_population():
    w = np.array([[1, 1, 50, 5, 0, 7]], "f4")
    a = [np.array([0, 1, 2, 3]), np.array([5])]
    b = [np.array([0, 1]), np.array([2]), np.array([3, 5])]
    best, inside = boundaries.link(a, b, w)
    assert list(best) == [1, 2] and list(inside) == [2, 1]
    best, _ = boundaries.link([np.array([4])], [np.array([4])], w)   # 인구 0인 겹침은 연결하지 않는다
    assert list(best) == [-1]


def test_mask_grid_equals_polygon_cells(tmp_path):
    import fiona
    p = str(tmp_path / "a.gpkg")
    with fiona.open(p, "w", driver="GPKG", crs="ESRI:54009", schema={"geometry": "Polygon", "properties": {}}) as f:
        f.write({"type": "Feature", "geometry": box(2000, -5000, 6000, -1000).__geo_interface__, "properties": {}})
    m = boundaries.rasterize_mask(p, (10, 10), 0, 0)
    assert m.sum() == 16 and m[1:5, 2:6].all()


def test_half_area_and_city_system():
    p = np.array([1, 1, 1, 1, 6, 0.0001], "f4")
    assert nations.half_area(p, 100) == 0.01                 # 가장 조밀한 셀 하나가 절반을 넘는다
    s = nations.city_system(np.array([10.0, 60, 30]))
    assert s["n"] == 3 and s["hhi"] == 0.46 and list(s["order"]) == [1, 2, 0]


def test_history_counts_only_cities_of_that_year():
    s = history.systems(np.array([30_000, 200_000, 100_000.0]), np.array([7, 8, 9]))
    assert s["n"] == 2 and s["top"] == [[8, 200000], [9, 100000]] and s["hhi"] == 0.5556
    assert history.systems(np.array([10_000, 20_000.0]), np.array([1, 2]))["top"] == [[2, 20000]]


def test_extent_bits_and_tile_roundtrip(tmp_path):
    import cv2, fiona, wup_history
    from pmtiles.reader import MmapSource, Reader
    x, y = P.transform(127.0, 37.5)
    x, y = np.floor(x / 1000) * 1000, np.floor(y / 1000) * 1000
    p = str(tmp_path / "a.gpkg")
    with fiona.open(p, "w", driver="GPKG", crs="ESRI:54009", schema={"geometry": "Polygon", "properties": {"Year": "int"}}) as f:
        for yr, r in ((1975, 20000), (2050, 60000)):
            f.write({"type": "Feature", "geometry": box(x - r, y - r, x + r, y + r).__geo_interface__, "properties": {"Year": yr}})
    b = wup_history.extent_bits(p)
    assert np.count_nonzero(b & 1) == 1600 and np.count_nonzero(b & 0x8000) == 14400
    out = str(tmp_path / "t.pmtiles")
    tiles.build_bits(b, wup_history.LEFT, wup_history.TOP, out, "t")
    n = 2 ** 7
    X, Y = (127 + 180) / 360 * n, (0.5 - np.log(np.tan(np.pi / 4 + np.radians(37.5) / 2)) / (2 * np.pi)) * n
    with open(out, "rb") as f:
        t = cv2.imdecode(np.frombuffer(Reader(MmapSource(f)).get(7, int(X), int(Y)), "u1"), cv2.IMREAD_COLOR)
    v = t[int(Y % 1 * 256), int(X % 1 * 256)]
    assert int(v[2]) | int(v[1]) << 8 == 0x8001
