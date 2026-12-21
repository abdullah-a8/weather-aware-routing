import { useEffect, useRef } from "react";
import type { Plan } from "@/api/types";
import { useMap } from "@/components/ui/map";
import { mapPadding } from "./map-style";

/**
 * Frames every Route of the Plan once, clear of the panel overlays. A theme
 * switch reloads the style but keeps the view, so it does not refit.
 */
export function FitToRoutes({ plan }: { plan: Plan }) {
	const { map, isLoaded } = useMap();
	const framed = useRef<string | null>(null);

	useEffect(() => {
		if (!map || !isLoaded || framed.current === plan.id) return;
		framed.current = plan.id;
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
			{ padding: mapPadding(map), maxZoom: 9, duration: 0 },
		);
	}, [map, isLoaded, plan]);

	return null;
}
