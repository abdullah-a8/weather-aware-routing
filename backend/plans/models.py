"""Persistence: cached forecasts and rate-limit counters."""

from django.db import models


class CachedForecast(models.Model):
    """The hourly forecast of one 0.25° grid cell, as fetched at ``fetched_at`` (ADR 0006).

    ``start_utc``...``end_utc`` is the window that was asked for; ``series`` holds the columns
    of the domain ``HourlyForecast`` from its first hour stamp.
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
