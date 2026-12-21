"""The Plan payload: what ``POST /plans`` and ``GET /plans/{id}`` return.

It is also the stored snapshot format (``Plan.snapshot_version``): a Plan is serialised once,
when it is built, and served byte for byte afterwards (a snapshot in an older version is
served with the fields added since as null).
"""

from datetime import date, datetime
from enum import StrEnum

from ninja import Field, Schema

from domain.hours_of_service import RestStopKind
from domain.recommendation import Criterion
from domain.risk import RiskFactor
from plans.services.trip import SamplingIntervalMi

# 2 added forecast_fetched_at, 3 line_index on Checkpoints and Rest Stops; fields a snapshot
# predates are read as null.
SNAPSHOT_VERSION = 3

_LINE_INDEX = (
    "Where it lies along the Route's geometry, as a fractional vertex index (2.5 is halfway"
    " from vertex 2 to vertex 3), in road order. Null in Plans saved before it was recorded."
)


class RiskStatus(StrEnum):
    """A Checkpoint's Risk Level, or ``unknown`` when it has no usable forecast."""

    LOW = "low"
    MODERATE = "moderate"
    HIGH = "high"
    SEVERE = "severe"
    NO_TRAVEL = "no_travel"
    UNKNOWN = "unknown"


class RiskLevelName(StrEnum):
    """A Risk Level of one Risk Factor."""

    LOW = "low"
    MODERATE = "moderate"
    HIGH = "high"
    SEVERE = "severe"
    NO_TRAVEL = "no_travel"


class ForecastStatus(StrEnum):
    """Whether the Checkpoints got their weather: ``complete`` when none is Unknown,
    ``unavailable`` when all are, ``partial`` otherwise (a forecast outage, or ETAs beyond
    the forecast range)."""

    COMPLETE = "complete"
    PARTIAL = "partial"
    UNAVAILABLE = "unavailable"


class PlaceOut(Schema):
    label: str
    lat: float
    lng: float


class TripOut(Schema):
    origin: PlaceOut
    destination: PlaceOut
    departure_time: str = Field(description="As entered: Origin-local 'YYYY-MM-DDTHH:MM'.")
    departure_utc: datetime
    origin_time_zone: str = Field(description="IANA zone of the Origin, e.g. America/Denver.")
    load_weight_lb: int
    tare_weight_lb: int
    gross_weight_lb: int
    sampling_interval_mi: SamplingIntervalMi
    hours_of_service: bool


class ScenarioLabel(Schema):
    slug: str
    title: str
    forecast_date: date = Field(description="The day the replayed forecast was recorded for.")


class FactorLevels(Schema):
    wind: RiskLevelName = Field(description="After the Load Rules.")
    rain: RiskLevelName
    snow: RiskLevelName


class CheckpointOut(Schema):
    index: int
    lat: float
    lng: float
    mile: float
    coverage_mi: float
    eta_utc: datetime
    time_zone: str = Field(description="IANA zone at the Checkpoint, for showing the ETA.")
    wind_mph: float | None = Field(description="Sustained 10 m wind; null when Unknown.")
    gust_mph: float | None
    rain_in_per_h: float | None
    snow_in_per_h: float | None
    temperature_f: float | None
    weather_code: int | None = Field(description="WMO weather code.")
    levels: FactorLevels | None = Field(description="Per Risk Factor; null when Unknown.")
    risk_level: RiskStatus
    governing_factor: RiskFactor | None
    line_index: float | None = Field(description=_LINE_INDEX)


class RestStopOut(Schema):
    kind: RestStopKind
    lat: float
    lng: float
    mile: float
    start_utc: datetime
    time_zone: str
    duration_s: int
    line_index: float | None = Field(description=_LINE_INDEX)


class RouteSummaryOut(Schema):
    low_mi: float
    moderate_mi: float
    high_mi: float
    severe_mi: float
    no_travel_mi: float
    unknown_mi: float
    average_risk: float | None = Field(
        description="Low 0 ... No Travel 4, to 0.01 as ranked; null if all Unknown."
    )


class RouteOut(Schema):
    id: str
    label: str
    is_detour: bool
    geometry: list[tuple[float, float]] = Field(
        description="Simplified line as GeoJSON-ordered [lng, lat] pairs."
    )
    distance_mi: float
    drive_s: int
    trip_s: int = Field(description="Drive Time plus Rest Stops.")
    arrival_utc: datetime
    arrival_time_zone: str
    rest_stops: list[RestStopOut]
    checkpoints: list[CheckpointOut]
    summary: RouteSummaryOut


class ComparisonOut(Schema):
    """Why the recommended Route ranks ahead of ``route_id``: the first criterion on which
    they differ and both values (miles, Average Risk, or Trip Time in seconds), as compared:
    miles to 0.1, Average Risk to 0.01. Any miles rank behind none, so a sliver that would
    read 0.0 keeps hundredths (at least 0.01). All null when they tie on everything."""

    route_id: str
    criterion: Criterion | None
    recommended_value: float | None
    other_value: float | None


class RecommendationOut(Schema):
    route_id: str
    deciding_criterion: Criterion | None = Field(
        description="What separated the recommended Route from the runner-up."
    )
    ranking: list[str]
    comparisons: list[ComparisonOut]


class PlanOut(Schema):
    id: str
    created_at: datetime = Field(description="When the Plan was built.")
    forecast_fetched_at: datetime | None = Field(
        description="When the oldest forecast that gave this Plan's Checkpoints or Corridor"
        " weather was fetched (UTC). Null for a Scenario Plan (see scenario.forecast_date),"
        " when no forecast was available, and for Plans saved before fetch times were"
        " recorded."
    )
    trip: TripOut
    scenario: ScenarioLabel | None
    forecast_status: ForecastStatus
    no_safe_route: bool
    recommendation: RecommendationOut
    routes: list[RouteOut]
