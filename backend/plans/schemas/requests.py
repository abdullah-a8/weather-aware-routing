"""Request bodies. Field rules here show up in the OpenAPI schema; rules spanning fields or
needing the Origin's time zone live in ``plans.services.trip``."""

from datetime import datetime
from typing import Annotated

from ninja import Field, Schema
from pydantic import BeforeValidator, ConfigDict, WithJsonSchema

from domain.geo import LatLng
from plans.services.trip import MAX_GROSS_WEIGHT_LB, NamedPlace, SamplingIntervalMi, Trip

_LOCAL_MINUTE = "%Y-%m-%dT%H:%M"
_LOCAL_MINUTE_PATTERN = r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$"
DEFAULT_TARE_WEIGHT_LB = 35_000


def _local_minute(value: object) -> datetime:
    try:
        if not isinstance(value, str) or len(value) != len("YYYY-MM-DDTHH:MM"):
            raise ValueError
        return datetime.strptime(value, _LOCAL_MINUTE)
    except ValueError:
        raise ValueError(
            "Use the Origin's local time as YYYY-MM-DDTHH:MM, e.g. 2026-12-22T08:00."
        ) from None


type LocalMinute = Annotated[
    datetime,
    BeforeValidator(_local_minute),
    WithJsonSchema(
        {
            "type": "string",
            "pattern": _LOCAL_MINUTE_PATTERN,
            "description": "Naive wall-clock time at the Origin, YYYY-MM-DDTHH:MM.",
            "examples": ["2026-12-22T08:00"],
        }
    ),
]


_STRICT = ConfigDict(extra="forbid")  # an unknown field is a mistake, never silently dropped


class PlaceIn(Schema):
    """A picked place. Coordinates must be plausibly in the US (incl. Alaska and Hawaii)."""

    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    label: str = Field(min_length=1, max_length=200)
    lat: float = Field(ge=18.0, le=72.0)
    lng: float = Field(ge=-180.0, le=-65.0)

    def named_place(self) -> NamedPlace:
        return NamedPlace(self.label, LatLng(self.lat, self.lng))


class PlanIn(Schema):
    """A live Trip. Scenarios are replayed through `POST /scenarios/{slug}/plans` only."""

    model_config = _STRICT

    origin: PlaceIn
    destination: PlaceIn
    departure_time: LocalMinute
    load_weight_lb: int = Field(gt=0, le=MAX_GROSS_WEIGHT_LB)
    tare_weight_lb: int = Field(DEFAULT_TARE_WEIGHT_LB, gt=0, le=MAX_GROSS_WEIGHT_LB)
    sampling_interval_mi: SamplingIntervalMi = 25
    hours_of_service: bool = True

    def trip(self) -> Trip:
        return Trip(
            origin=self.origin.named_place(),
            destination=self.destination.named_place(),
            departure_time=self.departure_time,
            load_weight_lb=self.load_weight_lb,
            tare_weight_lb=self.tare_weight_lb,
            sampling_interval_mi=self.sampling_interval_mi,
            hours_of_service=self.hours_of_service,
        )


class ScenarioPlanIn(Schema):
    model_config = _STRICT

    sampling_interval_mi: SamplingIntervalMi = 25
    hours_of_service: bool = True
