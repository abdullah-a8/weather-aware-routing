"""The Scenario registry: what can be replayed, and the replay itself."""

from functools import cache
from pathlib import Path

from providers.scenarios.codec import scenario_from_json
from providers.scenarios.definitions import SCENARIOS
from providers.scenarios.model import Scenario, ScenarioInfo

DATA_DIR = Path(__file__).parent / "data"


class UnknownScenarioError(LookupError):
    """No Scenario has this slug."""


def scenario_path(slug: str) -> Path:
    return DATA_DIR / f"{slug}.json"


def list_scenarios() -> tuple[ScenarioInfo, ...]:
    """Every Scenario, in a fixed order, without loading its recorded data."""
    return tuple(SCENARIOS.values())


@cache
def get_scenario(slug: str) -> Scenario:
    """The Scenario with ``slug``: its Trip, recorded Routes and recorded forecasts.

    ``scenario.route_provider()`` and ``scenario.forecast_provider()`` replay them through the
    same ports as the live providers.
    """
    if slug not in SCENARIOS:
        raise UnknownScenarioError(slug)
    return scenario_from_json(scenario_path(slug).read_bytes())
