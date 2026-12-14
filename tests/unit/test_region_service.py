import json

from services.region_service import RegionIndex, summarize_cluster_regions


def _square(min_x, min_y, max_x, max_y):
    ring = [
        [min_x, min_y],
        [max_x, min_y],
        [max_x, max_y],
        [min_x, max_y],
        [min_x, min_y],
    ]
    return {"type": "Polygon", "coordinates": [ring]}


def test_region_lookup_and_cluster_aggregation(tmp_path):
    payload = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {"code": "11", "name": "Provinsi Uji", "level": "province"},
                "geometry": _square(0, 0, 2, 2),
            },
            {
                "type": "Feature",
                "properties": {"code": "11.01", "name": "Kabupaten A", "level": "regency"},
                "geometry": _square(0, 0, 1, 1),
            },
            {
                "type": "Feature",
                "properties": {"code": "11.02", "name": "Kabupaten B", "level": "regency"},
                "geometry": _square(1, 0, 2, 1),
            },
        ],
    }
    path = tmp_path / "wilayah.geojson"
    path.write_text(json.dumps(payload), encoding="utf-8")
    index = RegionIndex.load(path)

    assert index.lookup_regency(0.2, 0.2)["regency"] == "Kabupaten A"
    assert index.lookup_regency(0.2, 0.2)["province"] == "Provinsi Uji"
    assert index.lookup_regency(1.8, 0.8) is None

    rows = [
        (0, 0.2, 0.2),
        (0, 0.4, 0.6),
        (0, 0.4, 1.4),
        (-1, 0.2, 0.2),
        (1, 8.0, 8.0),
    ]
    summaries = summarize_cluster_regions(rows, index, top_n=2)

    assert [item["cluster_id"] for item in summaries] == [0, 1]
    first = summaries[0]
    assert first["total_points"] == 3
    assert first["mapped_points"] == 3
    assert first["unmapped_points"] == 0
    assert first["top_province"]["name"] == "Provinsi Uji"
    assert first["top_province"]["count"] == 3
    assert first["top_regency"]["name"] == "Kabupaten A"
    assert first["top_regency"]["count"] == 2
    assert [item["name"] for item in first["regencies"]] == ["Kabupaten A", "Kabupaten B"]

    second = summaries[1]
    assert second["total_points"] == 1
    assert second["mapped_points"] == 0
    assert second["unmapped_points"] == 1
    assert second["provinces"] == []
    assert second["regencies"] == []
