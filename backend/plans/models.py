"""Persistence: Plans, cached forecasts and rate-limit counters."""

import secrets
from typing import Any, ClassVar, override

from django.db import models


class ImmutablePlanError(Exception):
    """A Plan never changes after it is created (re-running a Trip makes a new Plan)."""


def new_plan_id() -> str:
    """A non-guessable, URL-safe id: 96 random bits as 16 characters."""
    return secrets.token_urlsafe(12)


class PlanQuerySet(models.QuerySet["Plan"]):
    @override
    def update(self, **kwargs: Any) -> int:
        raise ImmutablePlanError("Plans cannot be updated")

    @override
    async def aupdate(self, **kwargs: Any) -> int:
        raise ImmutablePlanError("Plans cannot be updated")


class PlanManager(models.Manager["Plan"]):
    @override
    def get_queryset(self) -> PlanQuerySet:
        return PlanQuerySet(self.model, using=self._db)


class Plan(models.Model):
    """A Trip evaluated against the forecasts available at ``created_at``.

    The Trip is kept in columns (to re-run it); everything the API shows is in the JSON
    snapshots, written once in format ``snapshot_version``.
    """

    id = models.CharField(max_length=22, primary_key=True, default=new_plan_id, editable=False)
    created_at = models.DateTimeField()
    origin_label = models.CharField(max_length=200)
    origin_lat = models.FloatField()
    origin_lng = models.FloatField()
    destination_label = models.CharField(max_length=200)
    destination_lat = models.FloatField()
    destination_lng = models.FloatField()
    departure_time = models.CharField(max_length=16, help_text="Origin-local YYYY-MM-DDTHH:MM")
    departure_utc = models.DateTimeField()
    origin_time_zone = models.CharField(max_length=64)
    load_weight_lb = models.PositiveIntegerField()
    tare_weight_lb = models.PositiveIntegerField()
    sampling_interval_mi = models.PositiveSmallIntegerField()
    hours_of_service = models.BooleanField()
    scenario_slug = models.CharField(max_length=64, blank=True, default="", help_text="'' if live")
    snapshot_version = models.PositiveSmallIntegerField()
    plan_json = models.TextField(help_text="The Plan payload, served as stored")
    corridor_json = models.TextField(help_text="The Corridor payload, served as stored")

    objects: ClassVar[PlanManager] = PlanManager()

    @override
    def __str__(self) -> str:
        return f"Plan {self.id}: {self.origin_label} to {self.destination_label}"

    @override
    def save(self, *args: Any, **kwargs: Any) -> None:
        if not self._state.adding:
            raise ImmutablePlanError("Plans cannot be changed once saved")
        super().save(*args, **kwargs)


class CachedForecast(models.Model):
    """The hourly forecast of one 0.25° grid cell, as fetched at ``fetched_at`` (ADR 0006).

    ``start_utc``...``end_utc`` are the first and last hour stamps of the series that came
    back (which may be shorter than the window asked for); ``series`` holds the columns of the
    domain ``HourlyForecast`` from its first hour stamp.
    """

    cell_id = models.CharField(max_length=32, primary_key=True)
    fetched_at = models.DateTimeField()
    start_utc = models.DateTimeField()
    end_utc = models.DateTimeField()
    series = models.JSONField()

    def __str__(self) -> str:
        return f"{self.cell_id} @ {self.fetched_at:%Y-%m-%d %H:%M}"


class RateLimitCounter(models.Model):
    """Hits by one client against one limit within one fixed window starting at
    ``window_start``; incremented atomically with an upsert."""

    key = models.CharField(max_length=128)
    window_start = models.DateTimeField()
    hits = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = (
            models.UniqueConstraint(fields=("key", "window_start"), name="rate_limit_window"),
        )

    def __str__(self) -> str:
        return f"{self.key} @ {self.window_start:%Y-%m-%d %H:%M}: {self.hits}"
