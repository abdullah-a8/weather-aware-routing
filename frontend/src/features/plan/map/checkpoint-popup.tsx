import { useEffect } from "react";
import type { Route } from "@/api/types";
import { MapPopup } from "@/components/ui/map";
import { CheckpointHeading, CheckpointWeather } from "../checkpoint-facts";
import { usePlanView, usePlanViewStore } from "../plan-view-store";

/**
 * The facts of one Checkpoint over the map: the pinned one (clicked here or
 * in the timeline), else the one under the pointer on the map. Escape, or
 * activating the pinned Checkpoint again, unpins it.
 */
export function CheckpointPopup({ route }: { route: Route }) {
	const store = usePlanViewStore();
	const pinned = usePlanView((s) => s.pinned);
	const mapHovered = usePlanView((s) =>
		s.hoverFrom === "map" ? s.hovered : null,
	);
	useEffect(() => {
		if (pinned === null) return;
		const unpinOnEscape = (event: KeyboardEvent) => {
			if (event.key === "Escape") store.set({ pinned: null });
		};
		document.addEventListener("keydown", unpinOnEscape);
		return () => document.removeEventListener("keydown", unpinOnEscape);
	}, [pinned, store]);

	const index = pinned ?? mapHovered;
	const checkpoint = index === null ? undefined : route.checkpoints[index];
	if (!checkpoint) return null;

	return (
		<MapPopup
			key={`${route.id}-${checkpoint.index}`}
			longitude={checkpoint.lng}
			latitude={checkpoint.lat}
			offset={14}
			closeOnClick={false}
			closeButton={pinned !== null}
			onClose={() => store.set({ pinned: null })}
			className="w-64 max-w-none p-3 text-sm"
		>
			<div className="flex flex-col gap-2 pr-4">
				<CheckpointHeading checkpoint={checkpoint} />
				<CheckpointWeather checkpoint={checkpoint} />
			</div>
		</MapPopup>
	);
}
