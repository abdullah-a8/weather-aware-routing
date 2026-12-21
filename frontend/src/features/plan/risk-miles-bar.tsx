import type { RouteSummary } from "@/api/types";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatMiles } from "@/lib/format";
import {
	RISK_STATUSES,
	type RiskStatus,
	riskCssVar,
	riskLabel,
} from "@/lib/risk";
import { RiskDot } from "./risk-chip";

const SUMMARY_KEYS: Record<RiskStatus, keyof RouteSummary> = {
	low: "low_mi",
	moderate: "moderate_mi",
	high: "high_mi",
	severe: "severe_mi",
	no_travel: "no_travel_mi",
	unknown: "unknown_mi",
};

export function riskMiles(
	summary: RouteSummary,
): { status: RiskStatus; miles: number }[] {
	return RISK_STATUSES.map((status) => ({
		status,
		miles: (summary[SUMMARY_KEYS[status]] as number | null) ?? 0,
	})).filter((entry) => entry.miles > 0);
}

/**
 * The Route's length split by Risk Level, in proportion: Low…No Travel, then
 * Unknown. Each part names its exact miles on hover or keyboard focus; with
 * `legend`, every level's miles are listed under the bar as well.
 */
export function RiskMilesBar({
	summary,
	distanceMi,
	legend = false,
}: {
	summary: RouteSummary;
	distanceMi: number;
	legend?: boolean;
}) {
	const parts = riskMiles(summary);
	return (
		<div className="relative z-[1] flex flex-col gap-2">
			<div className="flex h-1.5 w-full gap-px rounded-full">
				{parts.map(({ status, miles }) => (
					<Tooltip key={status}>
						<TooltipTrigger
							render={
								// biome-ignore lint/a11y/noNoninteractiveTabindex: a bar part reveals its miles on focus
								<span tabIndex={0} />
							}
							aria-label={`${riskLabel(status)}: ${formatMiles(miles)}`}
							className="h-full min-w-1 outline-none first:rounded-l-full last:rounded-r-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
							style={{
								flexGrow: miles / distanceMi,
								flexBasis: 0,
								background:
									status === "unknown"
										? `repeating-linear-gradient(135deg, ${riskCssVar("unknown")} 0 3px, transparent 3px 6px)`
										: riskCssVar(status),
							}}
						/>
						<TooltipContent>
							{riskLabel(status)}: {formatMiles(miles)}
						</TooltipContent>
					</Tooltip>
				))}
			</div>
			{legend && (
				<ul
					aria-label="Risk miles"
					className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground"
				>
					{parts.map(({ status, miles }) => (
						<li key={status} className="flex items-center gap-1.5">
							<RiskDot status={status} className="size-2" />
							<span>
								{riskLabel(status)}{" "}
								<span className="text-foreground tabular-nums">
									{formatMiles(miles)}
								</span>
							</span>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
