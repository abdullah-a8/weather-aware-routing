import { ArrowUpIcon } from "lucide-react";
import type { Route } from "@/api/types";
import { cn } from "@/lib/utils";
import type { RecommendationExplanation } from "./recommendation";
import { routeName } from "./recommendation";

/**
 * The Recommendation, said once in plain words. The Route's name sits on a
 * green guide sign, the way a driver would see it on the road.
 */
export function RecommendationCallout({
	route,
	explanation,
	noSafeRoute,
}: {
	route: Route;
	explanation: RecommendationExplanation;
	noSafeRoute: boolean;
}) {
	return (
		<section
			aria-label="Recommendation"
			className="flex flex-col gap-2.5 rounded-xl border bg-card p-3"
		>
			{/* Green means go; with No Safe Route the sign turns plain grey. */}
			<div
				className={cn(
					"relative flex items-center gap-3 self-start rounded-lg py-1.5 pr-3.5 pl-2.5 after:pointer-events-none after:absolute after:inset-[3px] after:rounded-[5px] after:border-[1.5px]",
					noSafeRoute
						? "bg-foreground text-background after:border-background/70"
						: "bg-primary text-primary-foreground after:border-primary-foreground/80",
				)}
			>
				<ArrowUpIcon aria-hidden="true" className="size-5" strokeWidth={2.5} />
				<span className="flex flex-col leading-none">
					<span className="text-[0.6875rem] font-medium opacity-85">
						{noSafeRoute ? "Fewest No Travel miles" : "Recommended"}
					</span>
					<span className="text-lg font-bold tracking-tight">
						{routeName(route.label)}
					</span>
				</span>
			</div>
			<p className="text-pretty">{keepRouteNamesWhole(explanation.headline)}</p>
			{explanation.tradeOff && (
				<p className="-mt-1.5 text-xs text-muted-foreground">
					{explanation.tradeOff}
				</p>
			)}
		</section>
	);
}

/** "I-70 W" never breaks after its hyphen: a non-breaking hyphen takes its place. */
function keepRouteNamesWhole(text: string): string {
	return text.replace(/\b([A-Z]{1,2})-(\d)/g, "$1\u2011$2");
}
