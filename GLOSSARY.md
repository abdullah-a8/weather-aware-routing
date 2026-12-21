# Weather-Aware Truck Routing

Helps a truck driver choose between candidate routes for a trip by forecasting the weather the truck will meet at each point along each route, classifying that weather into risk levels adjusted for the truck's load, and recommending one route.

## Language

### Trip

**Trip**:
A single journey request: an **Origin**, a **Destination**, a **Departure Time**, a **Load Weight**, and a **Tare Weight**.
_Avoid_: Journey, job, request

**Origin**:
The place the truck leaves from on a **Trip**. The truck may leave loaded or empty.
_Avoid_: Start, pickup, shipper

**Destination**:
The place the truck is driving to on a **Trip**.
_Avoid_: End, drop-off, receiver

**Departure Time**:
The moment the truck leaves the **Origin**, entered in the **Origin**'s local time. It is the zero point for every **ETA** and for the **Forecast Hour**.
_Avoid_: Start time, pickup time

**Load Weight**:
The weight of the cargo alone, in pounds. The **Load Rules** use this weight and only this weight.
_Avoid_: Weight, payload weight, cargo

**Tare Weight**:
The weight of the empty truck and trailer, in pounds.
_Avoid_: Empty weight, curb weight

**Gross Weight**:
**Load Weight** plus **Tare Weight**; what the truck weighs on the road and what route restrictions apply to. Limited to 80,000 lb.
_Avoid_: Total weight, GVW

### Routes

**Route**:
One candidate path from **Origin** to **Destination** for a **Trip**, with its distance and drive time.
_Avoid_: Path, option, alternative

**Detour Route**:
A **Route** we generate, when the routing API returns fewer than three, by routing through a point offset from the main **Route**. It is labelled with the town it passes through.
_Avoid_: Synthetic route, fake alternative, forced route

**Plan**:
The saved result of evaluating a **Trip** against the forecasts available at one moment: its **Routes**, their **Checkpoints**, the **Route Summaries**, and the **Recommendation**. A Plan never changes after it is created. Re-running a **Trip** with newer forecasts creates a new Plan.
_Avoid_: Result, report, search

**Sampling Interval**:
The road distance between consecutive **Checkpoints**: 10, 25, or 50 miles, chosen by the driver (25 by default).
_Avoid_: Resolution, step

**Checkpoint**:
A point on a **Route**, placed at the **Origin**, then every **Sampling Interval** of road distance along the **Route**, and at the **Destination**, where the weather is assessed at the truck's **ETA**.
_Avoid_: Sample, waypoint, stop

**ETA**:
The estimated moment the truck reaches a **Checkpoint**, measured from the **Departure Time** along the **Route** and including any **Rest Stops** before it. It is shown in the **Checkpoint**'s local time.
_Avoid_: Arrival, time

**Drive Time**:
Time the truck spends moving on a **Route**, excluding **Rest Stops**.
_Avoid_: Duration, travel time

**Trip Time**:
**Drive Time** plus all **Rest Stops**: the time from **Departure Time** to arrival at the **Destination**.
_Avoid_: Total time, travel time

### Hours of Service

**Hours of Service**:
The federal limits on a truck driver's driving and duty time. When they are on, **ETAs** include the **Rest Stops** they force. Every **Trip** assumes the driver starts fully rested.
_Avoid_: HOS rules, ELD rules, driving limits

**Rest Stop**:
A pause the **Hours of Service** force onto a **Route**: a 30-minute break after 8 hours of driving, or 10 hours off duty after 11 hours of driving or once the 14-hour duty window ends. It happens at the exact point on the **Route** where the limit is reached.
_Avoid_: Break, stop, layover

**Coverage**:
The stretch of road a **Checkpoint** stands for: from halfway back to the previous **Checkpoint** to halfway forward to the next one. Coverages of a **Route** add up exactly to its length.
_Avoid_: Segment, span, bucket

### Risk

**Risk Level**:
The danger class of the weather at a **Checkpoint**, from least to most dangerous: Low, Moderate, High, Severe, No Travel. A **Checkpoint** with no usable forecast is **Unknown** and has no Risk Level.
_Avoid_: Severity, danger, score

**Unknown**:
The status of a **Checkpoint** whose **ETA** lies outside the forecast range or whose forecast could not be fetched. It is never treated as Low.
_Avoid_: Missing, N/A, none

**Risk Factor**:
One weather measure that is classified on its own: sustained wind speed, rain rate, or snowfall rate. Wind gusts are shown to the driver but are not a Risk Factor.
_Avoid_: Condition, hazard

**Load Rules**:
The rules that raise the wind **Risk Level** for heavy loads: ≥55 mph is No Travel for any load; 45–54 mph with **Load Weight** over 30,000 lb is No Travel; 35–44 mph with **Load Weight** over 40,000 lb is Severe. They only ever raise a level.
_Avoid_: Weight rules, load adjustment

**Governing Factor**:
The **Risk Factor**, after the **Load Rules** are applied, that sets a **Checkpoint**'s **Risk Level** (the worst one). It is shown to the driver as the reason for the level.
_Avoid_: Cause, driver, worst factor

**Risk Miles**:
The total **Coverage** on a **Route** at a given **Risk Level**, e.g. "Severe miles". **Unknown** checkpoints add to **Unknown Miles** instead.
_Avoid_: Risky distance, exposure

**Unknown Miles**:
The total **Coverage** of **Unknown** checkpoints on a **Route**.

**Forecast Status**:
Whether a **Plan**'s **Checkpoints** got their weather: complete when none is **Unknown**, unavailable when all are, partial otherwise.
_Avoid_: Weather status, data quality

**Average Risk**:
The mean of **Checkpoint** risk scores (Low 0, Moderate 1, High 2, Severe 3, No Travel 4), weighted by **Coverage**, excluding **Unknown** checkpoints.
_Avoid_: Risk score, mean risk

### Forecast View

**Corridor**:
The band of map, about 30 miles to each side of all **Routes** of a **Plan**, over which forecast weather is shown.
_Avoid_: Area, region, buffer

**Forecast Hour**:
A whole number of hours after the **Departure Time**, from 0 to 48, chosen on the slider to show **Corridor** weather at that moment.
_Avoid_: Time step, frame, offset

**Truck Position**:
Where the truck would be on the selected **Route** at the chosen **Forecast Hour**, given its **ETAs**.
_Avoid_: Vehicle marker, current location

**Scenario**:
A recorded real forecast, replayed in place of live forecasts so a **Plan** can be evaluated against known severe weather. A **Plan** built from a Scenario is always labelled as one.
_Avoid_: Mock, demo data, fixture

**Sample Trip**:
A ready-made **Trip** the driver can load with one click.
_Avoid_: Preset, example

### Recommendation

**Route Summary**:
The per-**Route** totals the driver compares: distance, drive time, arrival time, **Risk Miles** at each level, **Unknown Miles**, and **Average Risk**.
_Avoid_: Stats, route card

**Recommendation**:
The single **Route** a **Plan** suggests, picked by comparing in order: fewest No Travel miles, then fewest Severe miles, then fewest High miles, then lowest **Average Risk**, then shortest **Trip Time**.
_Avoid_: Best route, winner, suggestion

**No Safe Route**:
The state of a **Plan** in which every **Route** has some No Travel miles. A **Recommendation** is still made, but the driver is warned that no route is safe at this **Departure Time**.
_Avoid_: Blocked, impossible
