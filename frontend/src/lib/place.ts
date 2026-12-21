/** "Denver, CO, United States" → "Denver, CO". */
export function shortPlaceLabel(label: string): string {
	return label.split(",").slice(0, 2).join(",").trim();
}
