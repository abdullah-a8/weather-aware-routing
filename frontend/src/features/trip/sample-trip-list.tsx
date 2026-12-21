import { ArrowRight02Icon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/icon";
import { formatPounds } from "@/lib/format";
import { SAMPLE_TRIPS, type SampleTrip } from "./sample-trips";

export function SampleTripList({
	onPick,
	disabled,
}: {
	onPick: (trip: SampleTrip) => void;
	disabled?: boolean;
}) {
	return (
		<fieldset disabled={disabled} className="flex min-w-0 flex-col gap-2">
			<legend className="mb-2 text-label font-semibold">Sample Trips</legend>
			<ul className="divide-y overflow-hidden rounded-lg border">
				{SAMPLE_TRIPS.map((trip) => (
					<li key={trip.id}>
						<button
							type="button"
							onClick={() => onPick(trip)}
							aria-label={`${trip.origin.label} to ${trip.destination.label}, ${formatPounds(trip.load_weight_lb)} lb`}
							className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-50"
						>
							<span className="flex min-w-0 items-center gap-1.5">
								<span className="truncate">{trip.origin.label}</span>
								<Icon
									icon={ArrowRight02Icon}
									className="shrink-0 text-muted-foreground"
								/>
								<span className="truncate">{trip.destination.label}</span>
							</span>
							<span className="shrink-0 text-xs text-muted-foreground tabular-nums">
								{formatPounds(trip.load_weight_lb)} lb
							</span>
						</button>
					</li>
				))}
			</ul>
		</fieldset>
	);
}
