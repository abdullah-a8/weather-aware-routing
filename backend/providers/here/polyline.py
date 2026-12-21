"""HERE flexible polylines to and from domain points."""

from collections.abc import Callable, Sequence
from typing import cast

import flexpolyline

from domain.geo import LatLng

# flexpolyline 0.1.0 ships without annotations; it decodes to (lat, lng[, third]) tuples.
_decode = cast(
    Callable[[str], list[tuple[float, ...]]],
    flexpolyline.decode,  # pyright: ignore[reportUnknownMemberType] - untyped library
)
_encode = cast(
    Callable[[Sequence[tuple[float, float]]], str],
    flexpolyline.encode,  # pyright: ignore[reportUnknownMemberType] - untyped library
)


def decode_polyline(encoded: str) -> tuple[LatLng, ...]:
    """The 2D points of a HERE flexible polyline; any third dimension is dropped."""
    try:
        points = _decode(encoded)
    except (ValueError, StopIteration) as error:
        raise ValueError(f"invalid flexible polyline: {error}") from error
    return tuple(LatLng(point[0], point[1]) for point in points)


def encode_polyline(points: Sequence[LatLng]) -> str:
    """A compact flexible polyline of ``points``, to five decimal places (about 1 m)."""
    return _encode([(p.lat, p.lng) for p in points])
