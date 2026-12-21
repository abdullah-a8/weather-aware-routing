import {
	ArrowLeft02Icon,
	ArrowRight02Icon,
	CloudAngledZapIcon,
	Link04Icon,
	Loading03Icon,
	RefreshIcon,
} from "@hugeicons/core-free-icons";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import type { Plan } from "@/api/types";
import { Icon } from "@/components/icon";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { describePlanError } from "@/features/trip/plan-errors";
import { useRerunPlan } from "@/hooks/use-create-plan";
import { formatCalendarDate, formatPounds } from "@/lib/format";
import { shortPlaceLabel } from "@/lib/place";
import { formatZonedDateTime } from "@/lib/time";

/**
 * The Trip this Plan answers, when its forecast is from (when it was fetched;
 * for older Plans, when the Plan was built; for a Scenario, the recorded
 * date; or that there was none), and what to do next.
 */
export function PlanHeader({ plan }: { plan: Plan }) {
	const { trip, scenario } = plan;
	const headingRef = useRef<HTMLHeadingElement>(null);

	// Arriving on a Plan (from the planner or a link) lands focus on its name.
	useEffect(() => {
		headingRef.current?.focus({ preventScroll: true });
	}, []);

	return (
		<header className="flex flex-col gap-3">
			<Link
				to="/"
				search={{ from: plan.id }}
				className={buttonVariants({
					variant: "ghost",
					size: "xs",
					className: "-ml-2 self-start text-muted-foreground",
				})}
			>
				<Icon icon={ArrowLeft02Icon} />
				New trip
			</Link>
			<div className="-mt-1 flex flex-col gap-1">
				<h1
					ref={headingRef}
					tabIndex={-1}
					className="flex flex-wrap items-center gap-x-2 text-xl leading-tight font-semibold tracking-tight outline-none"
				>
					<span>{shortPlaceLabel(trip.origin.label)}</span>
					<Icon
						icon={ArrowRight02Icon}
						role="img"
						aria-hidden={false}
						aria-label="to"
						className="shrink-0 text-muted-foreground"
					/>
					<span>{shortPlaceLabel(trip.destination.label)}</span>
				</h1>
				<p className="text-muted-foreground">
					Departs{" "}
					<span className="text-foreground tabular-nums">
						{formatZonedDateTime(trip.departure_utc, trip.origin_time_zone)}
					</span>
				</p>
			</div>

			<dl className="grid grid-cols-3 gap-2 rounded-lg border px-3 py-2 text-xs">
				<Fact
					label="Load Weight"
					value={`${formatPounds(trip.load_weight_lb)} lb`}
					note={`${formatPounds(trip.gross_weight_lb)} lb gross`}
				/>
				<Fact
					label="Sampling Interval"
					value={`${trip.sampling_interval_mi} mi`}
				/>
				<Fact
					label="Hours of Service"
					value={trip.hours_of_service ? "On" : "Off"}
				/>
			</dl>

			{scenario ? (
				<p className="flex items-start gap-2 rounded-lg bg-muted px-3 py-2 text-xs">
					<Icon icon={CloudAngledZapIcon} className="shrink-0" />
					<span>
						<span className="font-semibold">
							Recorded storm · {formatCalendarDate(scenario.forecast_date)}
						</span>
						<span className="block text-muted-foreground">
							{scenario.title}. A replay of the forecast recorded then, not
							today's weather.
						</span>
					</span>
				</p>
			) : (
				<ForecastDate plan={plan} />
			)}

			<PlanActions plan={plan} />
		</header>
	);
}

/**
 * When a live Plan's forecast is from. A Plan built with no forecast at all
 * says so rather than dating a forecast it never had.
 */
function ForecastDate({ plan }: { plan: Plan }) {
	if (
		plan.forecast_fetched_at === null &&
		plan.forecast_status === "unavailable"
	) {
		return (
			<p className="text-xs text-muted-foreground">
				No forecast was available when this Plan was built,{" "}
				<span className="text-foreground">
					{formatZonedDateTime(plan.created_at, browserZone())}
				</span>
			</p>
		);
	}
	return (
		<p className="text-xs text-muted-foreground">
			Forecast from{" "}
			<span className="text-foreground">
				{formatZonedDateTime(
					plan.forecast_fetched_at ?? plan.created_at,
					browserZone(),
				)}
			</span>
		</p>
	);
}

function Fact({
	label,
	value,
	note,
}: {
	label: string;
	value: string;
	note?: string;
}) {
	return (
		<div className="flex min-w-0 flex-col">
			<dt className="text-muted-foreground">{label}</dt>
			<dd className="font-medium tabular-nums">
				{value}
				{note && (
					<span className="block font-normal text-muted-foreground">
						{note}
					</span>
				)}
			</dd>
		</div>
	);
}

function PlanActions({ plan }: { plan: Plan }) {
	const navigate = useNavigate();
	const rerun = useRerunPlan();
	const problem = rerun.error ? describePlanError(rerun.error) : null;

	return (
		<div className="flex flex-col gap-2">
			<div className="flex flex-wrap gap-2">
				{!plan.scenario && (
					<Button
						variant="outline"
						size="sm"
						disabled={rerun.isPending}
						onClick={() =>
							rerun.mutate(plan.id, {
								onSuccess: (next) =>
									navigate({
										to: "/plan/$planId",
										params: { planId: next.id },
									}),
							})
						}
					>
						{rerun.isPending ? (
							<Icon icon={Loading03Icon} className="animate-spin" />
						) : (
							<Icon icon={RefreshIcon} />
						)}
						Re-run with latest weather
					</Button>
				)}
				<Button variant="outline" size="sm" onClick={copyLink}>
					<Icon icon={Link04Icon} />
					Copy link
				</Button>
			</div>
			{problem && (
				<Alert variant="destructive" className="border-destructive/40">
					<AlertTitle>{problem.title}</AlertTitle>
					<AlertDescription>{problem.message}</AlertDescription>
				</Alert>
			)}
		</div>
	);
}

async function copyLink() {
	try {
		await navigator.clipboard.writeText(window.location.href);
		toast.success("Link copied", {
			description: "Anyone with it sees this Plan as it is now.",
		});
	} catch {
		toast.error("Couldn't copy the link", {
			description: "Copy it from the address bar instead.",
		});
	}
}

function browserZone(): string {
	return Intl.DateTimeFormat().resolvedOptions().timeZone;
}
