import { useEffect, useRef, useState } from "react";
import type { Plan } from "@/api/types";
import { hasRoomToFrame, useMapSheet } from "@/components/map-sheet";
import { useMap } from "@/components/ui/map";
import { hasPinned, usePlanViewStore } from "../plan-view-store";
import { mapPadding, reducedMotion } from "./map-style";

/**
 * Frames every Route of the Plan once, clear of the panel overlays, and again
 * whenever a phone's sheet settles on another snap point, unless a
 * Checkpoint is pinned or the sheet leaves too little map to frame them in
 * (then the camera stays until it comes down, or the phone is turned
 * upright). A theme switch reloads the
 * style but keeps the view, so it does not refit.
 */
export function FitToRoutes({ plan }: { plan: Plan }) {
	const { map, isLoaded } = useMap();
	const sheet = useMapSheet();
	const store = usePlanViewStore();
	const framed = useRef<string | null>(null);
	const [turns, setTurns] = useState(0);

	// biome-ignore lint/correctness/useExhaustiveDependencies: turning the phone can make room.
	useEffect(() => {
		const key = `${plan.id}:${sheet}`;
		if (!map || !isLoaded || framed.current === key) return;
		// Pinning lowers the sheet and brings its point into view: keep it.
		if (framed.current !== null && hasPinned(store.get())) {
			framed.current = key;
			return;
		}
		if (!hasRoomToFrame(map.getContainer())) {
			framed.current = `${key}:waiting`;
			let settled: ReturnType<typeof setTimeout>;
			// Once the sheet has taken its place on the new screen too.
			const turned = () => {
				clearTimeout(settled);
				settled = setTimeout(() => setTurns((n) => n + 1), 150);
			};
			map.on("resize", turned);
			return () => {
				clearTimeout(settled);
				map.off("resize", turned);
			};
		}
		// The first frame is instant; later ones glide with the sheet.
		const duration = framed.current === null || reducedMotion() ? 0 : 300;
		framed.current = key;
		let west = 180;
		let south = 90;
		let east = -180;
		let north = -90;
		for (const route of plan.routes) {
			for (const [lng, lat] of route.geometry) {
				west = Math.min(west, lng);
				east = Math.max(east, lng);
				south = Math.min(south, lat);
				north = Math.max(north, lat);
			}
		}
		map.fitBounds(
			[
				[west, south],
				[east, north],
			],
			// The padding a pinned Checkpoint's glide left on the camera is
			// replaced, not added to.
			{
				padding: mapPadding(map),
				absolutePadding: true,
				maxZoom: 9,
				duration,
			},
		);
	}, [map, isLoaded, plan, sheet, store, turns]);

	return null;
}
