import { Link } from "@tanstack/react-router";
import { ThemeToggle } from "./theme-toggle";

export function AppHeader() {
	return (
		<header className="z-20 flex h-12 shrink-0 items-center justify-between border-b bg-background px-3 md:px-4">
			<Link
				to="/"
				className="-mx-1.5 flex items-center gap-2.5 rounded-md px-1.5 py-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
			>
				<BrandMark />
				<span className="text-[0.9375rem] font-semibold tracking-tight">
					Weather-Aware Routing
				</span>
			</Link>
			<ThemeToggle />
		</header>
	);
}

/** A guide-sign plate: green, white inset border, an "ahead" arrow. */
function BrandMark() {
	return (
		<svg
			viewBox="0 0 24 24"
			className="size-6 shrink-0"
			aria-hidden="true"
			focusable="false"
		>
			<rect width="24" height="24" rx="5" className="fill-primary" />
			<rect
				x="2"
				y="2"
				width="20"
				height="20"
				rx="3.5"
				fill="none"
				strokeWidth="1.25"
				className="stroke-primary-foreground"
			/>
			<path
				d="M12 6.5 16.5 11h-3v6.5h-3V11h-3z"
				className="fill-primary-foreground"
			/>
		</svg>
	);
}
