import copy
import json
from datetime import UTC, datetime, timedelta
from typing import cast

import httpx
import pytest
import respx

from domain.forecast import HourlyForecast
from domain.geo import LatLng
from domain.risk import RiskLevel, classify_rain
from providers.errors import ProviderRateLimitedError
from providers.open_meteo import (
    FORECAST_API,
    HISTORICAL_FORECAST_API,
    OpenMeteoEndpoint,
    OpenMeteoForecastProvider,
)
from providers.tests.conftest import load_fixture

RAWLINS_CELL = LatLng(41.75, -107.25)
NORTH_CELL = LatLng(42.0, -107.5)
NOW = datetime(2026, 12, 21, 11, 0, tzinfo=UTC)


def _hour(day: int, hour: int, month: int = 12, year: int = 2026) -> datetime:
    return datetime(year, month, day, hour, tzinfo=UTC)


def _provider(
    client: httpx.AsyncClient,
    *,
    endpoint: OpenMeteoEndpoint = FORECAST_API,
    chunk_size: int = 100,
) -> OpenMeteoForecastProvider:
    return OpenMeteoForecastProvider(
        client,
        endpoint=endpoint,
        chunk_size=chunk_size,
        now=lambda: NOW,
        retry_backoff_s=0.0,
    )


@respx.mock
async def test_one_location_gets_its_hourly_series_in_mph_inches_and_fahrenheit(
    client: httpx.AsyncClient,
) -> None:
    route = respx.get(FORECAST_API.url).respond(json=load_fixture("open_meteo_one_location.json"))

    [forecast] = await _provider(client).hourly_forecasts(
        [RAWLINS_CELL], start_utc=_hour(21, 12), end_utc=_hour(21, 15)
    )

    assert forecast is not None
    assert forecast.hours_utc == (_hour(21, 12), _hour(21, 13), _hour(21, 14), _hour(21, 15))
    assert forecast.wind_mph == (31.1, 31.1, 32.0, 31.1)
    assert forecast.gust_mph == (45.0, 51.9, 52.6, 50.6)
    assert forecast.rain_in_per_h == (0.0, 0.0, 0.0, 0.0)
    assert forecast.snow_in_per_h == (0.0, 0.0, 0.0, 0.0)
    assert forecast.temperature_f == (38.1, 36.9, 36.2, 36.3)
    assert forecast.weather_code == (3, 3, 3, 3)
    params = route.calls.last.request.url.params
    assert params["latitude"] == "41.75"
    assert params["longitude"] == "-107.25"
    assert params["wind_speed_unit"] == "mph"
    assert params["precipitation_unit"] == "inch"
    assert params["temperature_unit"] == "fahrenheit"
    assert params["timezone"] == "GMT"
    assert params["start_hour"] == "2026-12-21T12:00"
    assert params["end_hour"] == "2026-12-21T15:00"
    assert set(params["hourly"].split(",")) == {
        "wind_speed_10m",
        "wind_gusts_10m",
        "rain",
        "showers",
        "snowfall",
        "temperature_2m",
        "weather_code",
    }


@respx.mock
async def test_each_series_carries_when_it_was_fetched(client: httpx.AsyncClient) -> None:
    respx.get(FORECAST_API.url).respond(json=load_fixture("open_meteo_two_locations.json"))

    forecasts = await _provider(client).hourly_forecasts(
        [RAWLINS_CELL, NORTH_CELL], start_utc=_hour(21, 12), end_utc=_hour(21, 14)
    )

    assert [f.fetched_at if f else None for f in forecasts] == [NOW, NOW]


@respx.mock
async def test_several_locations_share_one_request_and_keep_their_order(
    client: httpx.AsyncClient,
) -> None:
    route = respx.get(FORECAST_API.url).respond(json=load_fixture("open_meteo_two_locations.json"))

    forecasts = await _provider(client).hourly_forecasts(
        [RAWLINS_CELL, NORTH_CELL], start_utc=_hour(21, 12), end_utc=_hour(21, 14)
    )

    assert [f.wind_mph[0] if f else None for f in forecasts] == [31.1, 19.6]
    assert route.call_count == 1
    params = route.calls.last.request.url.params
    assert params["latitude"] == "41.75,42"
    assert params["longitude"] == "-107.25,-107.5"


@respx.mock
async def test_the_window_is_widened_to_whole_hours(client: httpx.AsyncClient) -> None:
    route = respx.get(FORECAST_API.url).respond(json=load_fixture("open_meteo_one_location.json"))

    await _provider(client).hourly_forecasts(
        [RAWLINS_CELL],
        start_utc=_hour(21, 12) + timedelta(minutes=20),
        end_utc=_hour(21, 14) + timedelta(minutes=1),
    )

    params = route.calls.last.request.url.params
    assert (params["start_hour"], params["end_hour"]) == ("2026-12-21T12:00", "2026-12-21T15:00")


@respx.mock
async def test_rain_is_rain_plus_showers_and_snow_is_inches_of_snow(
    client: httpx.AsyncClient,
) -> None:
    # A recorded Historical Forecast response from the November 2022 Buffalo lake-effect storm.
    respx.get(HISTORICAL_FORECAST_API.url).respond(
        json=load_fixture("open_meteo_historical_buffalo_snow.json")
    )
    provider = _provider(client, endpoint=HISTORICAL_FORECAST_API)

    [orchard_park, _] = await provider.hourly_forecasts(
        [LatLng(42.75, -78.75), LatLng(43.0, -78.75)],
        start_utc=_hour(18, 12, month=11, year=2022),
        end_utc=_hour(18, 15, month=11, year=2022),
    )

    assert orchard_park is not None
    assert orchard_park.snow_in_per_h == (0.827, 1.957, 1.516, 2.094)
    assert orchard_park.rain_in_per_h == (0.051, 0.118, 0.094, 0.126)


@respx.mock
async def test_showers_add_to_rain_and_a_missing_part_makes_the_hour_missing(
    client: httpx.AsyncClient,
) -> None:
    body = copy.deepcopy(load_fixture("open_meteo_one_location.json"))
    assert isinstance(body, dict)
    body["hourly"]["rain"] = [0.05, 0.10, None, 0.0]
    body["hourly"]["showers"] = [0.05, 0.20, 0.10, None]
    body["hourly"]["wind_speed_10m"] = [31.1, None, 32.0, 31.1]
    respx.get(FORECAST_API.url).respond(json=body)

    [forecast] = await _provider(client).hourly_forecasts(
        [RAWLINS_CELL], start_utc=_hour(21, 12), end_utc=_hour(21, 15)
    )

    assert forecast is not None
    assert forecast.rain_in_per_h == pytest.approx((0.10, 0.30, None, None))
    assert forecast.wind_mph == (31.1, None, 32.0, 31.1)


@respx.mock
async def test_a_window_past_the_forecast_horizon_is_cut_to_what_open_meteo_serves(
    client: httpx.AsyncClient,
) -> None:
    route = respx.get(FORECAST_API.url).respond(json=load_fixture("open_meteo_one_location.json"))

    await _provider(client).hourly_forecasts(
        [RAWLINS_CELL], start_utc=_hour(4, 0, month=1, year=2027), end_utc=_hour(8, 0, 1, 2027)
    )

    # 16 forecast days from 21 Dec end on 5 Jan 23:00 UTC.
    params = route.calls.last.request.url.params
    assert params["end_hour"] == "2027-01-05T23:00"


@pytest.mark.parametrize(
    ("start", "end", "servable"),
    [
        (
            _hour(21, 12) + timedelta(minutes=20),
            _hour(21, 14) + timedelta(minutes=1),
            (_hour(21, 12), _hour(21, 15)),
        ),
        (  # 16 forecast days from 21 Dec end on 5 Jan 23:00 UTC.
            _hour(4, 0, month=1, year=2027),
            _hour(8, 0, month=1, year=2027),
            (_hour(4, 0, month=1, year=2027), _hour(5, 23, month=1, year=2027)),
        ),
        (  # About three months back is the earliest it serves.
            _hour(1, 0, month=9),
            _hour(21, 12),
            (_hour(20, 0, month=9), _hour(21, 12)),
        ),
    ],
)
async def test_the_servable_window_is_whole_hours_within_what_open_meteo_serves(
    client: httpx.AsyncClient,
    start: datetime,
    end: datetime,
    servable: tuple[datetime, datetime],
) -> None:
    assert _provider(client).servable_window(start, end) == servable


async def test_the_historical_api_serves_any_window_in_whole_hours(
    client: httpx.AsyncClient,
) -> None:
    provider = _provider(client, endpoint=HISTORICAL_FORECAST_API)

    window = provider.servable_window(
        _hour(1, 0, year=2022) + timedelta(minutes=5), _hour(2, 0, year=2022) + timedelta(minutes=1)
    )

    assert window == (_hour(1, 0, year=2022), _hour(2, 1, year=2022))


async def test_a_window_entirely_past_the_horizon_is_unknown_without_a_request(
    client: httpx.AsyncClient,
) -> None:
    with respx.mock(assert_all_called=False) as mock:
        route = mock.get(FORECAST_API.url)

        forecasts = await _provider(client).hourly_forecasts(
            [RAWLINS_CELL, NORTH_CELL],
            start_utc=_hour(10, 0, month=1, year=2027),
            end_utc=_hour(12, 0, month=1, year=2027),
        )

    assert forecasts == [None, None]
    assert not route.called


@respx.mock
async def test_locations_are_fetched_in_chunks(client: httpx.AsyncClient) -> None:
    one = load_fixture("open_meteo_one_location.json")

    def answer(request: httpx.Request) -> httpx.Response:
        latitudes = request.url.params["latitude"].split(",")
        return httpx.Response(200, json=[one] * len(latitudes) if len(latitudes) > 1 else one)

    route = respx.get(FORECAST_API.url).mock(side_effect=answer)
    locations = [LatLng(40.0 + i * 0.25, -107.25) for i in range(5)]

    forecasts = await _provider(client, chunk_size=2).hourly_forecasts(
        locations, start_utc=_hour(21, 12), end_utc=_hour(21, 15)
    )

    assert route.call_count == 3
    assert len(forecasts) == 5
    assert all(f is not None for f in forecasts)


@respx.mock
async def test_a_failed_chunk_is_unknown_while_the_others_still_count(
    client: httpx.AsyncClient,
) -> None:
    one = load_fixture("open_meteo_one_location.json")

    def answer(request: httpx.Request) -> httpx.Response:
        if request.url.params["latitude"].startswith("40"):
            return httpx.Response(400, json=load_fixture("open_meteo_out_of_range.json"))
        return httpx.Response(200, json=one)

    respx.get(FORECAST_API.url).mock(side_effect=answer)

    forecasts = await _provider(client, chunk_size=1).hourly_forecasts(
        [LatLng(40.0, -107.25), RAWLINS_CELL], start_utc=_hour(21, 12), end_utc=_hour(21, 15)
    )

    assert forecasts[0] is None
    assert forecasts[1] is not None


@respx.mock
@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(200, json={"latitude": 41.75, "hourly": {"time": "garbage"}}),
        httpx.Response(200, json=[]),
        httpx.Response(503),
    ],
)
async def test_unusable_answers_make_the_locations_unknown(
    client: httpx.AsyncClient, response: httpx.Response
) -> None:
    respx.get(FORECAST_API.url).mock(return_value=response)

    forecasts = await _provider(client).hourly_forecasts(
        [RAWLINS_CELL], start_utc=_hour(21, 12), end_utc=_hour(21, 15)
    )

    assert forecasts == [None]


@respx.mock
async def test_throttling_is_reported_so_the_caller_can_say_the_provider_is_busy(
    client: httpx.AsyncClient,
) -> None:
    # Open-Meteo's documented 429 body; not recorded live to avoid tripping the limit.
    respx.get(FORECAST_API.url).respond(
        429,
        json={
            "error": True,
            "reason": "Minutely API request limit exceeded. Please try again in one minute.",
        },
    )

    with pytest.raises(ProviderRateLimitedError):
        await _provider(client).hourly_forecasts(
            [RAWLINS_CELL], start_utc=_hour(21, 12), end_utc=_hour(21, 15)
        )


_DROP = object()


async def _one_location(client: httpx.AsyncClient, hourly: dict[str, object]) -> object:
    """The provider's series for the recorded location with ``hourly`` columns replaced
    (``_DROP`` removes one). Sent as raw JSON text: Open-Meteo's parser must cope with NaN."""
    body = copy.deepcopy(
        cast(dict[str, dict[str, object]], load_fixture("open_meteo_one_location.json"))
    )
    body["hourly"].update(hourly)
    for column in [k for k, v in hourly.items() if v is _DROP]:
        del body["hourly"][column]
    respx.get(FORECAST_API.url).respond(
        content=json.dumps(body).encode(), headers={"Content-Type": "application/json"}
    )
    [forecast] = await _provider(client).hourly_forecasts(
        [RAWLINS_CELL], start_utc=_hour(21, 12), end_utc=_hour(21, 15)
    )
    return forecast


@respx.mock
@pytest.mark.parametrize(
    ("column", "value"),
    [
        ("wind_gusts_10m", _DROP),
        ("wind_gusts_10m", "n/a"),
        ("temperature_2m", [38.1, 36.9]),  # wrong length
        ("temperature_2m", _DROP),
        ("weather_code", ["cloudy", "cloudy", "cloudy", "cloudy"]),
        ("weather_code", _DROP),
    ],
)
async def test_a_missing_or_malformed_display_column_is_left_empty_not_the_location(
    client: httpx.AsyncClient, column: str, value: object
) -> None:
    forecast = await _one_location(client, {column: value})

    assert isinstance(forecast, HourlyForecast)
    assert forecast.wind_mph == (31.1, 31.1, 32.0, 31.1)
    shown = {
        "wind_gusts_10m": forecast.gust_mph,
        "temperature_2m": forecast.temperature_f,
        "weather_code": forecast.weather_code,
    }
    assert shown.pop(column) == (None, None, None, None)
    assert all(None not in values for values in shown.values())


@respx.mock
async def test_odd_display_values_are_dropped_one_by_one(client: httpx.AsyncClient) -> None:
    forecast = await _one_location(
        client,
        {
            "wind_gusts_10m": [45.0, "x", float("nan"), 50.6],
            "weather_code": [3, None, 2.0, True],
        },
    )

    assert isinstance(forecast, HourlyForecast)
    assert forecast.gust_mph == (45.0, None, None, 50.6)
    assert forecast.weather_code == (3, None, 2, None)


@respx.mock
async def test_non_finite_or_negative_risk_factor_values_are_missing_so_unknown(
    client: httpx.AsyncClient,
) -> None:
    forecast = await _one_location(
        client,
        {
            "wind_speed_10m": [float("nan"), float("inf"), -3.0, 31.1],
            "rain": [0.0, float("nan"), 0.0, -0.01],
            "snowfall": [0.0, 0.0, float("-inf"), 0.0],
        },
    )

    assert isinstance(forecast, HourlyForecast)
    assert forecast.wind_mph == (None, None, None, 31.1)
    assert forecast.rain_in_per_h == (0.0, None, 0.0, None)
    assert forecast.snow_in_per_h == (0.0, 0.0, None, 0.0)
    assert forecast.conditions_at(_hour(21, 12)) is None  # Unknown, never Low


@respx.mock
@pytest.mark.parametrize(
    ("rain", "showers", "expected"),
    [
        (0.01, 0.09, RiskLevel.MODERATE),  # 0.01 + 0.09 is 0.0999... in binary floats
        (0.02, 0.07, RiskLevel.LOW),
        (0.15, 0.10, RiskLevel.HIGH),  # 0.25, the High edge
    ],
)
async def test_rain_plus_showers_meets_the_band_edge_it_adds_up_to(
    client: httpx.AsyncClient, rain: float, showers: float, expected: RiskLevel
) -> None:
    forecast = await _one_location(client, {"rain": [rain] * 4, "showers": [showers] * 4})

    assert isinstance(forecast, HourlyForecast)
    conditions = forecast.conditions_at(_hour(21, 13))
    assert conditions is not None
    assert classify_rain(conditions.rain_in_per_h) is expected
