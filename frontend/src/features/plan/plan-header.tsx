import {
	ArrowRight02Icon,
	CloudAngledZapIcon,
	PencilEdit02Icon,
} from "@hugeicons/core-free-icons";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import type { Plan } from "@/api/types";
import { BrandMark } from "@/components/brand-mark";
import { HelpTip } from "@/components/help-tip";
import { Icon } from "@/components/icon";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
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
import { forecastNote } from "./forecast-note";
import { PlanMenu } from "./plan-menu";

/**
 * The Trip this Plan answers in one row (places, departure and load, the
 * rest in a tooltip), with ways to edit it or act on the Plan.
 */
export function PlanHeader({ plan }: { plan: Plan }) {
	const { scenario } = plan;
	const navigate = useNavigate();
	const rerun = useRerunPlan();
	const problem = rerun.error ? describePlanError(rerun.error) : null;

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
				<PlanMenu
					plan={plan}
					refreshing={rerun.isPending}
					onRefresh={() =>
						rerun.mutate(plan.id, {
							onSuccess: (next) =>
								navigate({
									to: "/plan/$planId",
									params: { planId: next.id },
								}),
						})
					}
				/>
			</div>

			{scenario && (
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
			)}

			{problem && (
				<Alert variant="destructive" className="border-destructive/40">
					<AlertTitle>{problem.title}</AlertTitle>
					<AlertDescription>{problem.message}</AlertDescription>
				</Alert>
			)}
		</header>
	);
}

/**
 * "Denver, CO → Salt Lake City, UT" over "Thu 12 Mar, 8:00 AM MDT · 45,000 lb",
 * each on one line. The departure is in the Origin's zone; the weights,
 * sampling, Hours of Service and the forecast's date are in the tooltip.
 */
function TripSummary({ plan }: { plan: Plan }) {
	const { trip } = plan;
	const note = forecastNote(plan);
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
			<div className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
				<span className="truncate tabular-nums">
					{formatZonedDateTime(trip.departure_utc, trip.origin_time_zone)} ·{" "}
					{formatPounds(trip.load_weight_lb)} lb
				</span>
				<HelpTip id="trip-summary-help" topic="this trip">
					<span className="flex flex-col gap-1">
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
						{note && <span>{note}</span>}
					</span>
				</HelpTip>
			</div>
		</div>
	);
}
