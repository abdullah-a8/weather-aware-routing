import { type RiskStatus, riskCssVar, riskLabel } from "@/lib/risk";
import { cn } from "@/lib/utils";

/** A Risk Level swatch; Unknown is a hollow grey ring, never a filled colour. */
export function RiskDot({
	status,
	className,
}: {
	status: RiskStatus;
	className?: string;
}) {
	const colour = riskCssVar(status);
	return (
		<span
			aria-hidden="true"
			className={cn("inline-block size-2.5 shrink-0 rounded-full", className)}
			style={
				status === "unknown"
					? { boxShadow: `inset 0 0 0 2px ${colour}` }
					: { backgroundColor: colour }
			}
		/>
	);
}

/** "● Severe": the level named, never colour alone. */
export function RiskChip({
	status,
	className,
}: {
	status: RiskStatus;
	className?: string;
}) {
	return (
		<span
			className={cn(
				"inline-flex h-5 shrink-0 items-center gap-1.5 rounded-full border px-2 text-xs font-medium whitespace-nowrap",
				className,
			)}
		>
			<RiskDot status={status} className="size-2" />
			{riskLabel(status)}
		</span>
	);
}
