import { Moon02Icon, Sun03Icon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { useAppTheme } from "./theme-provider";

export function ThemeToggle() {
	const { theme, setTheme } = useAppTheme();
	const next = theme === "dark" ? "light" : "dark";

	return (
		<Button
			variant="ghost"
			size="icon"
			aria-label={`Switch to ${next} theme`}
			title={`Switch to ${next} theme`}
			onClick={() => setTheme(next)}
		>
			<Icon icon={theme === "dark" ? Sun03Icon : Moon02Icon} />
		</Button>
	);
}
