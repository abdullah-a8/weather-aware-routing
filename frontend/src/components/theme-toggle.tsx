import { Moon02Icon, Sun03Icon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/icon";
import { IconButton } from "@/components/icon-button";
import { useAppTheme } from "./theme-provider";

/** A round button that matches the map's zoom and compass controls. */
export function ThemeToggle() {
	const { theme, setTheme } = useAppTheme();
	const next = theme === "dark" ? "light" : "dark";

	return (
		<IconButton
			label={`Switch to ${next} theme`}
			// The map controls stand at the right edge: the name opens leftward.
			side="left"
			onClick={() => setTheme(next)}
			className="rounded-full bg-background shadow-(--shadow-float) hover:bg-accent dark:hover:bg-accent/40"
		>
			<Icon icon={theme === "dark" ? Sun03Icon : Moon02Icon} />
		</IconButton>
	);
}
