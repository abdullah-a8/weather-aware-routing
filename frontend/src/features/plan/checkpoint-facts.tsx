import type { Checkpoint } from "@/api/types";
import {
	formatFactorValue,
	formatMileCount,
	formatSpeed,
	formatTemperature,
} from "@/lib/format";
import { formatZonedTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { RiskChip } from "./risk-chip";
import { describeGoverningFactor } from "./timeline";

/**
 * The headline of a Checkpoint: where, when, how risky and why. `compact`
 * leaves out the ETA, for the timeline, which shows it in its own column.
 */
export function CheckpointHeading({
	checkpoint,
	compact = false,
}: {
	checkpoint: Checkpoint;
	compact?: boolean;
}) {
	const reason = describeGoverningFactor(checkpoint);
	return (
		<span className="flex min-w-0 flex-col gap-0.5">
			<span className="flex items-center gap-2">
				<span className="font-semibold tabular-nums">
					Mile {formatMileCount(checkpoint.mile)}
				</span>
				<RiskChip status={checkpoint.risk_level} />
			</span>
			{!compact && (
				<span className="text-muted-foreground tabular-nums">
					ETA {formatZonedTime(checkpoint.eta_utc, checkpoint.time_zone)}
				</span>
			)}
			{reason ? (
				<span className="font-medium">{reason}</span>
			) : (
				<span className="text-muted-foreground">No forecast for this ETA</span>
			)}
		</span>
	);
}

/** Every weather value at a Checkpoint, the same in the timeline and the map popup. */
export function CheckpointWeather({
	checkpoint,
	className,
	id,
}: {
	checkpoint: Checkpoint;
	className?: string;
	id?: string;
}) {
	if (checkpoint.risk_level === "unknown") return null;
	const values = [
		["Wind", formatFactorValue("wind", checkpoint.wind_mph)],
		["Gust", formatSpeed(checkpoint.gust_mph)],
		["Rain", formatFactorValue("rain", checkpoint.rain_in_per_h)],
		["Snow", formatFactorValue("snow", checkpoint.snow_in_per_h)],
		["Temp", formatTemperature(checkpoint.temperature_f)],
	] as const;
	return (
		<dl
			id={id}
			className={cn(
				"grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-x-3 gap-y-0.5 text-xs",
				className,
			)}
		>
			{values.map(([label, value]) => (
				<div key={label} className="flex gap-1.5">
					<dt className="text-muted-foreground">{label}</dt>
					<dd className="tabular-nums">{value}</dd>
				</div>
			))}
		</dl>
	);
}
