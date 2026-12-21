"""The parts of HERE Routing v8 responses the providers read, validated on the way in."""

from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field

# A span's road metres or drive seconds: a finite amount, never negative.
type Measure = Annotated[float, Field(ge=0, allow_inf_nan=False)]


class _Model(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")


class RouteNumber(_Model):
    value: str
    direction: str | None = None


class Span(_Model):
    offset: int  # index of the section polyline point where the span starts
    length: Measure
    duration: Measure
    route_numbers: tuple[RouteNumber, ...] = Field(default=(), alias="routeNumbers")


class Summary(_Model):
    length: float
    duration: float


class Notice(_Model):
    """HERE's ``severity`` is "info" or "critical"; a critical notice (e.g.
    ``violatedVehicleRestriction``) means the route breaks a restriction and must not be used
    as is. Any severity other than "info", including a missing one, is treated as critical."""

    code: str = ""
    title: str = ""
    severity: str = ""

    @property
    def is_critical(self) -> bool:
        return self.severity != "info"


class Section(_Model):
    polyline: str
    summary: Summary
    spans: tuple[Span, ...]
    notices: tuple[Notice, ...] = ()


class HereRoute(_Model):
    sections: tuple[Section, ...]

    @property
    def critical_notices(self) -> tuple[str, ...]:
        """Codes of the notices that make this route unusable for the truck."""
        return tuple(n.code for s in self.sections for n in s.notices if n.is_critical)


class RoutesResponse(_Model):
    """The envelope; each route is validated on its own (``HereRoute``) so one malformed
    alternative does not spoil the rest."""

    routes: tuple[object, ...] = ()
    notices: tuple[Notice, ...] = ()
