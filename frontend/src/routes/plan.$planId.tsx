import { createFileRoute } from "@tanstack/react-router";
import { BaseMap } from "@/components/base-map";
import { MapLayout } from "@/components/map-layout";
import { Skeleton } from "@/components/ui/skeleton";

export const Route = createFileRoute("/plan/$planId")({ component: PlanPage });

/** Placeholder until the Plan view lands: the layout it will load into. */
function PlanPage() {
	return (
		<MapLayout label="Plan" panel={<PlanPanelSkeleton />} map={<BaseMap />} />
	);
}

function PlanPanelSkeleton() {
	return (
		<div
			aria-busy="true"
			className="flex flex-col gap-6 px-5 pt-2 pb-5 md:pt-6"
		>
			<span className="sr-only">Loading the Plan…</span>
			<div className="flex flex-col gap-2">
				<Skeleton className="h-6 w-2/3" />
				<Skeleton className="h-4 w-1/2" />
			</div>
			<Skeleton className="h-20 w-full rounded-lg" />
			<div className="flex flex-col gap-3">
				{["a", "b", "c"].map((key) => (
					<div key={key} className="flex flex-col gap-3 rounded-lg border p-3">
						<div className="flex items-center justify-between">
							<Skeleton className="h-4 w-1/3" />
							<Skeleton className="h-4 w-16" />
						</div>
						<Skeleton className="h-2 w-full rounded-full" />
						<div className="flex gap-4">
							<Skeleton className="h-3 w-14" />
							<Skeleton className="h-3 w-14" />
							<Skeleton className="h-3 w-14" />
						</div>
					</div>
				))}
			</div>
		</div>
	);
}
