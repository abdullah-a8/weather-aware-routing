"""Checkpoints and Rest Stops say where they lie along their Route's drawn line."""

import json
import math
from dataclasses import replace

import pytest

from domain.geo import LatLng
from domain.route import ProfilePoint, Route
from plans.models import Plan
from plans.schemas.plan import RouteOut
from plans.services.building import PlanProviders, create_plan
from plans.services.plans import find_plan, plan_json, plan_payload
from plans.tests.fakes import DENVER, LIVE_TRIP, NOW, FakeForecasts, FakeRoutes

pytestmark = pytest.mark.django_db(transaction=True)

H = 3600.0
TURN = LatLng(39.7392, -100.0)  # ~266 mi east of Denver
BACK = LatLng(39.7392, -103.0)  # then ~160 mi back west along the same road

# A Route that drives east and comes back west over the road it took: every point of the
# way back lies on the way out too.
OUT_AND_BACK = Route(
    id="route-1",
    label="out and back",
    is_detour=False,
    polyline=(
        DENVER.location,
        LatLng(39.7392, -102.5),
        TURN,
        LatLng(39.7392, -101.5),
        BACK,
    ),
    drive_profile=(ProfilePoint(0.0, 0.0), ProfilePoint(426.0, 12 * H)),
)


def _point_at(route: RouteOut, line_index: float) -> tuple[float, float]:
    i = min(math.floor(line_index), len(route.geometry) - 2)
    f = line_index - i
    (x0, y0), (x1, y1) = route.geometry[i], route.geometry[i + 1]
    return x0 + (x1 - x0) * f, y0 + (y1 - y0) * f


async def test_each_checkpoint_and_rest_stop_lies_at_its_line_index_in_mile_order() -> None:
    plan = await create_plan(
        replace(LIVE_TRIP, sampling_interval_mi=25),
        PlanProviders(routes=FakeRoutes(answer=(OUT_AND_BACK,)), forecasts=FakeForecasts()),
        now=NOW,
    )

    (route,) = plan_payload(plan).routes
    assert len(route.geometry) == 3  # the straight stretches collapse onto the turn
    assert route.rest_stops
    stops = sorted(
        [(c.mile, c.line_index, c.lng, c.lat) for c in route.checkpoints]
        + [(s.mile, s.line_index, s.lng, s.lat) for s in route.rest_stops]
    )
    indices = [-1.0 if index is None else index for _, index, _, _ in stops]
    assert min(indices) >= 0.0
    assert indices == sorted(indices)  # never back to the way out
    assert indices[0] == 0.0
    assert indices[-1] == 2.0
    for mile, index, lng, lat in stops:
        assert index is not None
        assert (index > 1.0) is (mile > 266.5)  # past the turn, on the way back
        x, y = _point_at(route, index)
        assert x == pytest.approx(lng, abs=1e-4)
        assert y == pytest.approx(lat, abs=1e-4)


async def test_a_plan_saved_before_line_indices_were_recorded_still_loads_with_none() -> None:
    plan = await create_plan(
        LIVE_TRIP,
        PlanProviders(routes=FakeRoutes(answer=(OUT_AND_BACK,)), forecasts=FakeForecasts()),
        now=NOW,
    )
    legacy = json.loads(plan_json(plan))
    for route in legacy["routes"]:
        for item in (*route["checkpoints"], *route["rest_stops"]):
            del item["line_index"]
    old = Plan(
        **{
            f.attname: getattr(plan, f.attname)
            for f in Plan._meta.concrete_fields
            if f.attname not in {"id", "snapshot_version", "plan_json"}
        },
        snapshot_version=2,
        plan_json=json.dumps(legacy),
    )
    await old.asave(force_insert=True)

    found = await find_plan(old.id)

    assert found is not None
    (route,) = plan_payload(found).routes
    assert route.rest_stops
    assert all(c.line_index is None for c in route.checkpoints)
    assert all(s.line_index is None for s in route.rest_stops)
