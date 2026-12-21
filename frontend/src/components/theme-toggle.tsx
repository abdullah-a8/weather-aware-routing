import { Moon02Icon, Sun03Icon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/icon";
import { IconButton } from "@/components/icon-button";
import { useAppTheme } from "./theme-provider";

export function ThemeToggle() {
	const { theme, setTheme } = useAppTheme();
	const next = theme === "dark" ? "light" : "dark";

	return (
		<IconButton
			label={`Switch to ${next} theme`}
			onClick={() => setTheme(next)}
		>
			<Icon icon={theme === "dark" ? Sun03Icon : Moon02Icon} />
		</IconButton>
	);
}
