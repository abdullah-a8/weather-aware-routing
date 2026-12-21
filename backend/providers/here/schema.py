"""The parts of HERE Routing v8 responses the providers read, validated on the way in."""

from pydantic import BaseModel, ConfigDict, Field


class _Model(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")


class RouteNumber(_Model):
    value: str
    direction: str | None = None


class Span(_Model):
    length: float
    duration: float
    route_numbers: tuple[RouteNumber, ...] = Field(default=(), alias="routeNumbers")


class Summary(_Model):
    length: float
    duration: float


class Section(_Model):
    polyline: str
    summary: Summary
    spans: tuple[Span, ...]


class HereRoute(_Model):
    sections: tuple[Section, ...]


class Notice(_Model):
    code: str = ""
    title: str = ""


class RoutesResponse(_Model):
    routes: tuple[HereRoute, ...] = ()
    notices: tuple[Notice, ...] = ()
