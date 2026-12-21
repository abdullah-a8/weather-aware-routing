"""Points on the Earth and great-circle distance between them."""

import math
from dataclasses import dataclass

EARTH_RADIUS_MI = 3958.7613  # IUGG mean radius, 6,371.0088 km


@dataclass(frozen=True, slots=True)
class LatLng:
    """A WGS84 position in decimal degrees."""

    lat: float
    lng: float


def haversine_mi(a: LatLng, b: LatLng) -> float:
    """Great-circle distance between two points, in miles."""
    lat_a, lat_b = math.radians(a.lat), math.radians(b.lat)
    d_lat = lat_b - lat_a
    d_lng = math.radians(b.lng - a.lng)
    h = math.sin(d_lat / 2) ** 2 + math.cos(lat_a) * math.cos(lat_b) * math.sin(d_lng / 2) ** 2
    return 2 * EARTH_RADIUS_MI * math.asin(math.sqrt(h))
