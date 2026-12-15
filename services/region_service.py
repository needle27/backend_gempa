"""Pure-Python administrative region lookup for DBSCAN cluster summaries.

The bundled GeoJSON is a simplified copy of AlfianAliM/Indonesia-GeoJSON
(derived from Peta Nusa / Laravel Nusa, Kepmendagri No. 300.2.2-2138/2025,
MIT license). It is used only to annotate published DBSCAN clusters; it does
not change the dataset, memberships, or any research result.
"""

from collections import Counter, defaultdict
from functools import lru_cache
from math import floor
from pathlib import Path

import json


REGION_GEOJSON = (
    Path(__file__).resolve().parents[1]
    / "data"
    / "regions"
    / "indonesia_admin_simplified.geojson"
)
GRID_SIZE_DEGREES = 1.0


class _PolygonArea:
    __slots__ = ("outer", "holes", "min_x", "max_x", "min_y", "max_y")

    def __init__(self, coordinates):
        self.outer = [(float(x), float(y)) for x, y in coordinates[0]]
        self.holes = [
            [(float(x), float(y)) for x, y in ring] for ring in coordinates[1:]
        ]
        xs = [point[0] for point in self.outer]
        ys = [point[1] for point in self.outer]
        self.min_x, self.max_x = min(xs), max(xs)
        self.min_y, self.max_y = min(ys), max(ys)

    def contains(self, x, y):
        if not (self.min_x <= x <= self.max_x and self.min_y <= y <= self.max_y):
            return False
        if not _point_in_ring(x, y, self.outer):
            return False
        return not any(_point_in_ring(x, y, hole) for hole in self.holes)


class _FeatureArea:
    __slots__ = ("name", "code", "level", "polygons", "min_x", "max_x", "min_y", "max_y")

    def __init__(self, properties, geometry):
        self.name = str(properties["name"])
        self.code = str(properties["code"])
        self.level = str(properties.get("level", ""))
        if geometry["type"] == "Polygon":
            polygons = [geometry["coordinates"]]
        else:
            polygons = geometry["coordinates"]
        self.polygons = [_PolygonArea(coordinates) for coordinates in polygons]
        self.min_x = min(polygon.min_x for polygon in self.polygons)
        self.max_x = max(polygon.max_x for polygon in self.polygons)
        self.min_y = min(polygon.min_y for polygon in self.polygons)
        self.max_y = max(polygon.max_y for polygon in self.polygons)

    def contains(self, x, y):
        if not (self.min_x <= x <= self.max_x and self.min_y <= y <= self.max_y):
            return False
        return any(polygon.contains(x, y) for polygon in self.polygons)


def _point_in_ring(x, y, ring):
    """Ray-casting test for one closed ring of [longitude, latitude] pairs."""
    inside = False
    previous_x, previous_y = ring[-1]
    for current_x, current_y in ring:
        if (current_y > y) != (previous_y > y):
            crossing = (previous_x - current_x) * (y - current_y) / (
                previous_y - current_y
            ) + current_x
            if x < crossing:
                inside = not inside
        previous_x, previous_y = current_x, current_y
    return inside


class RegionIndex:
    """Lookup province/regency names for a longitude/latitude point."""

    def __init__(self, features):
        self.provinces = []
        self.province_grid = defaultdict(list)
        self.regencies = []
        self.regencies_by_province = defaultdict(list)
        self.regency_grid = defaultdict(list)
        self.province_by_code = {}

        for feature in features:
            if feature.level == "province":
                self.provinces.append(feature)
                self.province_by_code[feature.code] = feature.name
                for grid_x in range(floor(feature.min_x), floor(feature.max_x) + 1):
                    for grid_y in range(floor(feature.min_y), floor(feature.max_y) + 1):
                        self.province_grid[(grid_x, grid_y)].append(feature)
            elif feature.level == "regency":
                self.regencies.append(feature)
                province_code = feature.code.split(".", 1)[0]
                self.regencies_by_province[province_code].append(feature)
                for grid_x in range(floor(feature.min_x), floor(feature.max_x) + 1):
                    for grid_y in range(floor(feature.min_y), floor(feature.max_y) + 1):
                        self.regency_grid[(grid_x, grid_y)].append(feature)

    @classmethod
    def load(cls, path=None):
        path = Path(path) if path is not None else REGION_GEOJSON
        with path.open("r", encoding="utf-8") as handle:
            payload = json.load(handle)
        return cls([_FeatureArea(item["properties"], item["geometry"]) for item in payload["features"]])

    def lookup_regency(self, latitude, longitude):
        """Return the regency/city containing a point, or None."""
        if latitude is None or longitude is None:
            return None
        x, y = float(longitude), float(latitude)
        grid_cell = (floor(x / GRID_SIZE_DEGREES), floor(y / GRID_SIZE_DEGREES))
        regency = self._first_match(self.regency_grid.get(grid_cell, ()), x, y)
        if regency is None:
            return None
        province_code = regency.code.split(".", 1)[0]
        return {
            "province": self.province_by_code.get(province_code),
            "province_code": province_code,
            "regency": regency.name,
            "regency_code": regency.code,
        }

    def lookup(self, latitude, longitude):
        """Return matched province/regency names for a point, or None."""
        match = self.lookup_regency(latitude, longitude)
        if match is not None:
            return match
        if latitude is None or longitude is None:
            return None
        x, y = float(longitude), float(latitude)
        grid_cell = (floor(x / GRID_SIZE_DEGREES), floor(y / GRID_SIZE_DEGREES))
        province = self._first_match(self.province_grid.get(grid_cell, ()), x, y)
        if province is None:
            return None
        return {
            "province": province.name,
            "province_code": province.code,
            "regency": None,
            "regency_code": None,
        }

    @staticmethod
    def _first_match(features, x, y):
        for feature in features:
            if feature.contains(x, y):
                return feature
        return None


@lru_cache(maxsize=1)
def get_region_index(path=None):
    """Load the bundled boundaries once per process."""
    return RegionIndex.load(path)


def _field(row, name, index):
    if isinstance(row, dict):
        return row.get(name)
    if hasattr(row, name):
        return getattr(row, name)
    try:
        return row[index]
    except (IndexError, KeyError, TypeError):
        return None


def _top_items(counter, total_points, limit):
    if not counter or not total_points:
        return []
    return [
        {
            "name": name,
            "code": code,
            "count": count,
            "percentage": round(count * 100.0 / total_points, 2),
        }
        for (name, code), count in counter.most_common(limit)
    ]


def summarize_cluster_regions(member_rows, region_index=None, top_n=5):
    """Aggregate province/regency counts for each DBSCAN cluster.

    ``member_rows`` may be dicts, ORM objects or ``(cluster_id, latitude,
    longitude)`` tuples. Noise points (cluster_id == -1) are ignored.
    """
    index = region_index or get_region_index()
    limit = max(1, int(top_n))
    summaries = {}

    for row in member_rows:
        cluster_id = _field(row, "cluster_id", 0)
        if cluster_id is None:
            continue
        cluster_id = int(cluster_id)
        if cluster_id < 0:
            continue

        summary = summaries.setdefault(
            cluster_id,
            {
                "cluster_id": cluster_id,
                "total_points": 0,
                "mapped_points": 0,
                "unmapped_points": 0,
                "_provinces": Counter(),
                "_regencies": Counter(),
            },
        )
        summary["total_points"] += 1

        match = index.lookup_regency(
            _field(row, "latitude", 1),
            _field(row, "longitude", 2),
        )
        regency = match.get("regency") if match else None
        province = match.get("province") if match else None
        if regency is None:
            summary["unmapped_points"] += 1
            continue

        summary["mapped_points"] += 1
        summary["_regencies"][(regency, match.get("regency_code"))] += 1
        if province:
            summary["_provinces"][(province, match.get("province_code"))] += 1

    results = []
    for cluster_id in sorted(summaries):
        summary = summaries[cluster_id]
        total = summary["total_points"]
        provinces = _top_items(summary["_provinces"], total, limit)
        regencies = _top_items(summary["_regencies"], total, limit)
        results.append(
            {
                "cluster_id": cluster_id,
                "total_points": total,
                "mapped_points": summary["mapped_points"],
                "unmapped_points": summary["unmapped_points"],
                "provinces": provinces,
                "regencies": regencies,
                "top_province": provinces[0] if provinces else None,
                "top_regency": regencies[0] if regencies else None,
            }
        )
    return results


def _coverage_counts(rows):
    return {
        "total": len(rows),
        "tanpa_gempa": sum(1 for item in rows if item["status"] == "tanpa_gempa"),
        "hanya_noise": sum(1 for item in rows if item["status"] == "hanya_noise"),
        "terklaster": sum(1 for item in rows if item["status"] == "terklaster"),
    }


def summarize_region_coverage(member_rows, region_index=None):
    """Coverage of every known province/regency, including empty ones.

    All member rows are considered. Noise points are counted separately so a
    region can be reported as having earthquakes but no cluster membership.
    """
    index = region_index or get_region_index()
    stats = {}
    unmapped = {
        "code": None,
        "name": "Laut / di luar batas administrasi",
        "level": "unmapped",
        "total_events": 0,
        "clustered_events": 0,
        "noise_events": 0,
        "cluster_ids": set(),
    }

    def slot(code, name, level):
        if code not in stats:
            stats[code] = {
                "code": code,
                "name": name,
                "level": level,
                "total_events": 0,
                "clustered_events": 0,
                "noise_events": 0,
                "cluster_ids": set(),
            }
        return stats[code]

    for feature in index.provinces:
        slot(feature.code, feature.name, "province")
    for feature in index.regencies:
        slot(feature.code, feature.name, "regency")

    for row in member_rows:
        cluster_id = _field(row, "cluster_id", 0)
        if cluster_id is None:
            continue
        cluster_id = int(cluster_id)
        is_noise = cluster_id < 0

        match = index.lookup_regency(
            _field(row, "latitude", 1),
            _field(row, "longitude", 2),
        )
        targets = [unmapped]
        if match is not None:
            province_code = match.get("province_code")
            regency_code = match.get("regency_code")
            targets = [
                stats.get(province_code)
                or slot(province_code, match.get("province") or "Provinsi tidak diketahui", "province"),
                stats.get(regency_code)
                or slot(regency_code, match.get("regency") or "Kabupaten tidak diketahui", "regency"),
            ]

        for target in targets:
            target["total_events"] += 1
            if is_noise:
                target["noise_events"] += 1
            else:
                target["clustered_events"] += 1
                target["cluster_ids"].add(cluster_id)

    regions = []
    for item in stats.values():
        if item["total_events"] == 0:
            status = "tanpa_gempa"
        elif item["clustered_events"] == 0:
            status = "hanya_noise"
        else:
            status = "terklaster"
        regions.append(
            {
                "code": item["code"],
                "name": item["name"],
                "level": item["level"],
                "total_events": item["total_events"],
                "clustered_events": item["clustered_events"],
                "noise_events": item["noise_events"],
                "cluster_count": len(item["cluster_ids"]),
                "status": status,
            }
        )

    provinces = [item for item in regions if item["level"] == "province"]
    regencies = [item for item in regions if item["level"] == "regency"]
    provinces.sort(key=lambda item: item["name"])
    regencies.sort(key=lambda item: item["name"])

    return {
        "regions": provinces + regencies,
        "unmapped": {
            "total_events": unmapped["total_events"],
            "clustered_events": unmapped["clustered_events"],
            "noise_events": unmapped["noise_events"],
            "cluster_count": len(unmapped["cluster_ids"]),
        },
        "counts": {
            "province": _coverage_counts(provinces),
            "regency": _coverage_counts(regencies),
            "total": _coverage_counts(regions),
        },
    }
