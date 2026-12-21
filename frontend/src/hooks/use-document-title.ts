import { useEffect } from "react";

const APP = "Weather-Aware Routing";

/** "Denver, CO → Salt Lake City, UT · Weather-Aware Routing". */
export function useDocumentTitle(title: string | null) {
	useEffect(() => {
		document.title = title ? `${title} · ${APP}` : APP;
	}, [title]);
}
