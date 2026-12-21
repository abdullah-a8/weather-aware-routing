import { Link } from "@tanstack/react-router";
import { CircleHelpIcon, OctagonAlertIcon } from "lucide-react";
import type { Plan } from "@/api/types";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

/** Warnings that change how the whole Plan should be read. */
export function PlanNotices({ plan }: { plan: Plan }) {
	const unknownMiles = plan.routes.some((r) => r.summary.unknown_mi > 0);
	return (
		<>
			{plan.no_safe_route && (
				<Alert variant="destructive" className="border-destructive/50">
					<OctagonAlertIcon aria-hidden="true" />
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
			{(plan.forecast_status !== "complete" || unknownMiles) && (
				<Alert>
					<CircleHelpIcon aria-hidden="true" />
					<AlertTitle>{forecastTitle(plan.forecast_status)}</AlertTitle>
					<AlertDescription>
						Checkpoints without a forecast are Unknown: they count as Unknown
						Miles, shown striped grey, and are never treated as Low.
					</AlertDescription>
				</Alert>
			)}
		</>
	);
}

function forecastTitle(status: Plan["forecast_status"]): string {
	if (status === "unavailable") return "No forecasts could be fetched";
	if (status === "partial") return "Some forecasts could not be fetched";
	return "Some ETAs are beyond the forecast";
}
