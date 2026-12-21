import { ArrowRight02Icon, PencilEdit02Icon } from "@hugeicons/core-free-icons";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import type { Plan } from "@/api/types";
import { BrandMark } from "@/components/brand-mark";
import { Dot, Dotted } from "@/components/dot";
import { Icon } from "@/components/icon";
import { buttonVariants } from "@/components/ui/button";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatPounds } from "@/lib/format";
import { shortPlaceLabel } from "@/lib/place";
import { formatZonedDateTime } from "@/lib/time";
import { forecastNote } from "./forecast-note";
import { PlanMenu } from "./plan-menu";
import { StatusChips } from "./status-chips";

/**
 * The Trip this Plan answers in one row (places, departure and load, the
 * rest in a tooltip), with ways to edit it or act on the Plan, then chips
 * for what changes how the Plan reads.
 */
export function PlanHeader({ plan }: { plan: Plan }) {
	return (
		<header className="flex flex-col gap-2">
			<div className="flex items-center gap-1">
				<BrandMark />
				<TripSummary plan={plan} />
				{/* Flush with the card's edge, like the trip card's buttons. */}
				<div className="-mr-1 flex shrink-0">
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
					<PlanMenu plan={plan} />
				</div>
			</div>

			<StatusChips plan={plan} />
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

	const details = (
		<span className="flex flex-col gap-1">
			<dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-0.5">
				<dt>Gross weight</dt>
				<dd className="tabular-nums">
					{formatPounds(trip.gross_weight_lb)} lb
				</dd>
				<dt>Sampling interval</dt>
				<dd className="tabular-nums">{trip.sampling_interval_mi} mi</dd>
				<dt>Hours of service</dt>
				<dd>{trip.hours_of_service ? "On" : "Off"}</dd>
			</dl>
			{note && (
				<span>
					<Dotted text={note} />
				</span>
			)}
		</span>
	);

	return (
		<div className="flex min-w-0 flex-1 flex-col gap-0.5 px-0.5">
			<h1
				ref={headingRef}
				tabIndex={-1}
				className="flex min-w-0 items-center gap-1 text-base leading-6 font-semibold tracking-tight outline-none"
			>
				{/* Short of room, the Destination gives way first. */}
				<span className="max-w-[60%] shrink-0 truncate">
					{shortPlaceLabel(trip.origin.label)}
				</span>{" "}
				<Icon
					icon={ArrowRight02Icon}
					role="img"
					aria-hidden={false}
					aria-label="to"
					className="shrink-0 text-muted-foreground"
				/>{" "}
				<span className="min-w-0 truncate">
					{shortPlaceLabel(trip.destination.label)}
				</span>
			</h1>
			{/* The line itself shows the rest of the Trip, on hover or focus. */}
			<Tooltip>
				<TooltipTrigger
					render={
						<button
							type="button"
							aria-describedby="trip-summary-details"
							className="min-w-0 self-start truncate rounded-sm text-left text-xs text-muted-foreground tabular-nums decoration-muted-foreground/40 decoration-dotted underline-offset-3 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
						/>
					}
				>
					{formatZonedDateTime(trip.departure_utc, trip.origin_time_zone)}
					<Dot />
					{formatPounds(trip.load_weight_lb)} lb
				</TooltipTrigger>
				<TooltipContent side="bottom" className="block">
					{details}
				</TooltipContent>
			</Tooltip>
			<span id="trip-summary-details" className="sr-only">
				{details}
			</span>
		</div>
	);
}
