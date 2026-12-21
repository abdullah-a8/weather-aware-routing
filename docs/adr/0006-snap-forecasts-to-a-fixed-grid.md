# Forecasts are fetched per fixed grid cell, not per exact point

Open-Meteo counts every location in a request as one call (600 a minute, 10,000 a day on the free tier). Fetching a dense Corridor plus exact Checkpoints would cost about 600 calls per Plan. So every forecast lookup snaps to a fixed global grid of about 0.25°, close to the weather models' own resolution, and is cached in Postgres by cell for an hour, about how often Open-Meteo's models update (a Plan re-run always fetches anew). Checkpoints that fall in the same cell share one forecast, and repeat trips in the same region cost almost nothing. The Corridor heatmap uses a coarser grid of about 0.5° within about 30 miles of the Routes, drawn smoothly. A very long Plan thins its Corridor to a coarser multiple of 0.5° so that it stays within a budget of 500 locations. A Checkpoint's weather is its cell's weather, which can be up to about 10 miles away. That's within the uncertainty of the models themselves.

## Considered Options

- **Exact points with a dense Corridor (40 mi band, 15 mi grid)**: rejected because one Plan would hit the per-minute quota.
- **A paid Open-Meteo key**: keeps the dense grid, but adds cost and a secret for little visible gain.
