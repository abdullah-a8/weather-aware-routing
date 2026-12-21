import type { Place } from "@/api/types";

export type SampleTrip = {
	id: string;
	origin: Place;
	destination: Place;
	load_weight_lb: number;
	/** IANA zone of the Origin, so the Departure Time can default to its clock. */
	origin_time_zone: string;
};

/** Ready-made Trips over terrain where winter weather matters. City-centre coordinates. */
export const SAMPLE_TRIPS: readonly SampleTrip[] = [
	{
		id: "den-slc",
		origin: { label: "Denver, CO", lat: 39.7392, lng: -104.9903 },
		destination: { label: "Salt Lake City, UT", lat: 40.7608, lng: -111.891 },
		load_weight_lb: 42_000,
		origin_time_zone: "America/Denver",
	},
	{
		id: "chi-dal",
		origin: { label: "Chicago, IL", lat: 41.8781, lng: -87.6298 },
		destination: { label: "Dallas, TX", lat: 32.7767, lng: -96.797 },
		load_weight_lb: 28_000,
		origin_time_zone: "America/Chicago",
	},
	{
		id: "sea-bil",
		origin: { label: "Seattle, WA", lat: 47.6062, lng: -122.3321 },
		destination: { label: "Billings, MT", lat: 45.7833, lng: -108.5007 },
		load_weight_lb: 35_000,
		origin_time_zone: "America/Los_Angeles",
	},
];
