import { useEffect, useRef } from "react";
import type { Plan } from "@/api/types";
import { mapCovers, useMapSheet } from "@/components/map-sheet";
import { useMap } from "@/components/ui/map";
import { hasPinned, usePlanViewStore } from "../plan-view-store";
import { mapPadding, reducedMotion } from "./map-style";

/**
 * Below this many px of map left in view above a phone's sheet, the Routes
 * would frame as a speck, or not at all once the margins are taken.
 */
const MIN_VISIBLE = 120;

/**
 * Frames every Route of the Plan once, clear of the panel overlays, and again
 * whenever a phone's sheet settles on another snap point, unless a
 * Checkpoint is pinned or the sheet leaves too little map to frame them in
 * (then the camera stays until it comes down). A theme switch reloads the
 * style but keeps the view, so it does not refit.
 */
export function FitToRoutes({ plan }: { plan: Plan }) {
	const { map, isLoaded } = useMap();
	const sheet = useMapSheet();
	const store = usePlanViewStore();
	const framed = useRef<string | null>(null);

	useEffect(() => {
		const key = `${plan.id}:${sheet}`;
		if (!map || !isLoaded || framed.current === key) return;
		// Pinning lowers the sheet and brings its point into view: keep it.
		if (framed.current !== null && hasPinned(store.get())) {
			framed.current = key;
			return;
		}
		const container = map.getContainer();
		if (container.clientHeight - mapCovers(container).bottom < MIN_VISIBLE) {
			framed.current = key;
			return;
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
	}, [map, isLoaded, plan, sheet, store]);

	return null;
}
