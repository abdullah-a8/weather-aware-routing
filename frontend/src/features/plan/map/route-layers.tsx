import type { FeatureCollection, LineString, Point } from "geojson";
import type {
	ExpressionSpecification,
	FilterSpecification,
	GeoJSONSource,
	LineLayerSpecification,
	MapLayerMouseEvent,
	Map as MapLibreMap,
} from "maplibre-gl";
import { useEffect, useMemo, useRef } from "react";
import type { Plan, Route } from "@/api/types";
import { useLowerSheet } from "@/components/map-sheet";
import { useMap } from "@/components/ui/map";
import { isPhone } from "@/hooks/use-phone";
import { riskColorExpression, type Theme } from "@/lib/risk";
import { togglePin, UNPINNED, usePlanViewStore } from "../plan-view-store";
import { checkpointLocator, riskStretchFeatures } from "../route-geometry";
import { signalWhenDrawn } from "./drawn-signal";
import {
	LAYERS,
	MAP_INK,
	mapPadding,
	planLayersBefore,
	reducedMotion,
	SOURCES,
} from "./map-style";

type RouteLayersProps = {
	plan: Plan;
	selected: Route;
	onSelectRoute: (routeId: string) => void;
};

/**
 * Every Route as native MapLibre layers: the others as thin neutral lines,
 * the selected one on top in its Risk Level colours over a dark casing, and
 * its Checkpoints as circles. A click on any Route's line opens it. Selection and hover change source
 * data and feature state; nothing here re-renders per frame.
 */
export function RouteLayers({
	plan,
	selected,
	onSelectRoute,
}: RouteLayersProps) {
	const { map, isLoaded, resolvedTheme } = useMap();
	const store = usePlanViewStore();
	const lowerSheet = useLowerSheet();
	const data = useMemo(() => buildData(plan, selected), [plan, selected]);
	const latest = useRef({ data, onSelectRoute, selected, lowerSheet });
	latest.current = { data, onSelectRoute, selected, lowerSheet };

	// Sources and layers, re-added whenever the style (theme) reloads.
	useEffect(() => {
		if (!map || !isLoaded) return;
		addLayers(map, latest.current.data, resolvedTheme);
		const detach = attachEvents(map, store, (id) =>
			latest.current.onSelectRoute(id ?? latest.current.selected.id),
		);
		const unsignal = signalWhenDrawn(
			map,
			"routesDrawn",
			resolvedTheme,
			() =>
				map.queryRenderedFeatures({ layers: [LAYERS.selectedLine] }).length > 0,
		);
		return () => {
			unsignal();
			detach();
			removeLayers(map);
		};
	}, [map, isLoaded, resolvedTheme, store]);

	// A new selection swaps the data in place and drops the old Route's
	// Checkpoint; a style reload (theme) keeps it.
	const shown = useRef(data);
	useEffect(() => {
		if (!map || !isLoaded) return;
		source(map, SOURCES.routes)?.setData(data.routes);
		source(map, SOURCES.selected)?.setData(data.stretches);
		source(map, SOURCES.checkpoints)?.setData(data.checkpoints);
		if (shown.current === data) return;
		shown.current = data;
		store.set({
			hovered: null,
			hoverFrom: null,
			stopHovered: null,
			...UNPINNED,
		});
	}, [map, isLoaded, data, store]);

	// Hover and pin highlight the Checkpoint; pinning a Checkpoint or a Rest
	// Stop also brings it into view.
	useEffect(() => {
		if (!map || !isLoaded) return;
		let { hovered, pinned, stopPinned } = store.get();
		const bringIntoView = ({ lng, lat }: { lng: number; lat: number }) => {
			// A phone's raised sheet leaves too little map for the popup: it
			// drops to a peek at once, so the padding measures the room left.
			if (isPhone()) latest.current.lowerSheet();
			map.easeTo({
				center: [lng, lat],
				zoom: Math.max(map.getZoom(), 7),
				padding: mapPadding(map),
				duration: reducedMotion() ? 0 : 700,
			});
		};
		const mark = (index: number | null, key: string, on: boolean) => {
			if (index === null || !map.getSource(SOURCES.checkpoints)) return;
			map.setFeatureState(
				{ source: SOURCES.checkpoints, id: index },
				{ [key]: on },
			);
		};
		mark(hovered, "hover", true);
		mark(pinned, "pinned", true);
		return store.subscribe(() => {
			const next = store.get();
			if (next.hovered !== hovered) {
				mark(hovered, "hover", false);
				mark(next.hovered, "hover", true);
				hovered = next.hovered;
			}
			if (next.pinned !== pinned) {
				mark(pinned, "pinned", false);
				mark(next.pinned, "pinned", true);
				pinned = next.pinned;
				const checkpoint = latest.current.selected.checkpoints[pinned ?? -1];
				if (checkpoint) bringIntoView(checkpoint);
			}
			if (next.stopPinned !== stopPinned) {
				stopPinned = next.stopPinned;
				const stop = latest.current.selected.rest_stops[stopPinned ?? -1];
				if (stop) bringIntoView(stop);
			}
		});
	}, [map, isLoaded, store]);

	return null;
}

type RouteProperties = { id: string; selected: boolean; recommended: boolean };
type CheckpointProperties = { index: number; risk: string };

function buildData(plan: Plan, selected: Route) {
	const routes: FeatureCollection<LineString, RouteProperties> = {
		type: "FeatureCollection",
		features: plan.routes.map((route, i) => ({
			type: "Feature",
			id: i,
			properties: {
				id: route.id,
				selected: route.id === selected.id,
				recommended: route.id === plan.recommendation.route_id,
			},
			geometry: { type: "LineString", coordinates: route.geometry },
		})),
	};
	const stretches = riskStretchFeatures(selected, checkpointLocator(selected));
	const checkpoints: FeatureCollection<Point, CheckpointProperties> = {
		type: "FeatureCollection",
		features: selected.checkpoints.map((c) => ({
			type: "Feature",
			id: c.index,
			properties: { index: c.index, risk: c.risk_level },
			geometry: { type: "Point", coordinates: [c.lng, c.lat] },
		})),
	};
	return { routes, stretches, checkpoints };
}

type Data = ReturnType<typeof buildData>;

function addLayers(map: MapLibreMap, data: Data, theme: Theme) {
	const ink = MAP_INK[theme];
	const below = planLayersBefore(map);
	map.addSource(SOURCES.routes, { type: "geojson", data: data.routes });
	map.addSource(SOURCES.selected, { type: "geojson", data: data.stretches });
	map.addSource(SOURCES.checkpoints, {
		type: "geojson",
		data: data.checkpoints,
	});
	const others: FilterSpecification = ["==", ["get", "selected"], false];
	const round: LineLayerSpecification["layout"] = {
		"line-join": "round",
		"line-cap": "round",
	};
	map.addLayer(
		{
			id: LAYERS.otherRoutes,
			type: "line",
			source: SOURCES.routes,
			filter: others,
			layout: round,
			paint: {
				"line-color": [
					"case",
					["boolean", ["feature-state", "hover"], false],
					ink.routeHover,
					ink.route,
				],
				"line-width": ["interpolate", ["linear"], ["zoom"], 4, 2.5, 10, 4.5],
				"line-opacity": 0.9,
			},
		},
		below,
	);
	// A wide invisible line makes the thin ones easy to click and hover.
	map.addLayer(
		{
			id: LAYERS.otherRoutesHit,
			type: "line",
			source: SOURCES.routes,
			filter: others,
			layout: round,
			paint: { "line-width": 18, "line-opacity": 0 },
		},
		below,
	);
	map.addLayer(
		{
			id: LAYERS.selectedCasing,
			type: "line",
			source: SOURCES.selected,
			layout: round,
			paint: {
				"line-color": ink.casing,
				"line-width": ["interpolate", ["linear"], ["zoom"], 4, 7, 10, 11],
				"line-opacity": theme === "dark" ? 0.9 : 0.75,
			},
		},
		below,
	);
	map.addLayer(
		{
			id: LAYERS.selectedLine,
			type: "line",
			source: SOURCES.selected,
			layout: round,
			paint: {
				"line-color": riskColorExpression(theme, "risk"),
				"line-width": ["interpolate", ["linear"], ["zoom"], 4, 4, 10, 7],
			},
		},
		below,
	);
	const lit: ExpressionSpecification = [
		"any",
		["boolean", ["feature-state", "hover"], false],
		["boolean", ["feature-state", "pinned"], false],
	];
	const unknown: ExpressionSpecification = ["==", ["get", "risk"], "unknown"];
	map.addLayer({
		id: LAYERS.checkpoints,
		type: "circle",
		source: SOURCES.checkpoints,
		paint: {
			"circle-radius": [
				"interpolate",
				["linear"],
				["zoom"],
				4,
				["case", lit, 7, 3.5],
				10,
				["case", lit, 10, 6],
			],
			// Unknown is hollow: a grey ring around the casing colour.
			"circle-color": [
				"case",
				unknown,
				ink.casing,
				riskColorExpression(theme, "risk"),
			],
			"circle-stroke-color": [
				"case",
				lit,
				ink.halo === "#ffffff" ? ink.casing : "#ffffff",
				unknown,
				riskColorExpression(theme, "risk"),
				ink.casing,
			],
			"circle-stroke-width": ["case", lit, 2.5, unknown, 2, 1.5],
		},
	});
}

function removeLayers(map: MapLibreMap) {
	try {
		for (const id of [
			LAYERS.checkpoints,
			LAYERS.selectedLine,
			LAYERS.selectedCasing,
			LAYERS.otherRoutesHit,
			LAYERS.otherRoutes,
		]) {
			if (map.getLayer(id)) map.removeLayer(id);
		}
		for (const id of [SOURCES.checkpoints, SOURCES.selected, SOURCES.routes]) {
			if (map.getSource(id)) map.removeSource(id);
		}
	} catch {
		// The map is already gone.
	}
}

/** `selectRoute()` with no id opens the selected Route itself. */
function attachEvents(
	map: MapLibreMap,
	store: ReturnType<typeof usePlanViewStore>,
	selectRoute: (id?: string) => void,
) {
	let hoveredRoute: number | null = null;
	const canvas = map.getCanvas();

	const onRouteMove = (e: MapLayerMouseEvent) => {
		const id = e.features?.[0]?.id;
		if (typeof id !== "number" || id === hoveredRoute) return;
		if (hoveredRoute !== null)
			map.setFeatureState(
				{ source: SOURCES.routes, id: hoveredRoute },
				{ hover: false },
			);
		hoveredRoute = id;
		map.setFeatureState({ source: SOURCES.routes, id }, { hover: true });
		canvas.style.cursor = "pointer";
	};
	const onRouteLeave = () => {
		if (hoveredRoute !== null)
			map.setFeatureState(
				{ source: SOURCES.routes, id: hoveredRoute },
				{ hover: false },
			);
		hoveredRoute = null;
		canvas.style.cursor = "";
	};
	// What is drawn on top takes the click: a marker (a Rest Stop, a label)
	// over the map, whose click reaches the map too; a Checkpoint over any
	// line; the selected Route over another where they share the road.
	const under = (e: MapLayerMouseEvent, layers: string[]) =>
		map.queryRenderedFeatures(e.point, { layers }).length > 0;
	const unlessOnMarker =
		(handle: (e: MapLayerMouseEvent) => void) => (e: MapLayerMouseEvent) => {
			const target = e.originalEvent?.target;
			if (target instanceof Element && target.closest(".maplibregl-marker"))
				return;
			handle(e);
		};
	const onRouteClick = unlessOnMarker((e) => {
		if (under(e, [LAYERS.checkpoints, LAYERS.selectedCasing])) return;
		const id = e.features?.[0]?.properties?.id;
		if (typeof id === "string") selectRoute(id);
	});
	const onSelectedMove = () => {
		canvas.style.cursor = "pointer";
	};
	const onSelectedLeave = () => {
		canvas.style.cursor = "";
	};
	const onSelectedClick = unlessOnMarker((e) => {
		if (!under(e, [LAYERS.checkpoints])) selectRoute();
	});
	// A hover starts on entering a Checkpoint, not on every move over it, so
	// a card closed under the pointer stays closed until it comes back.
	let entered: number | null = null;
	const onCheckpointMove = (e: MapLayerMouseEvent) => {
		const id = e.features?.[0]?.id;
		if (typeof id !== "number") return;
		canvas.style.cursor = "pointer";
		if (id === entered) return;
		entered = id;
		store.set({ hovered: id, hoverFrom: "map" });
	};
	const onCheckpointLeave = () => {
		entered = null;
		canvas.style.cursor = "";
		store.set({ hovered: null, hoverFrom: null });
	};
	const onCheckpointClick = unlessOnMarker((e) => {
		const id = e.features?.[0]?.id;
		if (typeof id === "number") togglePin(store, id);
	});
	// A click on empty map unpins.
	const onMapClick = unlessOnMarker((e) => {
		if (!under(e, [LAYERS.checkpoints])) store.set(UNPINNED);
	});

	map.on("mousemove", LAYERS.otherRoutesHit, onRouteMove);
	map.on("mouseleave", LAYERS.otherRoutesHit, onRouteLeave);
	map.on("click", LAYERS.otherRoutesHit, onRouteClick);
	map.on("mousemove", LAYERS.selectedCasing, onSelectedMove);
	map.on("mouseleave", LAYERS.selectedCasing, onSelectedLeave);
	map.on("click", LAYERS.selectedCasing, onSelectedClick);
	map.on("mousemove", LAYERS.checkpoints, onCheckpointMove);
	map.on("mouseleave", LAYERS.checkpoints, onCheckpointLeave);
	map.on("click", LAYERS.checkpoints, onCheckpointClick);
	map.on("click", onMapClick);
	return () => {
		map.off("mousemove", LAYERS.otherRoutesHit, onRouteMove);
		map.off("mouseleave", LAYERS.otherRoutesHit, onRouteLeave);
		map.off("click", LAYERS.otherRoutesHit, onRouteClick);
		map.off("mousemove", LAYERS.selectedCasing, onSelectedMove);
		map.off("mouseleave", LAYERS.selectedCasing, onSelectedLeave);
		map.off("click", LAYERS.selectedCasing, onSelectedClick);
		map.off("mousemove", LAYERS.checkpoints, onCheckpointMove);
		map.off("mouseleave", LAYERS.checkpoints, onCheckpointLeave);
		map.off("click", LAYERS.checkpoints, onCheckpointClick);
		map.off("click", onMapClick);
		canvas.style.cursor = "";
	};
}

function source(map: MapLibreMap, id: string): GeoJSONSource | undefined {
	return map.getSource<GeoJSONSource>(id);
}
