# No Travel miles rank before Severe miles

The spec ranks routes by fewest Severe miles, then High miles, then Average Risk, then drive time, but it never mentions No Travel. Read literally, that order could recommend a route with 20 No Travel miles over one with 5 Severe miles. We rank by fewest No Travel miles first, then apply the spec's four criteria unchanged. When every route has No Travel miles we still recommend one, but flag the Plan as No Safe Route rather than hide all options.

## Considered Options

- **Exclude any route with No Travel miles**: rejected because it leaves the driver with no recommendation and no comparison exactly when they need one most.
- **Count No Travel miles as Severe**: keeps the spec's four criteria exactly as written, but treats a closed road the same as a hazardous one.
