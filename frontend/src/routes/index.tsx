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
import { Attribution } from "@/components/attribution";
import { MapLayout } from "@/components/map-layout";
import { PlanErrorAlert } from "@/features/trip/plan-error-alert";
import { describePlanError } from "@/features/trip/plan-errors";
import { PlanProgress } from "@/features/trip/plan-progress";
import { ScenarioList } from "@/features/trip/scenario-list";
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
	const problem = useMemo(
		() => (createPlan.error ? describePlanError(createPlan.error) : null),
		[createPlan.error],
	);
	const fieldError = useMemo(
		() =>
			problem?.field
				? { field: problem.field, message: problem.message }
				: null,
		[problem],
	);
	const pending = createPlan.isPending || replayScenario.isPending;

	const openPlan = (plan: Plan) =>
		navigate({ to: "/plan/$planId", params: { planId: plan.id } });

	function submit(request: CreatePlanRequest) {
		createPlan.mutate(request, {
			onSuccess: openPlan,
			onError: (error) => {
				// Form-level problems show beside the button; a field problem may
				// be scrolled away, so it also gets a toast.
				const { title, message, field } = describePlanError(error);
				if (field)
					toast.error(title, { id: "plan-error", description: message });
			},
		});
	}

	function replay(scenario: Scenario, sampling: ScenarioPlanRequest) {
		// The recorded Trip, sampled as the form says.
		replayScenario.mutate(
			{ slug: scenario.slug, ...sampling },
			{
				onSuccess: openPlan,
				onError: (error) => {
					const { title, message } = describePlanError(error);
					toast.error(title, { id: "plan-error", description: message });
				},
			},
		);
	}

	return (
		<MapLayout
			label="Trip"
			panel={
				<div className="flex min-h-full flex-col gap-6 px-5 pt-2 pb-5 md:pt-6">
					<header className="flex flex-col gap-1">
						<h1 className="text-xl font-semibold tracking-tight">
							Plan a trip
						</h1>
						<p className="text-muted-foreground">
							Compare three routes by the weather your truck meets at each
							Checkpoint, and get a recommended one.
						</p>
					</header>
					<TripForm
						onSubmit={submit}
						pending={pending}
						onPlacesChange={(origin, destination) =>
							setPlaces({ origin, destination })
						}
						fieldError={fieldError}
						prefill={prefill}
						presets={(sampling) => (
							<ScenarioList
								onPick={(scenario) => replay(scenario, sampling())}
								disabled={pending}
								pendingSlug={
									replayScenario.isPending
										? replayScenario.variables.slug
										: null
								}
							/>
						)}
						status={
							createPlan.isPending ? (
								<PlanProgress />
							) : problem && !problem.field ? (
								<PlanErrorAlert {...problem} />
							) : null
						}
					/>
					<Attribution className="mt-auto" />
				</div>
			}
			map={<TripMap origin={places.origin} destination={places.destination} />}
		/>
	);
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
