import {
	Alert02Icon,
	CancelCircleIcon,
	CheckmarkCircle02Icon,
	InformationCircleIcon,
	Loading03Icon,
} from "@hugeicons/core-free-icons";
import type { CSSProperties } from "react";
import { Toaster as Sonner, type ToasterProps } from "sonner";
import { Icon } from "@/components/icon";
import { useAppTheme } from "@/components/theme-provider";

/**
 * Toasts are for events (an error, a copied link), never for states. They
 * stack top-centre, three at most, on the popover surface with a coloured
 * icon only. From tablets up they centre over the map left beside the
 * floating panel, or under the planner's top bar, so they never cover it.
 * On phones they keep clear of the map's
 * control stack at the right edge.
 */
const Toaster = (props: ToasterProps) => {
	const { theme } = useAppTheme();

	return (
		<Sonner
			theme={theme}
			position="top-center"
			visibleToasts={3}
			offset={{ top: "calc(var(--map-top) + 24px)" }}
			// Phones: centred between 52 px margins, short of the 32 px controls.
			mobileOffset={{ top: 8, left: 52, right: 52 }}
			className="toaster group md:left-(--map-center)! md:max-lg:[--width:20rem]! in-data-top-bar:max-xl:[--width:20rem]!"
			icons={{
				success: <Icon icon={CheckmarkCircle02Icon} />,
				info: <Icon icon={InformationCircleIcon} />,
				warning: <Icon icon={Alert02Icon} />,
				error: <Icon icon={CancelCircleIcon} />,
				loading: <Icon icon={Loading03Icon} className="animate-spin" />,
			}}
			style={
				{
					"--normal-bg": "var(--popover)",
					"--normal-text": "var(--popover-foreground)",
					"--normal-border": "transparent",
					"--border-radius": "0.75rem",
				} as CSSProperties
			}
			toastOptions={{
				classNames: {
					toast: "font-sans! shadow-(--shadow-float)!",
					description: "text-muted-foreground!",
					success: "[&_[data-icon]]:text-primary",
					info: "[&_[data-icon]]:text-muted-foreground",
					warning: "[&_[data-icon]]:text-risk-high",
					error: "[&_[data-icon]]:text-destructive",
				},
			}}
			{...props}
		/>
	);
};

export { Toaster };
