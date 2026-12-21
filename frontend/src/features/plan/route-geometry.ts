import type { Feature, FeatureCollection, LineString } from "geojson";
import type { Checkpoint, Route } from "@/api/types";
import type { RiskStatus } from "@/lib/risk";

export type LngLat = [number, number];

/**
 * A road mile and where it lies on the map (a Checkpoint, usually), with its
 * fractional vertex index along the drawn line when the API sent one.
 */
export type MileAnchor = {
	mile: number;
	at: LngLat;
	lineIndex?: number | null;
};

export type MileLocator = {
	/** Distance along the drawn line (in its own planar units) at a road mile. */
	alongAt: (mile: number) => number;
	/** The point on the drawn line at a road mile. */
	pointAt: (mile: number) => LngLat;
	pointAtAlong: (along: number) => LngLat;
	/** Distance along the line at each vertex. */
	cumulative: readonly number[];
};

export type RiskStretch = { risk: RiskStatus; fromMi: number; toMi: number };

/**
 * Consecutive Checkpoint Coverages, merged where the Risk Level repeats. Each
 * Coverage runs from halfway back to the previous Checkpoint to halfway
 * forward to the next, so the stretches tile the Route exactly.
 */
export function riskStretches(
	checkpoints: readonly Pick<Checkpoint, "mile" | "risk_level">[],
	distanceMi: number,
): RiskStretch[] {
	const stretches: RiskStretch[] = [];
	checkpoints.forEach((checkpoint, i) => {
		const previous = checkpoints[i - 1];
		const next = checkpoints[i + 1];
		const fromMi = previous ? (previous.mile + checkpoint.mile) / 2 : 0;
		const toMi = next ? (checkpoint.mile + next.mile) / 2 : distanceMi;
		const last = stretches.at(-1);
		if (last && last.risk === checkpoint.risk_level) {
			stretches[stretches.length - 1] = { ...last, toMi };
		} else {
			stretches.push({ risk: checkpoint.risk_level, fromMi, toMi });
		}
	});
	return stretches;
}

/**
 * Maps road miles onto a simplified Route line. Road miles and the drawn line
 * don't stay proportional, so each anchor (Checkpoint) is pinned to where it
 * sits on the line and miles in between are interpolated: colour changes then
 * line up with the Checkpoint markers. Anchors are pinned by the line index
 * the API worked out along the full Route when all of them have one (exact,
 * even where a Route doubles back over itself); otherwise by searching the
 * line for the nearest point.
 */
export function mileLocator(
	line: readonly LngLat[],
	anchors: readonly MileAnchor[],
): MileLocator {
	const cumulative = measure(line);
	const total = cumulative.at(-1) ?? 0;
	const pinned = anchors.every((a) => a.lineIndex != null)
		? anchors.map((a) => ({
				mile: a.mile,
				along: alongAtIndex(cumulative, a.lineIndex ?? 0),
			}))
		: pinAnchors(line, cumulative, anchors);

	const pointAtAlong = (along: number): LngLat => {
		if (line.length < 2) return line[0] ?? [0, 0];
		const target = Math.min(total, Math.max(0, along));
		const i = segmentIndex(cumulative, target);
		const length = cumulative[i + 1] - cumulative[i];
		const t = length === 0 ? 0 : (target - cumulative[i]) / length;
		const [x1, y1] = line[i];
		const [x2, y2] = line[i + 1];
		return [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t];
	};

	const alongAt = (mile: number): number => {
		if (pinned.length === 0) return 0;
		if (mile <= pinned[0].mile) return pinned[0].along;
		for (let i = 1; i < pinned.length; i += 1) {
			const b = pinned[i];
			if (mile <= b.mile) {
				const a = pinned[i - 1];
				const span = b.mile - a.mile;
				return span === 0
					? b.along
					: a.along + ((mile - a.mile) / span) * (b.along - a.along);
			}
		}
		return pinned[pinned.length - 1].along;
	};

	return {
		alongAt,
		pointAt: (mile) => pointAtAlong(alongAt(mile)),
		pointAtAlong,
		cumulative,
	};
}

/** The part of the line between two road miles, ends interpolated. */
export function sliceLine(
	line: readonly LngLat[],
	locate: MileLocator,
	fromMi: number,
	toMi: number,
): LngLat[] {
	const a = locate.alongAt(fromMi);
	const b = locate.alongAt(toMi);
	const inside = line.filter(
		(_, i) => locate.cumulative[i] > a && locate.cumulative[i] < b,
	);
	return [locate.pointAtAlong(a), ...inside, locate.pointAtAlong(b)];
}

/**
 * The locator of a Route's line, pinned at its Checkpoints and at the Rest
 * Stops that carry a line index.
 */
export function checkpointLocator(
	route: Pick<Route, "geometry" | "checkpoints" | "rest_stops">,
): MileLocator {
	const anchors: MileAnchor[] = [
		...route.checkpoints,
		...route.rest_stops.filter((s) => s.line_index != null),
	]
		.map((p) => ({
			mile: p.mile,
			at: [p.lng, p.lat] as LngLat,
			lineIndex: p.line_index,
		}))
		.sort((a, b) => a.mile - b.mile);
	return mileLocator(route.geometry, anchors);
}

/** Distance along the line at a fractional vertex index, clamped to its ends. */
function alongAtIndex(cumulative: readonly number[], index: number): number {
	const last = cumulative.length - 1;
	if (last < 1 || index <= 0) return 0;
	if (index >= last) return cumulative[last];
	const i = Math.floor(index);
	return cumulative[i] + (index - i) * (cumulative[i + 1] - cumulative[i]);
}

export type StretchProperties = RiskStretch;

/** The Route as one line per Risk Level stretch, for colouring on the map. */
export function riskStretchFeatures(
	route: Route,
	locate: MileLocator = checkpointLocator(route),
): FeatureCollection<LineString, StretchProperties> {
	const features = riskStretches(route.checkpoints, route.distance_mi).map(
		(stretch): Feature<LineString, StretchProperties> => ({
			type: "Feature",
			properties: stretch,
			geometry: {
				type: "LineString",
				coordinates: sliceLine(
					route.geometry,
					locate,
					stretch.fromMi,
					stretch.toMi,
				),
			},
		}),
	);
	return { type: "FeatureCollection", features };
}

/** Planar distance with longitude shrunk by cos(latitude): enough to measure along a line. */
function measure(line: readonly LngLat[]): number[] {
	const cumulative = [0];
	for (let i = 1; i < line.length; i += 1) {
		cumulative.push(cumulative[i - 1] + planar(line[i - 1], line[i]));
	}
	return cumulative;
}

function planar([x1, y1]: LngLat, [x2, y2]: LngLat): number {
	const k = Math.cos((((y1 + y2) / 2) * Math.PI) / 180);
	return Math.hypot((x2 - x1) * k, y2 - y1);
}

function segmentIndex(cumulative: readonly number[], along: number): number {
	let low = 0;
	let high = cumulative.length - 1;
	while (low < high) {
		const mid = Math.floor((low + high) / 2);
		if (cumulative[mid] < along) low = mid + 1;
		else high = mid;
	}
	return Math.min(Math.max(low - 1, 0), cumulative.length - 2);
}

type Pinned = { mile: number; along: number };

/**
 * How far (in degrees of latitude) a Checkpoint may sit from the drawn line:
 * the API simplifies Route lines to within 75 m, so about 110 m is generous.
 */
const ON_LINE = 0.001;

/**
 * Where each anchor projects onto the line, searching forward from the
 * previous one (a Route can pass near itself; Checkpoints never go back).
 * The search first looks about twice the expected gap ahead; if nothing there
 * is on the line, it widens to the rest of the line.
 */
function pinAnchors(
	line: readonly LngLat[],
	cumulative: readonly number[],
	anchors: readonly MileAnchor[],
): Pinned[] {
	if (line.length < 2) return anchors.map((a) => ({ mile: a.mile, along: 0 }));
	const total = cumulative[cumulative.length - 1];
	const lastMile = anchors.at(-1)?.mile || 1;
	const pinned: Pinned[] = [];
	let fromSegment = 0;
	let previous: Pinned = { mile: 0, along: 0 };
	for (const anchor of anchors) {
		const expected =
			previous.along + ((anchor.mile - previous.mile) / lastMile) * total;
		const horizon = expected + Math.max(expected - previous.along, 0) + 1e-9;
		let best = nearestOnLine(line, cumulative, anchor.at, fromSegment, horizon);
		if (best.d2 > ON_LINE * ON_LINE) {
			const wider = nearestOnLine(
				line,
				cumulative,
				anchor.at,
				fromSegment,
				Number.POSITIVE_INFINITY,
			);
			if (wider.d2 < best.d2) best = wider;
		}
		previous = {
			mile: anchor.mile,
			along: Math.max(best.along, previous.along),
		};
		fromSegment = best.i;
		pinned.push(previous);
	}
	return pinned;
}

/** The nearest point to `p` on segments from `fromSegment` that start before `horizon`. */
function nearestOnLine(
	line: readonly LngLat[],
	cumulative: readonly number[],
	p: LngLat,
	fromSegment: number,
	horizon: number,
): { along: number; d2: number; i: number } {
	let best = {
		along: cumulative[fromSegment],
		d2: Number.POSITIVE_INFINITY,
		i: fromSegment,
	};
	for (let i = fromSegment; i < line.length - 1; i += 1) {
		if (cumulative[i] > horizon && best.d2 < Number.POSITIVE_INFINITY) break;
		const hit = project(line[i], line[i + 1], p);
		if (hit.d2 < best.d2) {
			const length = cumulative[i + 1] - cumulative[i];
			best = { along: cumulative[i] + hit.t * length, d2: hit.d2, i };
		}
	}
	return best;
}

function project(a: LngLat, b: LngLat, p: LngLat): { t: number; d2: number } {
	const k = Math.cos((p[1] * Math.PI) / 180);
	const ax = a[0] * k;
	const bx = b[0] * k;
	const px = p[0] * k;
	const dx = bx - ax;
	const dy = b[1] - a[1];
	const lengthSquared = dx * dx + dy * dy;
	const t =
		lengthSquared === 0
			? 0
			: Math.min(
					1,
					Math.max(0, ((px - ax) * dx + (p[1] - a[1]) * dy) / lengthSquared),
				);
	const ex = ax + dx * t - px;
	const ey = a[1] + dy * t - p[1];
	return { t, d2: ex * ex + ey * ey };
}

/**
 * Where to pin each Route's name: the point, between a fifth and four fifths
 * of the way along, farthest from every other Route, so labels sit where the
 * Routes are told apart rather than where they overlap.
 */
export function labelAnchors(
	routes: readonly { id: string; geometry: readonly LngLat[] }[],
): Map<string, LngLat> {
	const anchors = new Map<string, LngLat>();
	for (const route of routes) {
		const cumulative = measure(route.geometry);
		const total = cumulative.at(-1) ?? 0;
		const others = routes.filter((r) => r.id !== route.id);
		let best: { at: LngLat; score: number; offCentre: number } | null = null;
		for (let step = 0; step <= 12; step += 1) {
			const f = 0.2 + step * 0.05;
			const at = pointAlong(route.geometry, cumulative, f * total);
			const score =
				others.length === 0
					? 0
					: Math.min(...others.map((o) => distanceToLine(at, o.geometry)));
			const offCentre = Math.abs(f - 0.5);
			if (
				!best ||
				score > best.score + 1e-9 ||
				(Math.abs(score - best.score) <= 1e-9 && offCentre < best.offCentre)
			) {
				best = { at, score, offCentre };
			}
		}
		if (best) anchors.set(route.id, best.at);
	}
	return anchors;
}

function pointAlong(
	line: readonly LngLat[],
	cumulative: readonly number[],
	along: number,
): LngLat {
	if (line.length < 2) return line[0] ?? [0, 0];
	const i = segmentIndex(cumulative, along);
	const length = cumulative[i + 1] - cumulative[i];
	const t = length === 0 ? 0 : (along - cumulative[i]) / length;
	const [x1, y1] = line[i];
	const [x2, y2] = line[i + 1];
	return [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t];
}

function distanceToLine(p: LngLat, line: readonly LngLat[]): number {
	let best = Number.POSITIVE_INFINITY;
	for (let i = 0; i < line.length - 1; i += 1) {
		best = Math.min(best, project(line[i], line[i + 1], p).d2);
	}
	return Math.sqrt(best);
}
