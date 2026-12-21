import type { ReactNode } from "react";

/**
 * MapLibre needs WebGL, which jsdom lacks: the map components stand in as
 * plain markup, and `useMap` reports a map that never loads, so native
 * layers are never added. Use with
 * `vi.mock("@/components/ui/map", () => import("@/test/map-mock"))`.
 */
const Passthrough = ({ children }: { children?: ReactNode }) => <>{children}</>;

// biome-ignore lint/suspicious/noShadowRestrictedNames: stands in for the module's own `Map` export
export const Map = ({ children }: { children?: ReactNode }) => (
	<div data-testid="map">{children}</div>
);
export const MapControls = ({ children }: { children?: ReactNode }) => (
	<div data-testid="map-controls">{children}</div>
);
export const MapMarker = ({
	children,
	offset,
}: {
	children?: ReactNode;
	offset?: [number, number];
}) => <div data-offset={offset?.join(",")}>{children}</div>;
export const MarkerContent = Passthrough;
export const MarkerLabel = ({ children }: { children?: ReactNode }) => (
	<span data-testid="marker-label">{children}</span>
);
export const MapPopup = ({
	children,
	anchor,
	offset,
}: {
	children?: ReactNode;
	anchor?: string;
	offset?: number | Record<string, [number, number]>;
}) => (
	<div
		data-testid="map-popup"
		data-anchor={anchor}
		data-offset={typeof offset === "object" ? JSON.stringify(offset) : offset}
	>
		{children}
	</div>
);
export const useMap = () => ({
	map: null,
	mapLib: null,
	isLoaded: false,
	styleFailed: false,
	isGlobe: false,
	resolvedTheme: "dark" as const,
});
