import { OctagonAlertIcon } from "@hugeicons/core-free-icons";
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
		</>
	);
}
