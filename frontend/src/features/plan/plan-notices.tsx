import { OctagonAlertIcon } from "@hugeicons/core-free-icons";
import { Link } from "@tanstack/react-router";
import type { Plan } from "@/api/types";
import { Icon } from "@/components/icon";
import { buttonVariants } from "@/components/ui/button";

/**
 * No Safe Route: every Route has No Travel miles. It holds for the whole
 * Plan, so it stays on screen above the Routes, with the way out: the same
 * Trip at a later Departure Time.
 */
export function PlanNotices({ plan }: { plan: Plan }) {
	if (!plan.no_safe_route) return null;
	return (
		<div
			role="alert"
			className="flex items-start gap-2.5 rounded-xl bg-destructive/10 p-3 text-destructive dark:bg-destructive/20"
		>
			<Icon icon={OctagonAlertIcon} size={20} className="shrink-0" />
			<div className="flex min-w-0 flex-1 flex-col gap-2">
				<div className="flex flex-col gap-0.5">
					<p className="leading-5 font-semibold">No safe route at this time</p>
					<p className="text-sm text-foreground">
						Every route has No Travel miles.
					</p>
				</div>
				<Link
					to="/"
					search={{ from: plan.id }}
					className={buttonVariants({
						variant: "outline",
						className: "h-9 self-start px-3",
					})}
				>
					Try a later departure
				</Link>
			</div>
		</div>
	);
}
