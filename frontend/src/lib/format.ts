const pounds = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/** 42000 → "42,000". */
export function formatPounds(lb: number): string {
	return pounds.format(lb);
}
