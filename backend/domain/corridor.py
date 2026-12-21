"""Corridor weather per Forecast Hour, classified for a Plan's load."""

from dataclasses import dataclass
from datetime import datetime, timedelta

from domain.forecast import HourlyForecast
from domain.risk import RiskLevel, assess
from domain.weather import Conditions

FORECAST_HOURS = range(49)  # the slider's 0-48 h after the Departure Time


@dataclass(frozen=True, slots=True)
class CorridorFrame:
    """One grid point's weather at one Forecast Hour; ``None`` level means Unknown."""

    forecast_hour: int
    conditions: Conditions | None
    level: RiskLevel | None


def corridor_frames(
    forecast: HourlyForecast | None, *, departure_utc: datetime, load_weight_lb: int
) -> tuple[CorridorFrame, ...]:
    """A grid point's Conditions and Risk Level at Departure Time + 0...48 h."""
    frames: list[CorridorFrame] = []
    for hour in FORECAST_HOURS:
        at = departure_utc + timedelta(hours=hour)
        conditions = forecast.conditions_at(at) if forecast is not None else None
        risk = assess(conditions, load_weight_lb=load_weight_lb)
        frames.append(CorridorFrame(hour, conditions, risk.level if risk is not None else None))
    return tuple(frames)
