/**
 * Moments are UTC instants from the API; each is shown in an IANA zone (the
 * Checkpoint's, the Origin's) with that zone's abbreviation, e.g. "MDT".
 */
type Moment = string | number | Date;

const HOUR_MS = 3_600_000;
const formatters = new Map<string, Intl.DateTimeFormat>();

/** One formatter per zone, reused: building them is the slow part. */
function partsIn(moment: Moment, zone: string) {
	let format = formatters.get(zone);
	if (!format) {
		format = new Intl.DateTimeFormat("en-US", {
			timeZone: zone,
			weekday: "short",
			day: "numeric",
			month: "short",
			year: "numeric",
			hour: "numeric",
			minute: "2-digit",
			timeZoneName: "short",
		});
		formatters.set(zone, format);
	}
	const parts = format.formatToParts(new Date(moment));
	const part = (type: Intl.DateTimeFormatPartTypes) =>
		parts.find((p) => p.type === type)?.value ?? "";
	return {
		weekday: part("weekday"),
		day: part("day"),
		month: part("month"),
		year: part("year"),
		time: `${part("hour")}:${part("minute")} ${part("dayPeriod")}`,
		zone: part("timeZoneName"),
	};
}

/** "8:00 AM MDT". */
export function formatZonedTime(moment: Moment, zone: string): string {
	const p = partsIn(moment, zone);
	return `${p.time} ${p.zone}`;
}

/** "8:00 AM", for a list whose zone is shown once. */
export function formatZonedClock(moment: Moment, zone: string): string {
	return partsIn(moment, zone).time;
}

/** "MDT": the zone's abbreviation at that moment. */
export function zoneAbbreviation(moment: Moment, zone: string): string {
	return partsIn(moment, zone).zone;
}

/** "Thu 12 Mar". */
export function formatZonedDay(moment: Moment, zone: string): string {
	const p = partsIn(moment, zone);
	return `${p.weekday} ${p.day} ${p.month}`;
}

/**
 * "Thu 4:41 PM MDT"; just "Thu 4:41 PM" where `homeZone` (the Origin's,
 * say) reads the same then, so the zone goes without saying.
 */
export function formatZonedWeekdayTime(
	moment: Moment,
	zone: string,
	homeZone?: string,
): string {
	const p = partsIn(moment, zone);
	const known =
		homeZone !== undefined && zoneAbbreviation(moment, homeZone) === p.zone;
	return known ? `${p.weekday} ${p.time}` : `${p.weekday} ${p.time} ${p.zone}`;
}

/** "Thu 12 Mar, 8:00 AM MDT". */
export function formatZonedDateTime(moment: Moment, zone: string): string {
	return `${formatZonedDay(moment, zone)}, ${formatZonedTime(moment, zone)}`;
}

const isoDay = new Map<string, Intl.DateTimeFormat>();

/** The local calendar day as "YYYY-MM-DD", for spotting date changes. */
export function zonedDayKey(moment: Moment, zone: string): string {
	let format = isoDay.get(zone);
	if (!format) {
		// en-CA writes dates as YYYY-MM-DD.
		format = new Intl.DateTimeFormat("en-CA", {
			timeZone: zone,
			year: "numeric",
			month: "2-digit",
			day: "2-digit",
		});
		isoDay.set(zone, format);
	}
	return format.format(new Date(moment));
}

/** The moment `hours` after the Departure Time. */
export function forecastMoment(departureUtc: string, hours: number): number {
	return Date.parse(departureUtc) + hours * HOUR_MS;
}

/**
 * The nearest whole Forecast Hour since the Departure Time ("+13h") and its
 * wall clock at the Origin ("Thu 9:00 PM MDT"). Elapsed hours stay exact
 * across daylight-saving changes.
 */
export function forecastHourReadout(
	departureUtc: string,
	hour: number,
	originZone: string,
): { offset: string; clock: string } {
	const whole = Math.round(hour);
	const moment = forecastMoment(departureUtc, whole);
	const p = partsIn(moment, originZone);
	return { offset: `+${whole}h`, clock: `${p.weekday} ${p.time} ${p.zone}` };
}
