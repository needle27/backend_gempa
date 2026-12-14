from flask import Flask

import routes.public_historical as public_historical
from services.exceptions import NotFoundError


SAMPLE = [
    {
        "run_id": 19,
        "cluster_id": 0,
        "total_points": 10,
        "mapped_points": 7,
        "unmapped_points": 3,
        "provinces": [
            {"name": "Nusa Tenggara Barat", "code": "52", "count": 7, "percentage": 70.0}
        ],
        "regencies": [
            {"name": "Kabupaten Dompu", "code": "52.05", "count": 4, "percentage": 40.0}
        ],
        "top_province": {"name": "Nusa Tenggara Barat", "code": "52", "count": 7, "percentage": 70.0},
        "top_regency": {"name": "Kabupaten Dompu", "code": "52.05", "count": 4, "percentage": 40.0},
    }
]


def _client(monkeypatch, service):
    monkeypatch.setattr(public_historical, "WebGISService", service)
    app = Flask("cluster-regions-api-test")
    app.register_blueprint(public_historical.public_historical_bp)
    return app.test_client()


def test_cluster_regions_endpoint_returns_success_envelope(monkeypatch):
    class Service:
        def get_cluster_regions(self, *, top_n=5):
            assert top_n == 3
            return SAMPLE

    response = _client(monkeypatch, Service).get("/api/cluster-wilayah?top=3")

    assert response.status_code == 200
    body = response.get_json()
    assert body["meta"]["status"] == "success"
    assert body["meta"]["count"] == 1
    assert body["data"] == SAMPLE


def test_cluster_regions_endpoint_rejects_invalid_top(monkeypatch):
    class Service:
        def get_cluster_regions(self, *, top_n=5):
            raise AssertionError("service should not be called for invalid input")

    response = _client(monkeypatch, Service).get("/api/cluster-wilayah?top=99")

    assert response.status_code == 422
    assert response.get_json()["meta"]["code"] == "VALIDATION_ERROR"


def test_cluster_regions_endpoint_maps_missing_active_run(monkeypatch):
    class Service:
        def get_cluster_regions(self, *, top_n=5):
            raise NotFoundError("Belum ada hasil DBSCAN yang dipublikasikan.")

    response = _client(monkeypatch, Service).get("/api/cluster-wilayah")

    assert response.status_code == 404
    assert response.get_json()["meta"]["code"] == "NOT_FOUND"
