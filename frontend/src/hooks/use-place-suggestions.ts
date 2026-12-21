import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { ApiError, unwrap } from "@/api/http";
import type { PlaceSuggestion } from "@/api/types";
import { useDebouncedValue } from "./use-debounced-value";

export const PLACE_QUERY_MIN_LENGTH = 3;
const DEBOUNCE_MS = 250;

export type PlaceSuggestions = {
	suggestions: PlaceSuggestion[];
	/** The text is shorter than PLACE_QUERY_MIN_LENGTH, so nothing is searched. */
	tooShort: boolean;
	/** Waiting for typing to settle or for the server. */
	isSearching: boolean;
	error: ApiError | null;
	/** The text the current suggestions answer. */
	searchedFor: string;
};

/**
 * US place suggestions for free text: debounced, at least three characters,
 * cached per text. Only suggestions for the text as it is now are returned:
 * while typing settles or the next search loads there are none (and
 * `isSearching`), so an older list can never be picked.
 * A superseded request is aborted (TanStack Query cancels it once unobserved).
 */
export function usePlaceSuggestions(query: string): PlaceSuggestions {
	const text = query.trim();
	const settled = useDebouncedValue(text, DEBOUNCE_MS);
	const enabled = settled.length >= PLACE_QUERY_MIN_LENGTH;

	const result = useQuery({
		queryKey: ["places", "suggest", settled],
		queryFn: ({ signal }) =>
			unwrap(
				api.GET("/api/places/suggest", {
					params: { query: { q: settled } },
					signal,
				}),
			),
		enabled,
		placeholderData: keepPreviousData,
		staleTime: 5 * 60_000,
		// The next keystroke is a fresh search; retrying the old one only adds load.
		retry: false,
	});

	const tooShort = text.length < PLACE_QUERY_MIN_LENGTH;
	const answersText =
		!tooShort && text === settled && !result.isPlaceholderData;
	return {
		suggestions: answersText ? (result.data?.suggestions ?? []) : [],
		tooShort,
		isSearching: !tooShort && (text !== settled || result.isFetching),
		error: !tooShort && result.error instanceof ApiError ? result.error : null,
		searchedFor: settled,
	};
}
