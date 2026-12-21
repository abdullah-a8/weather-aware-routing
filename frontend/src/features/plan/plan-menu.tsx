import {
	Link04Icon,
	MoreHorizontalIcon,
	RefreshIcon,
} from "@hugeicons/core-free-icons";
import { useRouter } from "@tanstack/react-router";
import { toast } from "sonner";
import type { Plan } from "@/api/types";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import {
	Menu,
	MenuContent,
	MenuItem,
	MenuSeparator,
	MenuTrigger,
} from "@/components/ui/menu";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { forecastNote } from "./forecast-note";

const LABEL = "More";

type PlanMenuProps = {
	plan: Plan;
	onRefresh: () => void;
	refreshing: boolean;
};

/**
 * What can be done with the Plan as a whole, behind ⋯: share its link, and
 * for a live Plan refresh its forecast, with when the forecast is from. A
 * Scenario's forecast is recorded, so it has nothing to refresh.
 */
export function PlanMenu({ plan, onRefresh, refreshing }: PlanMenuProps) {
	const router = useRouter();
	const note = forecastNote(plan);

	return (
		<Menu>
			<Tooltip>
				<TooltipTrigger
					render={
						<MenuTrigger
							render={
								<Button
									variant="ghost"
									size="icon"
									aria-label={LABEL}
									className="text-muted-foreground"
								/>
							}
						/>
					}
				>
					<Icon icon={MoreHorizontalIcon} />
				</TooltipTrigger>
				<TooltipContent side="bottom">{LABEL}</TooltipContent>
			</Tooltip>
			<MenuContent>
				<MenuItem
					onClick={() =>
						copyLink(`${window.location.origin}${router.state.location.href}`)
					}
				>
					<Icon icon={Link04Icon} />
					Copy link
				</MenuItem>
				{!plan.scenario && (
					<MenuItem disabled={refreshing} onClick={onRefresh}>
						<Icon icon={RefreshIcon} />
						Refresh forecast
					</MenuItem>
				)}
				{note && (
					<>
						<MenuSeparator />
						<p className="px-2.5 pt-0.5 pb-1.5 text-xs text-muted-foreground tabular-nums">
							{note}
						</p>
					</>
				)}
			</MenuContent>
		</Menu>
	);
}

async function copyLink(link: string) {
	try {
		await navigator.clipboard.writeText(link);
		toast.success("Link copied");
	} catch {
		toast.error("Couldn't copy the link", {
			description: "Copy it from the address bar.",
		});
	}
}
