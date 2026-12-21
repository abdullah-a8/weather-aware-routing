import {
	Link04Icon,
	MoreHorizontalIcon,
	RefreshIcon,
} from "@hugeicons/core-free-icons";
import { useRouter } from "@tanstack/react-router";
import { toast } from "sonner";
import type { Plan } from "@/api/types";
import { Dotted } from "@/components/dot";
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
import { describePlanError } from "@/features/trip/plan-errors";
import { useRerunPlan } from "@/hooks/use-create-plan";
import { usePhone } from "@/hooks/use-phone";
import { forecastNote } from "./forecast-note";

const LABEL = "More";

/**
 * What can be done with the Plan as a whole, behind ⋯: share its link, and
 * for a live Plan refresh its forecast, with when the forecast is from. A
 * Scenario's forecast is recorded, so it has nothing to refresh.
 */
export function PlanMenu({ plan }: { plan: Plan }) {
	const router = useRouter();
	const rerun = useRerunPlan();
	const note = forecastNote(plan);
	const phone = usePhone();

	// One toast follows the refresh from start to end. The new Plan opens only
	// once it exists, and only if the driver is still on this one: having gone
	// on (to edit the trip, say), they get it as an action in the toast instead
	// of being pulled back. A failure leaves the driver where they are.
	function refresh() {
		const origin = `/plan/${plan.id}`;
		toast.promise(rerun.mutateAsync(plan.id), {
			loading: "Refreshing forecast…",
			success: (fresh: Plan) => {
				const open = () =>
					router.navigate({
						to: "/plan/$planId",
						params: { planId: fresh.id },
					});
				if (router.state.location.pathname === origin) {
					open();
					return { message: "Forecast refreshed" };
				}
				return {
					message: "Forecast refreshed",
					action: { label: "Open", onClick: open },
				};
			},
			error: (error: unknown) => {
				const { title, message } = describePlanError(error);
				return { message: title, description: message };
			},
		});
	}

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
			{/* From tablets up it opens beside the panel, over the map, rather
			    than down over the status chips; a phone's sheet is the full
			    width, so there it drops below the button. */}
			<MenuContent
				side={phone ? "bottom" : "right"}
				align={phone ? "end" : "start"}
				sideOffset={phone ? 6 : 20}
			>
				<MenuItem
					onClick={() =>
						copyLink(`${window.location.origin}${router.state.location.href}`)
					}
				>
					<Icon icon={Link04Icon} />
					Copy link
				</MenuItem>
				{!plan.scenario && (
					<MenuItem disabled={rerun.isPending} onClick={refresh}>
						<Icon icon={RefreshIcon} />
						Refresh forecast
					</MenuItem>
				)}
				{note && (
					<>
						<MenuSeparator />
						<p className="px-2.5 pt-0.5 pb-1.5 text-xs text-muted-foreground tabular-nums">
							<Dotted text={note} />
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
