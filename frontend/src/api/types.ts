import type { components } from "./schema.gen";

/** Names for the generated API schemas, in the project's own vocabulary. */
type Schemas = components["schemas"];

export type Place = Schemas["PlaceIn"];
export type PlaceSuggestion = Schemas["SuggestionOut"];
export type PlaceSuggestResponse = Schemas["SuggestionsOut"];
export type SamplingIntervalMi = Schemas["SamplingIntervalMi"];
export type CreatePlanRequest = Schemas["PlanIn"];
export type ScenarioPlanRequest = Schemas["ScenarioPlanIn"];

export type Plan = Schemas["PlanOut"];
export type Trip = Schemas["TripOut"];
export type Route = Schemas["RouteOut"];
export type RouteSummary = Schemas["RouteSummaryOut"];
export type Checkpoint = Schemas["CheckpointOut"];
export type RestStop = Schemas["RestStopOut"];
export type Recommendation = Schemas["RecommendationOut"];
export type Comparison = Schemas["ComparisonOut"];
export type Criterion = Schemas["Criterion"];
export type RiskFactor = Schemas["RiskFactor"];
export type ScenarioLabel = Schemas["ScenarioLabel"];

export type Corridor = Schemas["CorridorOut"];
export type CorridorCell = Schemas["CorridorCellOut"];

export type Scenario = Schemas["ScenarioOut"];

/** The API's one error shape. */
export type ApiErrorBody = Schemas["ErrorOut"];
