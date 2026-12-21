import { createFileRoute } from "@tanstack/react-router";
import { Attribution } from "@/components/attribution";
import { MapLayout } from "@/components/map-layout";
import { TripMap } from "@/features/trip/trip-map";

export const Route = createFileRoute("/")({ component: Planner });

function Planner() {
	return (
		<MapLayout
			label="Trip"
			panel={
				<div className="flex min-h-full flex-col gap-6 px-5 pt-2 pb-5 md:pt-6">
					<header className="flex flex-col gap-1">
						<h1 className="text-xl font-semibold tracking-tight">
							Plan a trip
						</h1>
						<p className="text-muted-foreground">
							Compare three routes by the weather your truck meets at each
							Checkpoint, and get a recommended one.
						</p>
					</header>
					<Attribution className="mt-auto" />
				</div>
			}
			map={<TripMap origin={null} destination={null} />}
		/>
	);
}
