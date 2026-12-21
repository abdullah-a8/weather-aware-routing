# HERE is the single provider for truck routing and place search

We need truck routing that takes vehicle weight and returns at least two alternatives on long US trips. HERE Routing v8 offers `transportMode=truck` with gross and current weight, up to six alternatives, and per-span durations for ETAs. Its Autosuggest covers origin and destination search with the same key. We chose one vendor for both so there is one key, one set of terms, and one provider module, even though TomTom offers a larger card-free quota. Both sit behind provider interfaces so they can be swapped.

## Considered Options

- **TomTom**: 20k truck routes a month with no card and per-point travel times. A close second.
- **OpenRouteService**: alternatives are capped at 100 km, so it can't serve cross-state trips.
- **Mapbox / Google**: no truck profile.
