import { useQuery } from "@tanstack/react-query";
import { CloudLightningIcon, LoaderCircleIcon } from "lucide-react";
import { scenariosQueryOptions } from "@/api/queries";
import type { Scenario } from "@/api/types";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCalendarDate } from "@/lib/format";

type ScenarioListProps = {
	onPick: (scenario: Scenario) => void;
	/** Slug of the Scenario whose Plan is being created. */
	pendingSlug?: string | null;
	disabled?: boolean;
};

/**
 * Recorded real storms. Picking one creates its Plan straight away: the Trip
 * and the forecast are both part of the recording; only the Sampling Interval
 * and Hours of Service come from the form.
 */
export function ScenarioList({
	onPick,
	pendingSlug,
	disabled,
}: ScenarioListProps) {
	const scenarios = useQuery(scenariosQueryOptions);
	if (scenarios.isSuccess && scenarios.data.length === 0) return null;

	return (
		<fieldset disabled={disabled} className="flex min-w-0 flex-col gap-2">
			<legend className="mb-2 text-label font-semibold">Scenarios</legend>
			<p className="-mt-1 mb-1 text-xs text-muted-foreground">
				Replays of real storms, with the forecasts recorded at the time, using
				the Sampling Interval and Hours of Service set below.
			</p>
			{scenarios.isPending && <ScenarioListSkeleton />}
			{scenarios.isError && (
				<p className="rounded-lg border px-3 py-2 text-muted-foreground">
					Scenarios can't be loaded right now.
				</p>
			)}
			{scenarios.isSuccess && (
				<ul className="divide-y overflow-hidden rounded-lg border">
					{scenarios.data.map((scenario) => (
						<li key={scenario.slug}>
							<ScenarioButton
								scenario={scenario}
								pending={pendingSlug === scenario.slug}
								onPick={onPick}
							/>
						</li>
					))}
				</ul>
			)}
		</fieldset>
	);
}

function ScenarioButton({
	scenario,
	pending,
	onPick,
}: {
	scenario: Scenario;
	pending: boolean;
	onPick: (scenario: Scenario) => void;
}) {
	const recorded = formatCalendarDate(scenario.forecast_date);
	return (
		<button
			type="button"
			onClick={() => onPick(scenario)}
			aria-busy={pending || undefined}
			aria-describedby={`scenario-${scenario.slug}-description`}
			className="flex w-full items-start gap-3 px-3 py-2.5 text-left transition-colors outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-50 aria-busy:opacity-100"
		>
			<span className="mt-0.5 flex size-4 shrink-0 items-center justify-center text-muted-foreground">
				{pending ? (
					<LoaderCircleIcon
						aria-hidden="true"
						className="size-4 animate-spin text-primary"
					/>
				) : (
					<CloudLightningIcon aria-hidden="true" className="size-4" />
				)}
			</span>
			<span className="flex min-w-0 flex-col gap-0.5">
				<span className="font-medium">{scenario.title}</span>
				<span
					id={`scenario-${scenario.slug}-description`}
					className="line-clamp-2 text-xs text-muted-foreground"
				>
					{scenario.description}
				</span>
				<span className="text-xs text-muted-foreground">
					Recorded storm · {recorded}
				</span>
			</span>
		</button>
	);
}

function ScenarioListSkeleton() {
	return (
		<div aria-busy="true" className="flex flex-col divide-y rounded-lg border">
			<span className="sr-only">Loading Scenarios…</span>
			{["a", "b"].map((key) => (
				<div key={key} className="flex flex-col gap-1.5 px-3 py-2.5 pl-10">
					<Skeleton className="h-4 w-3/4" />
					<Skeleton className="h-3 w-full" />
					<Skeleton className="h-3 w-1/3" />
				</div>
			))}
		</div>
	);
}
