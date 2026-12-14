# Bundled administrative boundaries

`indonesia_admin_simplified.geojson` contains Indonesia province and
regency/city boundaries used only to annotate DBSCAN cluster members with
administrative region names.

- Upstream: <https://github.com/AlfianAliM/Indonesia-GeoJSON>
- Underlying source: Peta Nusa / Laravel Nusa
- Reference: Kepmendagri No. 300.2.2-2138 Tahun 2025
- License: MIT
- Processing: coordinates rounded to 4 decimals, rings simplified with a
  ~0.008 degree (~0.9 km) Ramer-Douglas-Peucker tolerance. Small rings were
  kept intact. Original 38 province and 514 regency/city features are
  preserved.

The file is read-only. It does not alter the earthquake dataset, DBSCAN
memberships, or published research results. Points that do not fall inside a
regency/city polygon are reported as `unmapped_points` (typically offshore
events).
