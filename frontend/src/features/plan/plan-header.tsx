import {
	ArrowRight02Icon,
	CloudAngledZapIcon,
	Link04Icon,
	Loading03Icon,
	PencilEdit02Icon,
	RefreshIcon,
} from "@hugeicons/core-free-icons";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import type { Plan } from "@/api/types";
import { BrandMark } from "@/components/brand-mark";
import { HelpTip } from "@/components/help-tip";
import { Icon } from "@/components/icon";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { describePlanError } from "@/features/trip/plan-errors";
import { useRerunPlan } from "@/hooks/use-create-plan";
import { formatCalendarDate, formatPounds } from "@/lib/format";
import { shortPlaceLabel } from "@/lib/place";
import { formatZonedDateTime } from "@/lib/time";

/**
 * The Trip this Plan answers in one row (places, departure and load, the
 * rest in a tooltip), with ways to edit it or act on the Plan, then when
 * its forecast is from.
 */
export function PlanHeader({ plan }: { plan: Plan }) {
	const { scenario } = plan;

	return (
		<header className="flex flex-col gap-3">
			<div className="flex items-center gap-1">
				<BrandMark />
				<TripSummary plan={plan} />
				<Tooltip>
					<TooltipTrigger
						render={
							<Link
								to="/"
								search={{ from: plan.id }}
								aria-label="Edit trip"
								className={buttonVariants({
									variant: "ghost",
									size: "icon",
									className: "text-muted-foreground",
								})}
							/>
						}
					>
						<Icon icon={PencilEdit02Icon} />
					</TooltipTrigger>
					<TooltipContent side="bottom">Edit trip</TooltipContent>
				</Tooltip>
			</div>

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
 * "Denver, CO → Salt Lake City, UT" over "Thu 12 Mar, 8:00 AM MDT · 45,000 lb",
 * each on one line. The departure is in the Origin's zone; the weights,
 * sampling and Hours of Service are in the tooltip.
 */
function TripSummary({ plan }: { plan: Plan }) {
	const { trip } = plan;
	const headingRef = useRef<HTMLHeadingElement>(null);

	// Arriving on a Plan (from the planner or a link) lands focus on its name.
	useEffect(() => {
		headingRef.current?.focus({ preventScroll: true });
	}, []);

	return (
		<div className="flex min-w-0 flex-1 flex-col gap-0.5 px-1.5">
			<h1
				ref={headingRef}
				tabIndex={-1}
				className="flex min-w-0 items-center gap-1.5 text-base leading-6 font-semibold tracking-tight outline-none"
			>
				<span className="truncate">{shortPlaceLabel(trip.origin.label)}</span>{" "}
				<Icon
					icon={ArrowRight02Icon}
					role="img"
					aria-hidden={false}
					aria-label="to"
					className="shrink-0 text-muted-foreground"
				/>{" "}
				<span className="truncate">
					{shortPlaceLabel(trip.destination.label)}
				</span>
			</h1>
			<p className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
				<span className="truncate tabular-nums">
					{formatZonedDateTime(trip.departure_utc, trip.origin_time_zone)} ·{" "}
					{formatPounds(trip.load_weight_lb)} lb
				</span>
				<HelpTip id="trip-summary-help" topic="this trip">
					<dl className="grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5">
						<dt>Gross weight</dt>
						<dd className="tabular-nums">
							{formatPounds(trip.gross_weight_lb)} lb
						</dd>
						<dt>Sampling interval</dt>
						<dd className="tabular-nums">{trip.sampling_interval_mi} mi</dd>
						<dt>Hours of service</dt>
						<dd>{trip.hours_of_service ? "On" : "Off"}</dd>
					</dl>
				</HelpTip>
			</p>
		</div>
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
