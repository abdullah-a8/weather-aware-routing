import { cn } from "@/lib/utils";

const SOURCES = [
	{ text: "Weather data by Open-Meteo.com", href: "https://open-meteo.com/" },
	{ text: "Routes and places by HERE", href: "https://www.here.com/" },
	{ text: "Map by OpenFreeMap", href: "https://openfreemap.org/" },
	{
		text: "© OpenStreetMap contributors",
		href: "https://www.openstreetmap.org/copyright",
	},
] as const;

/** Credits the data providers require us to show. */
export function Attribution({ className }: { className?: string }) {
	return (
		<ul
			className={cn(
				"flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground",
				className,
			)}
		>
			{SOURCES.map(({ text, href }) => (
				<li key={href}>
					<a
						href={href}
						target="_blank"
						rel="noreferrer"
						className="rounded-sm underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/60"
					>
						{text}
					</a>
				</li>
			))}
		</ul>
	);
}
