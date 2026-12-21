import { InformationCircleIcon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import {
	Popover,
	PopoverContent,
	PopoverTitle,
	PopoverTrigger,
} from "@/components/ui/popover";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const LABEL = "Map credits";

/** Every credit the data providers require, in this order. */
const CREDITS = [
	["Weather data by Open-Meteo.com", "https://open-meteo.com/"],
	["Routes and places by HERE", "https://www.here.com/"],
	["OpenFreeMap", "https://openfreemap.org/"],
	["© OpenMapTiles", "https://www.openmaptiles.org/"],
	["© OpenStreetMap contributors", "https://www.openstreetmap.org/copyright"],
] as const;

/**
 * The map's credits behind one round ⓘ, never under the forecast bar or a
 * phone's sheet: in a phone's control stack (opening beside it), or small and
 * `quiet` in the map's bottom-right corner (opening above it). A click opens
 * them on a floating card.
 */
export function MapCredits({ quiet = false }: { quiet?: boolean }) {
	const side = quiet ? "top" : "left";
	return (
		<Popover>
			<Tooltip>
				<TooltipTrigger
					render={
						<PopoverTrigger
							render={
								<Button
									variant="ghost"
									size="icon"
									aria-label={LABEL}
									className={cn(
										"rounded-full bg-background shadow-(--shadow-float) hover:bg-accent dark:hover:bg-accent/40",
										quiet &&
											"size-7 bg-background/85 text-muted-foreground backdrop-blur-sm hover:text-foreground",
									)}
								/>
							}
						/>
					}
				>
					<Icon icon={InformationCircleIcon} />
				</TooltipTrigger>
				<TooltipContent side="left">{LABEL}</TooltipContent>
			</Tooltip>
			<PopoverContent
				side={side}
				align={quiet ? "end" : "start"}
				sideOffset={8}
				className="w-auto p-3"
			>
				<PopoverTitle className="sr-only">{LABEL}</PopoverTitle>
				<ul className="flex flex-col gap-1.5 text-xs">
					{CREDITS.map(([text, href]) => (
						<li key={href}>
							<a
								href={href}
								target="_blank"
								rel="noreferrer"
								className="rounded-sm text-muted-foreground underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/60"
							>
								{text}
							</a>
						</li>
					))}
				</ul>
			</PopoverContent>
		</Popover>
	);
}
