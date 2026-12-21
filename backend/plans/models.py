"""Persistence: cached forecasts."""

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
