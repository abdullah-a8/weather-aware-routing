"""The Corridor payload: each grid point's weather and Risk Level for Forecast Hours 0...48."""

from collections.abc import Callable, Sequence
from datetime import datetime

from domain.corridor import FORECAST_HOURS, CorridorFrame, corridor_frames
from domain.forecast import HourlyForecast
from domain.grid import CORRIDOR_STEP_DEG, GridCell
from plans.schemas.corridor import CorridorCellOut, CorridorOut
from plans.services.rounding import rain_value, snow_value, wind_value

type _Rounder = Callable[[float | None, int], float | None]


def _plain(value: float | None, digits: int) -> float | None:
    return None if value is None else round(value, digits)


def _column(
    frames: Sequence[CorridorFrame], value: str, digits: int, rounder: _Rounder = _plain
) -> list[float | None]:
    """One variable for every Forecast Hour; Risk Factors are rounded within their band."""
    column: list[float | None] = []
    for frame in frames:
        reading: float | None = getattr(frame.conditions, value) if frame.conditions else None
        column.append(rounder(reading, digits))
    return column


def _cell(
    cell: GridCell, forecast: HourlyForecast | None, departure_utc: datetime, load_weight_lb: int
) -> CorridorCellOut:
    frames = corridor_frames(forecast, departure_utc=departure_utc, load_weight_lb=load_weight_lb)
    return CorridorCellOut(
        lat=cell.centre.lat,
        lng=cell.centre.lng,
        wind_mph=_column(frames, "wind_mph", 1, wind_value),
        gust_mph=_column(frames, "gust_mph", 1),
        rain_in_per_h=_column(frames, "rain_in_per_h", 2, rain_value),
        snow_in_per_h=_column(frames, "snow_in_per_h", 2, snow_value),
        level=[None if f.level is None else int(f.level) for f in frames],
    )


def corridor_out(
    plan_id: str,
    cells: Sequence[tuple[GridCell, HourlyForecast | None]],
    *,
    departure_utc: datetime,
    load_weight_lb: int,
) -> CorridorOut:
    return CorridorOut(
        plan_id=plan_id,
        departure_utc=departure_utc,
        step_deg=CORRIDOR_STEP_DEG,
        forecast_hours=list(FORECAST_HOURS),
        cells=[_cell(c, f, departure_utc, load_weight_lb) for c, f in cells],
    )
