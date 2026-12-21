import type { Place } from "@/api/types";

/** "Denver, CO, United States" → "Denver, CO". */
export function shortPlaceLabel(label: string): string {
	return label.split(",").slice(0, 2).join(",").trim();
}

/** Whether two Places are the same point under the same name. */
export function samePlace(a: Place, b: Place): boolean {
	return a.label === b.label && a.lat === b.lat && a.lng === b.lng;
}
