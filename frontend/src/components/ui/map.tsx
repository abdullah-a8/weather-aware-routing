"use client";

import type * as MapLibreGL from "maplibre-gl";
import type { MarkerOptions, PopupOptions } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
	FullScreenIcon,
	Gps01Icon,
	Loading03Icon,
	MinusSignIcon,
	PlusSignIcon,
} from "@hugeicons/core-free-icons";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import {
	createContext,
	forwardRef,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useImperativeHandle,
	useMemo,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";

import { Icon } from "@/components/icon";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

type MapLibreModule = typeof MapLibreGL;

let maplibrePromise: Promise<MapLibreModule> | null = null;

function loadMapLibre() {
	maplibrePromise ??= import("maplibre-gl")
		.then((lib) => {
			// The worker ships with the app (a hashed asset), never from a CDN.
			lib.setWorkerUrl(maplibreWorkerUrl);
			return lib;
		})
		.catch((error) => {
			maplibrePromise = null;
			throw error;
		});
	return maplibrePromise;
}

if (typeof window !== "undefined") loadMapLibre().catch(() => {});

const defaultStyles = {
	dark: "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json",
	light: "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",
};

// A tile-less, dependency-free style with a transparent background. Use it for
// data visualizations (choropleths, world arcs, dot maps) where you draw your
// own layers and don't need a street basemap. The easiest way to opt in is the
// `blank` prop:
//   <Map blank>...</Map>
// The transparent background lets the themed container show through.
const blankMapStyle: MapLibreGL.StyleSpecification = {
	version: 8,
	sources: {},
	layers: [
		{
			id: "background",
			type: "background",
			paint: { "background-color": "rgba(0, 0, 0, 0)" },
		},
	],
};

// On a globe the background only covers the sphere, so a neutral tint gives it
// a visible edge in both themes.
const blankGlobeStyle: MapLibreGL.StyleSpecification = {
	...blankMapStyle,
	projection: { type: "globe" },
	layers: [
		{
			id: "background",
			type: "background",
			paint: { "background-color": "rgba(128, 128, 128, 0.12)" },
		},
	],
};

// Prevent equivalent inline style objects from triggering a full map style reload.
function useStableValue<T>(value: T): T {
	const key = useMemo(() => JSON.stringify(value) ?? "", [value]);
	// eslint-disable-next-line react-hooks/exhaustive-deps
	return useMemo(() => value, [key]);
}

type Theme = "light" | "dark";

// Check the document for an explicit theme (works with next-themes, etc.).
// Covers both `attribute="class"` (the default) and `attribute="data-theme"`.
function getDocumentTheme(): Theme | null {
	if (typeof document === "undefined") return null;
	const root = document.documentElement;
	if (root.classList.contains("dark")) return "dark";
	if (root.classList.contains("light")) return "light";
	const dataTheme = root.dataset.theme;
	if (dataTheme === "dark" || dataTheme === "light") return dataTheme;
	return null;
}

// Get system preference
function getSystemTheme(): Theme {
	if (typeof window === "undefined") return "light";
	return window.matchMedia("(prefers-color-scheme: dark)").matches
		? "dark"
		: "light";
}

function useResolvedTheme(themeProp?: "light" | "dark"): Theme {
	const [detectedTheme, setDetectedTheme] = useState<Theme>(
		() => getDocumentTheme() ?? getSystemTheme(),
	);

	useEffect(() => {
		if (themeProp) return; // Skip detection if theme is provided via prop

		// Watch for document theme changes (e.g., next-themes toggling the class
		// or the data-theme attribute).
		const observer = new MutationObserver(() => {
			setDetectedTheme(getDocumentTheme() ?? getSystemTheme());
		});
		observer.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ["class", "data-theme"],
		});

		// Also watch for system preference changes
		const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
		const handleSystemChange = (e: MediaQueryListEvent) => {
			// Only use system preference if no document class is set
			if (!getDocumentTheme()) {
				setDetectedTheme(e.matches ? "dark" : "light");
			}
		};
		mediaQuery.addEventListener("change", handleSystemChange);

		return () => {
			observer.disconnect();
			mediaQuery.removeEventListener("change", handleSystemChange);
		};
	}, [themeProp]);

	return themeProp ?? detectedTheme;
}

type MapContextValue = {
	map: MapLibreGL.Map | null;
	mapLib: MapLibreModule | null;
	isLoaded: boolean;
	/**
	 * The style now loading failed (e.g. its fetch was refused). Recorded
	 * from the map's creation, so it isn't missed by a child that only
	 * subscribes once the map is in context. Reset by each style swap.
	 */
	styleFailed: boolean;
	isGlobe: boolean;
	resolvedTheme: Theme;
};

const MapContext = createContext<MapContextValue | null>(null);

function useMap() {
	const context = useContext(MapContext);
	if (!context) {
		throw new Error("useMap must be used within a Map component");
	}
	return context;
}

function useMapLib() {
	const { mapLib } = useMap();
	if (!mapLib) {
		throw new Error("useMapLib must be used within a Map component");
	}
	return mapLib;
}

/** Map viewport state */
type MapViewport = {
	/** Center coordinates [longitude, latitude] */
	center: [number, number];
	/** Zoom level */
	zoom: number;
	/** Bearing (rotation) in degrees */
	bearing: number;
	/** Pitch (tilt) in degrees */
	pitch: number;
};

type MapStyleOption = string | MapLibreGL.StyleSpecification;

type MapRef = MapLibreGL.Map;

type MapProps = {
	children?: ReactNode;
	/** Additional CSS classes for the map container */
	className?: string;
	/**
	 * Theme for the map. If not provided, automatically detects system preference.
	 * Pass your theme value here.
	 */
	theme?: Theme;
	/** Custom map styles for light and dark themes. Overrides the default Carto styles. */
	styles?: {
		light?: MapStyleOption;
		dark?: MapStyleOption;
	};
	/**
	 * Use a transparent, tile-less basemap instead of the default Carto street
	 * basemap — a blank canvas. Used alone it renders nothing; add your own
	 * layers on top (native layers, markers). Ideal for data
	 * visualizations (choropleths, arcs, dot maps). Globes get a tinted sphere.
	 * Ignored when an explicit `styles` prop is provided.
	 */
	blank?: boolean;
	/** Map projection type. Use `{ type: "globe" }` for 3D globe view. */
	projection?: MapLibreGL.ProjectionSpecification;
	/**
	 * Controlled viewport. When provided with onViewportChange,
	 * the map becomes controlled and viewport is driven by this prop.
	 */
	viewport?: Partial<MapViewport>;
	/**
	 * Callback fired continuously as the viewport changes (pan, zoom, rotate, pitch).
	 * Can be used standalone to observe changes, or with `viewport` prop
	 * to enable controlled mode where the map viewport is driven by your state.
	 */
	onViewportChange?: (viewport: MapViewport) => void;
	/** Show a loading indicator on the map */
	loading?: boolean;
} & Omit<MapLibreGL.MapOptions, "container" | "style">;

function DefaultLoader() {
	return (
		<div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
			<div className="flex gap-1">
				<span className="bg-muted-foreground/60 size-1.5 animate-pulse rounded-full" />
				<span className="bg-muted-foreground/60 size-1.5 animate-pulse rounded-full [animation-delay:150ms]" />
				<span className="bg-muted-foreground/60 size-1.5 animate-pulse rounded-full [animation-delay:300ms]" />
			</div>
		</div>
	);
}

function getViewport(map: MapLibreGL.Map): MapViewport {
	const center = map.getCenter();
	return {
		center: [center.lng, center.lat],
		zoom: map.getZoom(),
		bearing: map.getBearing(),
		pitch: map.getPitch(),
	};
}

const Map = forwardRef<MapRef, MapProps>(function Map(
	{
		children,
		className,
		theme: themeProp,
		styles,
		blank = false,
		projection,
		viewport,
		onViewportChange,
		loading = false,
		...props
	},
	ref,
) {
	const containerRef = useRef<HTMLDivElement>(null);
	const [mapLib, setMapLib] = useState<MapLibreModule | null>(null);
	const [mapInstance, setMapInstance] = useState<MapLibreGL.Map | null>(null);
	const [isLoaded, setIsLoaded] = useState(false);
	const [isStyleLoaded, setIsStyleLoaded] = useState(false);
	const [styleFailed, setStyleFailed] = useState(false);
	const styleLoadingRef = useRef(true);
	const [pendingStyle, setPendingStyle] = useState<MapStyleOption | null>(null);
	const currentStyleRef = useRef<MapStyleOption | null>(null);
	const styleSwapInFlightRef = useRef(false);
	const internalUpdateRef = useRef(false);
	const resolvedTheme = useResolvedTheme(themeProp);

	const isControlled = viewport !== undefined && onViewportChange !== undefined;

	const onViewportChangeRef = useRef(onViewportChange);
	onViewportChangeRef.current = onViewportChange;

	const stableStyles = useStableValue(styles);
	const isGlobe = projection?.type === "globe";

	const mapStyles = useMemo(() => {
		// Explicit styles win. Otherwise `blank` opts into the transparent
		// tile-less basemap; with neither, fall back to the Carto defaults.
		if (stableStyles) {
			return {
				dark: stableStyles.dark ?? defaultStyles.dark,
				light: stableStyles.light ?? defaultStyles.light,
			};
		}
		if (blank) {
			const style = isGlobe ? blankGlobeStyle : blankMapStyle;
			return { dark: style, light: style };
		}
		return defaultStyles;
	}, [stableStyles, blank, isGlobe]);

	const initOptionsRef = useRef({ props, viewport, resolvedTheme, mapStyles });
	initOptionsRef.current = { props, viewport, resolvedTheme, mapStyles };

	// Expose the map instance to the parent component
	useImperativeHandle(ref, () => mapInstance as MapLibreGL.Map, [mapInstance]);

	// Initialize the map once maplibre-gl has loaded
	useEffect(() => {
		let cancelled = false;
		let map: MapLibreGL.Map | undefined;

		loadMapLibre()
			.then((lib) => {
				if (cancelled || !containerRef.current) return;

				// Latest props, not the first render's
				const { props, viewport, resolvedTheme, mapStyles } =
					initOptionsRef.current;
				const initialStyle =
					resolvedTheme === "dark" ? mapStyles.dark : mapStyles.light;
				currentStyleRef.current = initialStyle;

				// Create the map (no painter means WebGL2 is unavailable)
				const instance = new lib.Map({
					container: containerRef.current,
					style: initialStyle,
					renderWorldCopies: false,
					attributionControl: {
						compact: true,
					},
					...props,
					...viewport,
				});
				if (!instance.painter) throw new lib.GPUInitializationError({}, null);
				map = instance;

				// Track load state
				instance.on("load", () => setIsLoaded(true));
				instance.on("style.load", () => {
					styleSwapInFlightRef.current = false;
					styleLoadingRef.current = false;
					setIsStyleLoaded(true);
				});
				// Listening from the start: the style's fetch can fail before
				// any child has the map to listen on.
				instance.on("error", () => {
					if (styleLoadingRef.current) setStyleFailed(true);
				});
				// Skip viewport changes triggered by internal updates
				instance.on("move", () => {
					if (internalUpdateRef.current) return;
					onViewportChangeRef.current?.(getViewport(instance));
				});

				// set values for context
				setMapLib(lib);
				setMapInstance(instance);
			})
			// Rethrow during render so an error boundary catches it
			.catch((error) => {
				if (cancelled) return;
				setMapInstance(() => {
					throw error;
				});
			});

		return () => {
			cancelled = true;
			if (!map) return;
			map.remove();
			setIsLoaded(false);
			setIsStyleLoaded(false);
			setMapInstance(null);
		};
	}, []);

	// Sync controlled viewport to map
	useEffect(() => {
		if (!mapInstance || !isControlled || !viewport) return;
		if (mapInstance.isMoving()) return;

		const current = getViewport(mapInstance);
		const next = {
			center: viewport.center ?? current.center,
			zoom: viewport.zoom ?? current.zoom,
			bearing: viewport.bearing ?? current.bearing,
			pitch: viewport.pitch ?? current.pitch,
		};

		if (
			next.center[0] === current.center[0] &&
			next.center[1] === current.center[1] &&
			next.zoom === current.zoom &&
			next.bearing === current.bearing &&
			next.pitch === current.pitch
		) {
			return;
		}

		internalUpdateRef.current = true;
		mapInstance.jumpTo(next);
		internalUpdateRef.current = false;
	}, [mapInstance, isControlled, viewport]);

	// Handle style change: close the gate (so layer children tear down and
	// re-add on the incoming style) - the swap itself is staged to the effect below.
	useEffect(() => {
		if (!mapInstance || !resolvedTheme) return;

		const newStyle =
			resolvedTheme === "dark" ? mapStyles.dark : mapStyles.light;

		if (currentStyleRef.current === newStyle) return;

		currentStyleRef.current = newStyle;
		setIsStyleLoaded(false);
		setPendingStyle(newStyle);
	}, [mapInstance, resolvedTheme, mapStyles]);

	useEffect(() => {
		if (!mapInstance || !pendingStyle) return;

		setPendingStyle(null);
		styleSwapInFlightRef.current = true;
		styleLoadingRef.current = true;
		setStyleFailed(false);
		// Full reload (no diff) so `style.load` fires deterministically. A
		// successful diff would never fire it, leaving isStyleLoaded stuck false.
		// A map-wide `transformStyle` makes MapLibre wait for the previous style
		// to load first, which a failed style never does: a style object (a
		// local fallback, nothing to transform) skips it and swaps at once.
		mapInstance.setStyle(
			pendingStyle,
			typeof pendingStyle === "string"
				? { diff: false }
				: { diff: false, transformStyle: undefined },
		);
	}, [mapInstance, pendingStyle]);

	// Sync projection when the prop changes after mount.
	useEffect(() => {
		if (!mapInstance || !isStyleLoaded || !projection) return;
		if (styleSwapInFlightRef.current) return;
		mapInstance.setProjection(projection);
	}, [mapInstance, isStyleLoaded, projection]);

	const contextValue = useMemo(
		() => ({
			map: mapInstance,
			mapLib,
			isLoaded: isLoaded && isStyleLoaded,
			styleFailed,
			isGlobe,
			resolvedTheme,
		}),
		[
			mapInstance,
			mapLib,
			isLoaded,
			isStyleLoaded,
			styleFailed,
			isGlobe,
			resolvedTheme,
		],
	);

	return (
		<MapContext.Provider value={contextValue}>
			<div
				ref={containerRef}
				className={cn("relative h-full w-full", className)}
			>
				{(!isLoaded || loading) && <DefaultLoader />}
				{/* SSR-safe: children render only when map is loaded on client */}
				{mapInstance && children}
			</div>
		</MapContext.Provider>
	);
});

type MarkerContextValue = {
	marker: MapLibreGL.Marker;
	map: MapLibreGL.Map | null;
};

const MarkerContext = createContext<MarkerContextValue | null>(null);

function useMarkerContext() {
	const context = useContext(MarkerContext);
	if (!context) {
		throw new Error("Marker components must be used within MapMarker");
	}
	return context;
}

type MapMarkerProps = {
	/** Longitude coordinate for marker position */
	longitude: number;
	/** Latitude coordinate for marker position */
	latitude: number;
	/** Marker subcomponents (MarkerContent, MarkerPopup, MarkerTooltip, MarkerLabel) */
	children: ReactNode;
	/** Callback when marker is clicked */
	onClick?: (e: MouseEvent) => void;
	/** Callback when mouse enters marker */
	onMouseEnter?: (e: MouseEvent) => void;
	/** Callback when mouse leaves marker */
	onMouseLeave?: (e: MouseEvent) => void;
	/** Callback when marker drag starts (requires draggable: true) */
	onDragStart?: (lngLat: { lng: number; lat: number }) => void;
	/** Callback during marker drag (requires draggable: true) */
	onDrag?: (lngLat: { lng: number; lat: number }) => void;
	/** Callback when marker drag ends (requires draggable: true) */
	onDragEnd?: (lngLat: { lng: number; lat: number }) => void;
} & Omit<MarkerOptions, "element">;

function MapMarker({
	longitude,
	latitude,
	children,
	onClick,
	onMouseEnter,
	onMouseLeave,
	onDragStart,
	onDrag,
	onDragEnd,
	draggable = false,
	...markerOptions
}: MapMarkerProps) {
	const { map } = useMap();
	const { Marker } = useMapLib();

	const callbacksRef = useRef({
		onClick,
		onMouseEnter,
		onMouseLeave,
		onDragStart,
		onDrag,
		onDragEnd,
	});
	callbacksRef.current = {
		onClick,
		onMouseEnter,
		onMouseLeave,
		onDragStart,
		onDrag,
		onDragEnd,
	};

	const marker = useMemo(() => {
		const markerInstance = new Marker({
			...markerOptions,
			element: document.createElement("div"),
			draggable,
		}).setLngLat([longitude, latitude]);

		const handleClick = (e: MouseEvent) => callbacksRef.current.onClick?.(e);
		const handleMouseEnter = (e: MouseEvent) =>
			callbacksRef.current.onMouseEnter?.(e);
		const handleMouseLeave = (e: MouseEvent) =>
			callbacksRef.current.onMouseLeave?.(e);

		markerInstance.getElement()?.addEventListener("click", handleClick);
		markerInstance
			.getElement()
			?.addEventListener("mouseenter", handleMouseEnter);
		markerInstance
			.getElement()
			?.addEventListener("mouseleave", handleMouseLeave);

		const handleDragStart = () => {
			const lngLat = markerInstance.getLngLat();
			callbacksRef.current.onDragStart?.({ lng: lngLat.lng, lat: lngLat.lat });
		};
		const handleDrag = () => {
			const lngLat = markerInstance.getLngLat();
			callbacksRef.current.onDrag?.({ lng: lngLat.lng, lat: lngLat.lat });
		};
		const handleDragEnd = () => {
			const lngLat = markerInstance.getLngLat();
			callbacksRef.current.onDragEnd?.({ lng: lngLat.lng, lat: lngLat.lat });
		};

		markerInstance.on("dragstart", handleDragStart);
		markerInstance.on("drag", handleDrag);
		markerInstance.on("dragend", handleDragEnd);

		return markerInstance;

		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	useEffect(() => {
		if (!map) return;

		marker.addTo(map);

		return () => {
			marker.remove();
		};

		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [map]);

	const { offset, rotation, rotationAlignment, pitchAlignment } = markerOptions;

	useEffect(() => {
		const current = marker.getLngLat();
		if (current.lng !== longitude || current.lat !== latitude) {
			marker.setLngLat([longitude, latitude]);
		}

		if (marker.isDraggable() !== draggable) {
			marker.setDraggable(draggable);
		}

		const currentOffset = marker.getOffset();
		const newOffset = offset ?? [0, 0];
		const [newOffsetX, newOffsetY] = Array.isArray(newOffset)
			? newOffset
			: [newOffset.x, newOffset.y];
		if (currentOffset.x !== newOffsetX || currentOffset.y !== newOffsetY) {
			marker.setOffset(newOffset);
		}

		if (marker.getRotation() !== (rotation ?? 0)) {
			marker.setRotation(rotation ?? 0);
		}
		if (marker.getRotationAlignment() !== (rotationAlignment ?? "auto")) {
			marker.setRotationAlignment(rotationAlignment ?? "auto");
		}
		if (marker.getPitchAlignment() !== (pitchAlignment ?? "auto")) {
			marker.setPitchAlignment(pitchAlignment ?? "auto");
		}
	}, [
		marker,
		longitude,
		latitude,
		draggable,
		offset,
		rotation,
		rotationAlignment,
		pitchAlignment,
	]);

	return (
		<MarkerContext.Provider value={{ marker, map }}>
			{children}
		</MarkerContext.Provider>
	);
}

type MarkerContentProps = {
	/** Custom marker content. Defaults to a blue dot if not provided */
	children?: ReactNode;
	/** Additional CSS classes for the marker container */
	className?: string;
};

function MarkerContent({ children, className }: MarkerContentProps) {
	const { marker } = useMarkerContext();

	return createPortal(
		<div className={cn("relative cursor-pointer", className)}>
			{children || <DefaultMarkerIcon />}
		</div>,
		marker.getElement(),
	);
}

function DefaultMarkerIcon() {
	return (
		<div className="relative h-4 w-4 rounded-full border-2 border-white bg-blue-500 shadow-lg" />
	);
}

/** An icon-only control, named again in a tooltip on hover or focus. */
function NamedInTooltip({
	label,
	side,
	children,
}: {
	label: string;
	side?: "top" | "left";
	children: React.ReactElement;
}) {
	return (
		<Tooltip>
			<TooltipTrigger render={children} />
			<TooltipContent side={side}>{label}</TooltipContent>
		</Tooltip>
	);
}

type MarkerLabelProps = {
	/** Label text content */
	children: ReactNode;
	/** Additional CSS classes for the label */
	className?: string;
	/** Position of the label relative to the marker (default: "top") */
	position?: "top" | "bottom";
};

function MarkerLabel({
	children,
	className,
	position = "top",
}: MarkerLabelProps) {
	const positionClasses = {
		top: "bottom-full mb-1",
		bottom: "top-full mt-1",
	};

	return (
		<div
			className={cn(
				"absolute left-1/2 -translate-x-1/2 whitespace-nowrap",
				"text-foreground text-[10px] font-medium",
				positionClasses[position],
				className,
			)}
		>
			{children}
		</div>
	);
}

type MapControlsProps = {
	/** Position of the controls on the map (default: "bottom-right") */
	position?: "top-left" | "top-right" | "bottom-left" | "bottom-right";
	/** Show zoom in/out buttons (default: true) */
	showZoom?: boolean;
	/** Show compass button to reset bearing (default: false) */
	showCompass?: boolean;
	/** Show locate button to find user's location (default: false) */
	showLocate?: boolean;
	/** Show fullscreen toggle button (default: false) */
	showFullscreen?: boolean;
	/** Additional CSS classes for the controls container */
	className?: string;
	/** Callback with user coordinates when located */
	onLocate?: (coords: { longitude: number; latitude: number }) => void;
	/** More controls, at the bottom of the stack (e.g. a theme toggle). */
	children?: ReactNode;
};

const positionClasses = {
	"top-left": "top-2 left-2",
	"top-right": "top-2 right-2",
	"bottom-left": "bottom-2 left-2",
	"bottom-right": "bottom-10 right-2",
};

function ControlGroup({
	name,
	children,
}: {
	/** Marks the group (`data-control`), so a screen size can style it. */
	name?: string;
	children: React.ReactNode;
}) {
	return (
		<div
			data-control={name}
			className="bg-background shadow-(--shadow-float) [&>button:not(:last-child)]:border-border flex flex-col overflow-hidden rounded-full [&>button:not(:last-child)]:border-b"
		>
			{children}
		</div>
	);
}

function ControlButton({
	onClick,
	label,
	children,
	disabled = false,
}: {
	onClick: () => void;
	label: string;
	children: React.ReactNode;
	disabled?: boolean;
}) {
	// The controls stand at the map's right edge: their names open leftward.
	return (
		<NamedInTooltip label={label} side="left">
			<button
				onClick={onClick}
				aria-label={label}
				type="button"
				className={cn(
					"flex size-8 items-center justify-center transition-colors",
					"first:rounded-t-full last:rounded-b-full",
					"hover:bg-accent dark:hover:bg-accent/40",
					"focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
					"disabled:pointer-events-none disabled:opacity-50",
				)}
				disabled={disabled}
			>
				{children}
			</button>
		</NamedInTooltip>
	);
}

function MapControls({
	position = "bottom-right",
	showZoom = true,
	showCompass = false,
	showLocate = false,
	showFullscreen = false,
	className,
	onLocate,
	children,
}: MapControlsProps) {
	const { map } = useMap();
	const [waitingForLocation, setWaitingForLocation] = useState(false);

	const handleZoomIn = useCallback(() => {
		map?.zoomTo(map.getZoom() + 1, { duration: 300 });
	}, [map]);

	const handleZoomOut = useCallback(() => {
		map?.zoomTo(map.getZoom() - 1, { duration: 300 });
	}, [map]);

	const handleResetBearing = useCallback(() => {
		map?.resetNorthPitch({ duration: 300 });
	}, [map]);

	const handleLocate = useCallback(() => {
		if (!("geolocation" in navigator)) return;
		setWaitingForLocation(true);
		navigator.geolocation.getCurrentPosition(
			(pos) => {
				const coords = {
					longitude: pos.coords.longitude,
					latitude: pos.coords.latitude,
				};
				map?.flyTo({
					center: [coords.longitude, coords.latitude],
					zoom: 14,
					duration: 1500,
				});
				onLocate?.(coords);
				setWaitingForLocation(false);
			},
			(error) => {
				console.error("Error getting location:", error);
				setWaitingForLocation(false);
			},
			// Without a timeout the spec default is Infinity: a dismissed permission
			// prompt would leave the button disabled forever.
			{ timeout: 10000 },
		);
	}, [map, onLocate]);

	const handleFullscreen = useCallback(() => {
		const container = map?.getContainer();
		if (!container) return;
		if (document.fullscreenElement) {
			document.exitFullscreen();
		} else {
			container.requestFullscreen();
		}
	}, [map]);

	return (
		<div
			className={cn(
				"absolute z-10 flex flex-col gap-1.5",
				positionClasses[position],
				className,
			)}
		>
			{showZoom && (
				<ControlGroup name="zoom">
					<ControlButton onClick={handleZoomIn} label="Zoom in">
						<Icon icon={PlusSignIcon} />
					</ControlButton>
					<ControlButton onClick={handleZoomOut} label="Zoom out">
						<Icon icon={MinusSignIcon} />
					</ControlButton>
				</ControlGroup>
			)}
			{showCompass && (
				<ControlGroup>
					<CompassButton onClick={handleResetBearing} />
				</ControlGroup>
			)}
			{showLocate && (
				<ControlGroup>
					<ControlButton
						onClick={handleLocate}
						label="Find my location"
						disabled={waitingForLocation}
					>
						{waitingForLocation ? (
							<Icon icon={Loading03Icon} className="animate-spin" />
						) : (
							<Icon icon={Gps01Icon} />
						)}
					</ControlButton>
				</ControlGroup>
			)}
			{showFullscreen && (
				<ControlGroup>
					<ControlButton onClick={handleFullscreen} label="Toggle fullscreen">
						<Icon icon={FullScreenIcon} />
					</ControlButton>
				</ControlGroup>
			)}
			{children}
		</div>
	);
}

function CompassButton({ onClick }: { onClick: () => void }) {
	const { map } = useMap();
	const compassRef = useRef<SVGSVGElement>(null);

	useEffect(() => {
		if (!map || !compassRef.current) return;

		const compass = compassRef.current;

		const updateRotation = () => {
			const bearing = map.getBearing();
			const pitch = map.getPitch();
			compass.style.transform = `rotateX(${pitch}deg) rotateZ(${-bearing}deg)`;
		};

		map.on("rotate", updateRotation);
		map.on("pitch", updateRotation);
		updateRotation();

		return () => {
			map.off("rotate", updateRotation);
			map.off("pitch", updateRotation);
		};
	}, [map]);

	return (
		<ControlButton onClick={onClick} label="Reset bearing to north">
			<svg
				ref={compassRef}
				viewBox="0 0 24 24"
				className="size-5"
				style={{ transformStyle: "preserve-3d" }}
			>
				<path d="M12 2L16 12H12V2Z" className="fill-red-500" />
				<path d="M12 2L8 12H12V2Z" className="fill-red-300" />
				<path d="M12 22L16 12H12V22Z" className="fill-muted-foreground/60" />
				<path d="M12 22L8 12H12V22Z" className="fill-muted-foreground/30" />
			</svg>
		</ControlButton>
	);
}

type MapPopupProps = {
	/** Longitude coordinate for popup position */
	longitude: number;
	/** Latitude coordinate for popup position */
	latitude: number;
	/** Callback when popup is closed */
	onClose?: () => void;
	/** Popup content */
	children: ReactNode;
	/** Additional CSS classes for the popup container */
	className?: string;
} & Omit<PopupOptions, "className" | "closeButton">;

function MapPopup({
	longitude,
	latitude,
	onClose,
	children,
	className,
	...popupOptions
}: MapPopupProps) {
	const { map } = useMap();
	const { Popup } = useMapLib();
	const onCloseRef = useRef(onClose);
	onCloseRef.current = onClose;
	const container = useMemo(() => document.createElement("div"), []);
	const { offset, maxWidth } = popupOptions;

	const popup = useMemo(() => {
		const popupInstance = new Popup({
			offset: 16,
			...popupOptions,
			closeButton: false,
		})
			.setMaxWidth("none")
			.setLngLat([longitude, latitude]);

		return popupInstance;
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	useEffect(() => {
		if (!map) return;

		const onCloseProp = () => onCloseRef.current?.();

		popup.on("close", onCloseProp);

		popup.setDOMContent(container);
		popup.addTo(map);

		return () => {
			popup.off("close", onCloseProp);
			if (popup.isOpen()) {
				popup.remove();
			}
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [map]);

	// Sync popup position and options when they change.
	useEffect(() => {
		const current = popup.getLngLat();
		if (!current || current.lng !== longitude || current.lat !== latitude) {
			popup.setLngLat([longitude, latitude]);
		}
		popup.setOffset(offset ?? 16);
		if (maxWidth) {
			popup.setMaxWidth(maxWidth);
		}
	}, [popup, longitude, latitude, offset, maxWidth]);

	return createPortal(
		<div
			className={cn(
				"bg-popover text-popover-foreground relative max-w-62 rounded-md border p-3 shadow-md",
				"animate-in fade-in-0 zoom-in-95 duration-200 ease-out",
				className,
			)}
		>
			{children}
		</div>,
		container,
	);
}

export {
	Map,
	useMap,
	MapMarker,
	MarkerContent,
	MarkerLabel,
	MapPopup,
	MapControls,
};

export type {
	MapRef,
	MapViewport,
	MapStyleOption,
	MapProps,
	MapMarkerProps,
	MarkerContentProps,
	MarkerLabelProps,
	MapControlsProps,
	MapPopupProps,
};
