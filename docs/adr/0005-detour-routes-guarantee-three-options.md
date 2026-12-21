# Generate Detour Routes when the API returns fewer than three

The spec asks for three route options, but truck-routing APIs often return one or two alternatives on short or corridor-locked trips. When that happens we route through points offset to either side of the main Route's midpoint, drop results that mostly overlap an existing Route, and label the rest as Detour Routes via the town they pass through. If we still have fewer than three, we show what we have and say why, rather than pad with near-duplicates.
