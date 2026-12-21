import type { Map as MapLibreMap } from "maplibre-gl";

/**
 * Marks the map container once part of the Plan map is really on screen
 * (`data-routes-drawn`, `data-heatmap-drawn`, set to the theme it was drawn
 * in), so end-to-end tests can tell a drawn map from an empty canvas. Checked
 * whenever the map goes idle; the mark is removed by the returned function.
 * With `follow`, every idle checks again and drops the mark while not drawn.
 */
export function signalWhenDrawn(
	map: MapLibreMap,
	name: "routesDrawn" | "heatmapDrawn",
	value: string,
	isDrawn: () => boolean,
	{ follow = false }: { follow?: boolean } = {},
): () => void {
	const { dataset } = map.getContainer();
	const check = () => {
		if (!isDrawn()) {
			if (follow) delete dataset[name];
			return;
		}
		dataset[name] = value;
		if (!follow) map.off("idle", check);
	};
	map.on("idle", check);
	// Make sure another idle comes, even if the map is already at rest.
	map.triggerRepaint();
	return () => {
		map.off("idle", check);
		delete dataset[name];
	};
}
