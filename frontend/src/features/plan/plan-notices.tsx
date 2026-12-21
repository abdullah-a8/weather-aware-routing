import { HelpCircleIcon, OctagonAlertIcon } from "@hugeicons/core-free-icons";
import { Link } from "@tanstack/react-router";
import type { Plan } from "@/api/types";
import { Icon } from "@/components/icon";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

/** Warnings that change how the whole Plan should be read. */
export function PlanNotices({ plan }: { plan: Plan }) {
	return (
		<>
			{plan.no_safe_route && (
				<Alert variant="destructive" className="border-destructive/50">
					<Icon icon={OctagonAlertIcon} />
					<AlertTitle>No Safe Route at this Departure Time</AlertTitle>
					<AlertDescription>
						Every Route has No Travel miles. The Recommendation has the fewest,
						but it is not safe to drive.{" "}
						<Link to="/" search={{ from: plan.id }}>
							Plan the trip with a later Departure Time
						</Link>
						.
					</AlertDescription>
				</Alert>
			)}
			{plan.forecast_status !== "complete" && (
				<Alert>
					<Icon icon={HelpCircleIcon} />
					<AlertTitle>
						{plan.forecast_status === "unavailable"
							? "No Checkpoint has a forecast"
							: "Some Checkpoints have no forecast"}
					</AlertTitle>
					<AlertDescription>
						The forecast couldn't be fetched, doesn't reach their ETA, or a very
						long Plan used up its forecast budget (a wider Sampling Interval
						needs fewer). They are Unknown: counted as Unknown Miles, shown grey
						on the map (hollow rings at Checkpoints) and striped in the Route
						Summary bar, and never treated as Low.
					</AlertDescription>
				</Alert>
			)}
		</>
	);
}
