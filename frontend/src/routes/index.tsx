import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { planQueryOptions } from "@/api/queries";
import type {
	CreatePlanRequest,
	Place,
	Plan,
	Scenario,
	ScenarioPlanRequest,
} from "@/api/types";
import { BrandMark } from "@/components/brand-mark";
import { MapLayout, type SheetPoints } from "@/components/map-layout";
import { describePlanError } from "@/features/trip/plan-errors";
import { PlanProgress } from "@/features/trip/plan-progress";
import { ScenarioPicker } from "@/features/trip/scenario-picker";
import { TripForm } from "@/features/trip/trip-form";
import { TripMap } from "@/features/trip/trip-map";
import type { TripFormValues } from "@/features/trip/trip-schema";
import { useCreatePlan, useCreateScenarioPlan } from "@/hooks/use-create-plan";
import { useDocumentTitle } from "@/hooks/use-document-title";

type PlannerSearch = { from?: string };

export const Route = createFileRoute("/")({
	// `from`: a Plan whose Trip prefills the form ("New trip" on a Plan).
	validateSearch: (search: Record<string, unknown>): PlannerSearch =>
		typeof search.from === "string" ? { from: search.from } : {},
	component: Planner,
});

type Places = { origin: Place | null; destination: Place | null };

function Planner() {
	const navigate = useNavigate();
	const { from } = Route.useSearch();
	const previous = useQuery({
		...planQueryOptions(from ?? ""),
		enabled: !!from,
	});
	const prefill = useMemo(
		() => (previous.data ? tripOf(previous.data) : null),
		[previous.data],
	);
	useDocumentTitle("Plan a trip");
	const createPlan = useCreatePlan();
	const replayScenario = useCreateScenarioPlan();
	const [places, setPlaces] = useState<Places>({
		origin: null,
		destination: null,
	});
	// Memoised per error so re-renders don't re-apply a field error the driver fixed.
	const fieldError = useMemo(() => {
		const problem = createPlan.error
			? describePlanError(createPlan.error)
			: null;
		return problem?.field
			? { field: problem.field, message: problem.message }
			: null;
	}, [createPlan.error]);
	const pending = createPlan.isPending || replayScenario.isPending;

	const openPlan = (plan: Plan) =>
		navigate({ to: "/plan/$planId", params: { planId: plan.id } });

	function submit(request: CreatePlanRequest) {
		createPlan.mutate(request, {
			onSuccess: openPlan,
			onError: reportPlanError,
		});
	}

	function replay(scenario: Scenario, sampling: ScenarioPlanRequest) {
		// The recorded Trip, sampled as the form says.
		replayScenario.mutate(
			{ slug: scenario.slug, ...sampling },
			{
				onSuccess: openPlan,
				onError: reportPlanError,
			},
		);
	}

	return (
		<MapLayout
			label="Trip"
			sheet={TRIP_SHEET}
			panel={
				<div className="flex min-h-full flex-col px-4 pt-1 pb-4 md:pt-4">
					<h1 className="sr-only">Plan a trip</h1>
					<TripForm
						brand={<BrandMark />}
						onSubmit={submit}
						pending={pending}
						onPlacesChange={(origin, destination) =>
							setPlaces({ origin, destination })
						}
						fieldError={fieldError}
						prefill={prefill}
						knownZone={
							previous.data && {
								origin: previous.data.trip.origin,
								zone: previous.data.trip.origin_time_zone,
							}
						}
						presets={(sampling) => (
							<ScenarioPicker
								onPick={(scenario) => replay(scenario, sampling())}
								disabled={pending}
								pendingSlug={
									replayScenario.isPending
										? replayScenario.variables.slug
										: null
								}
							/>
						)}
						status={createPlan.isPending ? <PlanProgress /> : null}
					/>
				</div>
			}
			map={<TripMap origin={places.origin} destination={places.destination} />}
		/>
	);
}

/**
 * A phone's sheet starts high enough for the whole trip card, with a line
 * to spare for an error under a field (312 px); its peek keeps From and To
 * in view (168 px, cut in the gap above Departs).
 */
const TRIP_SHEET: SheetPoints = { peek: 168, half: 312, initial: "half" };

/**
 * A failed Plan is an event, so it is a toast; one at a time, the latest
 * replacing the last. A field problem is also marked on its field.
 */
function reportPlanError(error: unknown) {
	const { title, message } = describePlanError(error);
	toast.error(title, { id: "plan-error", description: message });
}

/** The Trip of an earlier Plan, as form values; the Departure Time starts fresh. */
function tripOf(plan: Plan): Partial<TripFormValues> {
	const { trip } = plan;
	return {
		origin: trip.origin,
		destination: trip.destination,
		load_weight_lb: trip.load_weight_lb,
		tare_weight_lb: trip.tare_weight_lb,
		sampling_interval_mi: trip.sampling_interval_mi,
		hours_of_service: trip.hours_of_service,
	};
}
