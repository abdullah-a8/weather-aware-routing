import {
	createContext,
	createElement,
	type ReactNode,
	useContext,
	useState,
	useSyncExternalStore,
} from "react";
import type { HeatmapLayer } from "@/features/heatmap/scales";

/**
 * Fast-changing Plan view state shared by the panel and the map: the Forecast
 * Hour (fractional while playing), the heatmap layer, and which Checkpoint or
 * Rest Stop is hovered or pinned (one pinned at a time). Kept outside React state so the map can follow it
 * imperatively and each list row re-renders only when its own answer changes.
 */
export type PlanViewState = {
	hour: number;
	playing: boolean;
	layer: HeatmapLayer | "off";
	/** Index of the Checkpoint under the pointer or focus, on the selected Route. */
	hovered: number | null;
	/** Where the hover came from: the map shows a popup only for its own. */
	hoverFrom: "map" | "list" | null;
	/** Index of the Checkpoint whose popup is open. */
	pinned: number | null;
	/** Index of the selected Route's Rest Stop under the pointer or focus. */
	stopHovered: number | null;
	/** Index of the selected Route's Rest Stop whose popup is open. */
	stopPinned: number | null;
};

export type PlanViewStore = {
	get: () => PlanViewState;
	set: (patch: Partial<PlanViewState>) => void;
	subscribe: (listener: () => void) => () => void;
};

export const INITIAL_PLAN_VIEW: PlanViewState = {
	hour: 0,
	playing: false,
	layer: "risk",
	hovered: null,
	hoverFrom: null,
	pinned: null,
	stopHovered: null,
	stopPinned: null,
};

export function createPlanViewStore(
	initial: Partial<PlanViewState> = {},
): PlanViewStore {
	let state: PlanViewState = { ...INITIAL_PLAN_VIEW, ...initial };
	const listeners = new Set<() => void>();
	return {
		get: () => state,
		set: (patch) => {
			const next = { ...state, ...patch };
			const changed = (Object.keys(patch) as (keyof PlanViewState)[]).some(
				(k) => next[k] !== state[k],
			);
			if (!changed) return;
			state = next;
			for (const listener of listeners) listener();
		},
		subscribe: (listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
	};
}

/** Pins a Checkpoint, or closes its card if it is the one already pinned. */
export function togglePin(store: PlanViewStore, index: number): void {
	if (store.get().pinned === index) closeCard(store);
	else store.set({ pinned: index, stopPinned: null });
}

/** Pins a Rest Stop, or closes its card if it is the one already pinned. */
export function togglePinStop(store: PlanViewStore, index: number): void {
	if (store.get().stopPinned === index) closeCard(store);
	else store.set({ stopPinned: index, pinned: null });
}

/**
 * Closes the map's card on the driver's say (Escape, Close, a second click):
 * unpins it and drops the hover preview on the map too, or the card would
 * stay on as a preview under a pointer that hasn't moved. A fresh hover
 * opens it again. A hover from the timeline keeps its row lit.
 */
export function closeCard(store: PlanViewStore): void {
	const fromMap = store.get().hoverFrom === "map";
	store.set({
		...UNPINNED,
		stopHovered: null,
		...(fromMap ? { hovered: null, hoverFrom: null } : {}),
	});
}

/** Whether a Checkpoint's or a Rest Stop's popup is pinned open. */
export function hasPinned(state: PlanViewState): boolean {
	return state.pinned !== null || state.stopPinned !== null;
}

export const UNPINNED = { pinned: null, stopPinned: null } as const;

const StoreContext = createContext<PlanViewStore | null>(null);

export function PlanViewProvider({
	children,
	store: given,
}: {
	children: ReactNode;
	store?: PlanViewStore;
}) {
	const [store] = useState(() => given ?? createPlanViewStore());
	return createElement(StoreContext.Provider, { value: store }, children);
}

export function usePlanViewStore(): PlanViewStore {
	const store = useContext(StoreContext);
	if (!store) throw new Error("usePlanViewStore needs a PlanViewProvider");
	return store;
}

/** Re-renders only when the selected slice changes (compare primitives). */
export function usePlanView<T>(select: (state: PlanViewState) => T): T {
	const store = usePlanViewStore();
	return useSyncExternalStore(store.subscribe, () => select(store.get()));
}
