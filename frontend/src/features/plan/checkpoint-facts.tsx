import type { Checkpoint } from "@/api/types";
import { Dotted } from "@/components/dot";
import { formatMileCount } from "@/lib/format";
import { formatZonedTime } from "@/lib/time";
import { RiskChip } from "./risk-chip";
import { checkpointReadings, describeGoverningFactor } from "./timeline";

/** The map card's heading for a Checkpoint: its Mile and Risk Level. */
export function CheckpointTitle({ checkpoint }: { checkpoint: Checkpoint }) {
	return (
		<>
			<h3 className="font-semibold tabular-nums">
				Mile {formatMileCount(checkpoint.mile)}
			</h3>
			<RiskChip status={checkpoint.risk_level} />
		</>
	);
}

/**
 * The rest of a Checkpoint's card: when the truck gets there, why it is as
 * risky as it is, and the other readings, each named ("Gust 65 mph").
 */
export function CheckpointFacts({ checkpoint }: { checkpoint: Checkpoint }) {
	const reason = describeGoverningFactor(checkpoint);
	const readings = checkpointReadings(checkpoint);
	return (
		<>
			<p className="-mt-1 text-muted-foreground tabular-nums">
				ETA {formatZonedTime(checkpoint.eta_utc, checkpoint.time_zone)}
			</p>
			{reason ? (
				<p className="font-medium tabular-nums">
					<Dotted text={reason} />
				</p>
			) : (
				<p className="text-muted-foreground">No forecast for this ETA</p>
			)}
			{readings.length > 0 && (
				<dl className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs">
					{readings.map(([label, value]) => (
						<div key={label} className="flex items-baseline gap-1.5">
							<dt className="text-muted-foreground">{label}</dt>{" "}
							<dd className="font-medium whitespace-nowrap tabular-nums">
								{value}
							</dd>
						</div>
					))}
				</dl>
			)}
		</>
	);
}
