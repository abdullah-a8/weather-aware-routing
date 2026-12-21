from zoneinfo import ZoneInfo

import pytest

from domain.geo import LatLng
from providers.timezones import time_zone_at


@pytest.mark.parametrize(
    ("point", "zone"),
    [
        (LatLng(39.7392, -104.9903), "America/Denver"),
        (LatLng(40.7608, -111.891), "America/Denver"),  # Salt Lake City
        (LatLng(42.8864, -78.8784), "America/New_York"),  # Buffalo
        (LatLng(41.8781, -87.6298), "America/Chicago"),
        (LatLng(33.4484, -112.074), "America/Phoenix"),  # no daylight saving
        (LatLng(21.3069, -157.8583), "Pacific/Honolulu"),
    ],
)
def test_finds_the_iana_time_zone_of_a_us_point(point: LatLng, zone: str) -> None:
    assert time_zone_at(point) == zone


def test_a_point_at_sea_still_gets_a_usable_zone() -> None:
    zone = time_zone_at(LatLng(35.0, -140.0))

    assert ZoneInfo(zone).key == zone
