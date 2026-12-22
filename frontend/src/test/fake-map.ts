import { type Mock, vi } from "vitest";

type Listener = (event: Record<string, unknown>) => void;
type FakeSource = {
	spec: Record<string, unknown>;
	data: unknown;
	setData: Mock<(data: unknown) => void>;
	play: Mock<() => void>;
	pause: Mock<() => void>;
};
type Layer = {
	id: string;
	type: string;
	source?: string;
	[key: string]: unknown;
};

/**
 * Just enough of a MapLibre map to drive the Plan map's native layers in
 * jsdom: it records sources, the layer order, feature state, paint changes
 * and camera moves, and lets a test fire layer events.
 */
export class FakeMap {
	layers: Layer[] = [
		{ id: "water", type: "fill" },
		{ id: "roads", type: "line" },
		{ id: "place-labels", type: "symbol" },
	];
	sources = new Map<string, FakeSource>();
	featureState = new Map<string, Record<string, unknown>>();
	paint = new Map<string, Record<string, unknown>>();
	listeners: { type: string; layer?: string; listener: Listener }[] = [];
	canvas = { style: { cursor: "" } };
	/** What floats over the map, as MapLayout's page would hold it (see `floatOver`). */
	page: { querySelector: (selector: string) => unknown } | null = null;
	container = {
		clientHeight: 800,
		clientWidth: 1000,
		querySelector: () => null,
		dataset: {} as Record<string, string | undefined>,
		getBoundingClientRect: () => ({
			left: 0,
			top: 0,
			right: this.container.clientWidth,
			bottom: this.container.clientHeight,
		}),
		closest: () => this.page,
	};

	/**
	 * Floats the panel column (its right edge, in px) or the planner's top bar
	 * (its bottom edge), and the forecast bar (its top edge) over the map, as
	 * MapLayout does from tablets up.
	 */
	floatOver({
		panelRight,
		topBarBottom,
		barTop,
	}: {
		panelRight?: number;
		topBarBottom?: number;
		barTop?: number;
	}) {
		const rect = (box: Partial<DOMRect>, dataset = {}) => ({
			dataset,
			getBoundingClientRect: () => box,
		});
		const panel =
			topBarBottom !== undefined
				? rect(
						// Along the top, clear of the control stack at the right.
						{ left: 12, right: 944, bottom: topBarBottom },
						{ floatingPanel: "bar" },
					)
				: panelRight !== undefined
					? rect({ right: panelRight })
					: null;
		this.page = {
			querySelector: (selector: string) =>
				selector === "[data-floating-panel]"
					? panel
					: selector === "[data-forecast-bar]" && barTop !== undefined
						? rect({ top: barTop })
						: null,
		};
	}

	/**
	 * Stands a phone's sheet on the map's bottom edge, as MapLayout does: its
	 * height, Base UI's snap point offset (how far it is translated down),
	 * where its top is now (the settled top unless mid-glide), and the
	 * forecast bar riding `barAbove` px above it, unless set aside.
	 */
	sheetOver({
		height,
		offset,
		top,
		barAbove,
		barSetAside = false,
	}: {
		height: number;
		offset: number;
		top?: number;
		barAbove?: number;
		barSetAside?: boolean;
	}) {
		const sheetTop = top ?? this.container.clientHeight - height + offset;
		const bar =
			barAbove === undefined
				? null
				: {
						getBoundingClientRect: () => ({ top: sheetTop - barAbove }),
						closest: (selector: string) =>
							selector === "[inert]" && barSetAside ? {} : null,
					};
		const sheet = {
			dataset: { sheet: "half" },
			offsetHeight: height,
			style: {
				getPropertyValue: (name: string) =>
					name === "--drawer-snap-point-offset" ? `${offset}px` : "",
			},
			getBoundingClientRect: () => ({ top: sheetTop }),
			contains: (node: unknown) => node !== null && node === bar,
		};
		this.page = {
			querySelector: (selector: string) =>
				selector === "[data-floating-panel]"
					? sheet
					: selector === "[data-forecast-bar]"
						? bar
						: null,
		};
	}
	zoom = 5;
	easeTo = vi.fn();
	/**
	 * Like MapLibre, refuses a fit whose padding leaves no map to fit in
	 * (MapLibre warns and keeps the camera; here it throws so a test notices).
	 */
	fitBounds = vi.fn(
		(
			_bounds: [[number, number], [number, number]],
			options: {
				padding: { top: number; right: number; bottom: number; left: number };
				[option: string]: unknown;
			},
		) => {
			const pad = options.padding;
			if (
				pad &&
				(pad.top + pad.bottom >= this.container.clientHeight ||
					pad.left + pad.right >= this.container.clientWidth)
			)
				throw new Error(
					"Map cannot fit within canvas with the given bounds, padding, and/or offset.",
				);
		},
	);
	rendered: unknown[] = [];

	getStyle = () => ({ layers: this.layers });
	getLayersOrder = () => this.layers.map((l) => l.id);
	getLayer = (id: string) => this.layers.find((l) => l.id === id);
	addLayer = (layer: Layer, before?: string) => {
		const at = before ? this.layers.findIndex((l) => l.id === before) : -1;
		if (at === -1) this.layers.push(layer);
		else this.layers.splice(at, 0, layer);
	};
	removeLayer = (id: string) => {
		this.layers = this.layers.filter((l) => l.id !== id);
	};
	addSource = (id: string, spec: Record<string, unknown>) => {
		const source: FakeSource = {
			spec,
			data: spec.data,
			setData: vi.fn((data: unknown) => {
				source.data = data;
			}),
			play: vi.fn(),
			pause: vi.fn(),
		};
		this.sources.set(id, source);
	};
	getSource = (id: string) => this.sources.get(id);
	removeSource = (id: string) => this.sources.delete(id);
	setFeatureState = (
		{ source, id }: { source: string; id: number | string },
		state: Record<string, unknown>,
	) => {
		const key = `${source}:${id}`;
		this.featureState.set(key, { ...this.featureState.get(key), ...state });
	};
	setPaintProperty = (layer: string, name: string, value: unknown) => {
		this.paint.set(layer, { ...this.paint.get(layer), [name]: value });
	};
	on = (type: string, layerOrListener: string | Listener, maybe?: Listener) => {
		if (typeof layerOrListener === "string")
			this.listeners.push({
				type,
				layer: layerOrListener,
				listener: maybe as Listener,
			});
		else this.listeners.push({ type, listener: layerOrListener });
		return this;
	};
	once = this.on;
	off = (
		type: string,
		layerOrListener: string | Listener,
		maybe?: Listener,
	) => {
		const listener =
			typeof layerOrListener === "string" ? maybe : layerOrListener;
		this.listeners = this.listeners.filter(
			(l) => !(l.type === type && l.listener === listener),
		);
		return this;
	};
	queryRenderedFeatures = () => this.rendered;
	/** Where a point is on screen; a test sets it. */
	projected = { x: 500, y: 400 };
	project = () => this.projected;
	getCanvas = () => this.canvas;
	getContainer = () => this.container;
	getZoom = () => this.zoom;
	resize = vi.fn();
	stop = vi.fn();
	center = { lng: -100, lat: 40 };
	getCenter = () => this.center;
	bearing = 0;
	getBearing = () => this.bearing;
	getPitch = () => 0;
	triggerRepaint = vi.fn();
	setMissingStyleImageResolver = vi.fn();
	images = new Set<string>();
	hasImage = (id: string) => {
		if (this.removed)
			throw new TypeError(
				"Cannot read properties of undefined (reading 'getImage')",
			);
		return this.images.has(id);
	};
	addImage = vi.fn((id: string) => {
		this.images.add(id);
	});
	removeImage = vi.fn((id: string) => {
		this.images.delete(id);
	});

	private removed = false;
	/**
	 * As MapLibre's: the style goes with the map, after which looking up a layer
	 * or a source finds nothing, but looking up an image throws.
	 */
	remove = () => {
		this.removed = true;
		this.layers = [];
		this.sources.clear();
	};

	/** Fires a map event, as for a pointer over `layer` (or the map). */
	fire(
		type: string,
		layer: string | undefined,
		event: Record<string, unknown> = {},
	) {
		for (const l of this.listeners)
			if (l.type === type && l.layer === layer)
				l.listener({ point: [0, 0], ...event });
	}

	layerIds() {
		return this.layers.map((l) => l.id);
	}
}

/** A stand-in for `maplibregl.Marker`, recording where it was put. */
export class FakeMarker {
	static last: FakeMarker | null = null;
	element: HTMLElement;
	lngLat: [number, number] = [0, 0];
	added = false;
	constructor({ element }: { element: HTMLElement }) {
		this.element = element;
		FakeMarker.last = this;
	}
	setLngLat(lngLat: [number, number]) {
		this.lngLat = lngLat;
		return this;
	}
	addTo() {
		this.added = true;
		return this;
	}
	remove() {
		this.added = false;
		return this;
	}
}
