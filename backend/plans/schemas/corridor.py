"""The Corridor payload of ``GET /plans/{id}/corridor``: column-oriented to stay small."""

from datetime import datetime
from typing import Annotated

from ninja import Field, Schema

type Level = Annotated[int, Field(ge=0, le=4)]
type Column = list[float | None]


class CorridorCellOut(Schema):
    """One Corridor grid point; every list has one value per Forecast Hour (null: Unknown)."""

    lat: float
    lng: float
    wind_mph: Column
    gust_mph: Column
    rain_in_per_h: Column
    snow_in_per_h: Column
    level: list[Level | None] = Field(
        description="Risk Level for the Plan's load: 0 Low, 1 Moderate, 2 High, 3 Severe, "
        "4 No Travel; null when Unknown."
    )


class CorridorOut(Schema):
    plan_id: str
    departure_utc: datetime
    step_deg: float = Field(
        description="Grid spacing of the points, in degrees: 0.5, or a coarser multiple of 0.5"
        " when a long Plan's Corridor was thinned to stay within its forecast location budget."
    )
    forecast_hours: list[int] = Field(description="Hours after the Departure Time: 0...48.")
    cells: list[CorridorCellOut]
