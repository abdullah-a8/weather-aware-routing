import type { Plan } from "@/api/types";
import { formatZonedDateTime } from "@/lib/time";

/**
 * When a live Plan's forecast is from: when it was fetched, or for older
 * Plans when the Plan was built. A Plan built with no forecast at all says
 * so rather than dating a forecast it never had. A Scenario's forecast is
 * the recording's, so it has none (its chip gives the recorded date).
 */
export function forecastNote(plan: Plan): string | null {
	if (plan.scenario) return null;
	if (
		plan.forecast_fetched_at === null &&
		plan.forecast_status === "unavailable"
	)
		return `No forecast was available · ${inBrowserZone(plan.created_at)}`;
	return `Forecast from ${inBrowserZone(plan.forecast_fetched_at ?? plan.created_at)}`;
}

function inBrowserZone(moment: string): string {
	return formatZonedDateTime(
		moment,
		Intl.DateTimeFormat().resolvedOptions().timeZone,
	);
}
