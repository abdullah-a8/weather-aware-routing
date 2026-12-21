"""Checkpoint placement along a Route and the Coverage each Checkpoint stands for."""

from dataclasses import dataclass
from itertools import count, pairwise

# An interval point closer than this to the Destination would duplicate it (about 50 ft).
DESTINATION_EPSILON_MI = 0.01


@dataclass(frozen=True, slots=True)
class CheckpointPlacement:
    """Where a Checkpoint sits on its Route and how much road its weather stands for."""

    mile: float
    coverage_mi: float


def place_checkpoints(length_mi: float, interval_mi: float) -> tuple[CheckpointPlacement, ...]:
    """Checkpoints at the Origin, every ``interval_mi`` of road, and the Destination.

    Coverage is half the gap back plus half the gap forward, so coverages sum to ``length_mi``.
    """
    if interval_mi <= 0:
        raise ValueError("sampling interval must be positive")
    if length_mi <= 0:
        raise ValueError("route length must be positive")
    miles = [0.0]
    for k in count(1):
        mile = k * interval_mi
        if mile >= length_mi - DESTINATION_EPSILON_MI:
            break
        miles.append(mile)
    miles.append(length_mi)
    half_gaps = [(b - a) / 2 for a, b in pairwise(miles)]
    back = [0.0, *half_gaps]
    forward = [*half_gaps, 0.0]
    return tuple(
        CheckpointPlacement(mile=mile, coverage_mi=b + f)
        for mile, b, f in zip(miles, back, forward, strict=True)
    )
