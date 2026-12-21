import {
	FastWindIcon,
	RainDropIcon,
	SnowflakeIcon,
	ThermometerIcon,
	WindIcon,
} from "@hugeicons/core-free-icons";
import type { Checkpoint } from "@/api/types";
import { Icon } from "@/components/icon";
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
 * leaves out the ETA, for the timeline, which shows it in its own column;
 * otherwise (the map's card) the Mile is the card's heading.
 */
export function CheckpointHeading({
	checkpoint,
	compact = false,
}: {
	checkpoint: Checkpoint;
	compact?: boolean;
}) {
	const reason = describeGoverningFactor(checkpoint);
	// Inside the timeline's button only phrasing content is allowed.
	const Box = compact ? "span" : "div";
	const Mile = compact ? "span" : "h3";
	return (
		<Box className="flex min-w-0 flex-col gap-0.5">
			<Box className="flex items-center gap-2">
				<Mile className="font-semibold tabular-nums">
					Mile {formatMileCount(checkpoint.mile)}
				</Mile>
				<RiskChip status={checkpoint.risk_level} />
			</Box>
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
		</Box>
	);
}

/**
 * Every weather value at a Checkpoint, the same in the timeline and the map
 * popup: an icon per value, its name kept for screen readers ("Wind 5 mph").
 */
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
		[WindIcon, "Wind", formatFactorValue("wind", checkpoint.wind_mph)],
		[FastWindIcon, "Gust", formatSpeed(checkpoint.gust_mph)],
		[RainDropIcon, "Rain", formatFactorValue("rain", checkpoint.rain_in_per_h)],
		[
			SnowflakeIcon,
			"Snow",
			formatFactorValue("snow", checkpoint.snow_in_per_h),
		],
		[
			ThermometerIcon,
			"Temperature",
			formatTemperature(checkpoint.temperature_f),
		],
	] as const;
	return (
		<dl
			id={id}
			className={cn(
				"grid grid-cols-[repeat(3,auto)] justify-start gap-x-3 gap-y-0.5 text-xs text-muted-foreground",
				className,
			)}
		>
			{values.map(([icon, label, value]) => (
				<div key={label} className="flex items-center gap-1">
					<dt>
						<Icon icon={icon} />
						<span className="sr-only">{label}</span>
					</dt>{" "}
					<dd className="whitespace-nowrap text-foreground/80 tabular-nums">
						{value}
					</dd>
				</div>
			))}
		</dl>
	);
}
