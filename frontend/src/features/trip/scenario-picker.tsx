import { CloudAngledZapIcon, Loading03Icon } from "@hugeicons/core-free-icons";
import { useQuery } from "@tanstack/react-query";
import { useRef } from "react";
import { scenariosQueryOptions } from "@/api/queries";
import type { Scenario } from "@/api/types";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import {
	Popover,
	PopoverContent,
	PopoverTitle,
	PopoverTrigger,
} from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatCalendarDate } from "@/lib/format";
import { usePopoverPlacement } from "./popover-placement";

type ScenarioPickerProps = {
	onPick: (scenario: Scenario) => void;
	/** Slug of the Scenario whose Plan is being created. */
	pendingSlug?: string | null;
	disabled?: boolean;
};

const LABEL = "Recorded storms";

/**
 * The recorded real storms, behind one button. Picking one creates its Plan
 * straight away: the Trip and the forecast are both part of the recording;
 * only the Sampling Interval and Hours of Service come from the form. The
 * Plan opening closes it.
 */
export function ScenarioPicker({
	onPick,
	pendingSlug,
	disabled,
}: ScenarioPickerProps) {
	const button = useRef<HTMLButtonElement>(null);
	const placement = usePopoverPlacement(button);
	return (
		<Popover>
			<Tooltip>
				<TooltipTrigger
					render={
						<PopoverTrigger
							render={
								<Button
									ref={button}
									variant="ghost"
									size="icon"
									aria-label={LABEL}
									className="text-muted-foreground"
								/>
							}
						/>
					}
				>
					<Icon icon={CloudAngledZapIcon} />
				</TooltipTrigger>
				<TooltipContent>{LABEL}</TooltipContent>
			</Tooltip>
			<PopoverContent {...placement} className="flex w-80 flex-col gap-2 p-2">
				<PopoverTitle className="px-2 pt-2 pb-1">{LABEL}</PopoverTitle>
				<ScenarioList
					onPick={onPick}
					pendingSlug={pendingSlug}
					disabled={disabled}
				/>
			</PopoverContent>
		</Popover>
	);
}

function ScenarioList({ onPick, pendingSlug, disabled }: ScenarioPickerProps) {
	const scenarios = useQuery(scenariosQueryOptions);
	if (scenarios.isPending) return <ScenarioListSkeleton />;
	if (scenarios.isError)
		return (
			<p className="px-2 pb-2 text-muted-foreground">
				Recorded storms can't be loaded
			</p>
		);
	return (
		<ul aria-label={LABEL} className="flex flex-col">
			{scenarios.data.map((scenario) => (
				<li key={scenario.slug}>
					<ScenarioButton
						scenario={scenario}
						pending={pendingSlug === scenario.slug}
						disabled={disabled}
						onPick={onPick}
					/>
				</li>
			))}
		</ul>
	);
}

function ScenarioButton({
	scenario,
	pending,
	disabled,
	onPick,
}: {
	scenario: Scenario;
	pending: boolean;
	disabled?: boolean;
	onPick: (scenario: Scenario) => void;
}) {
	const recorded = formatCalendarDate(scenario.forecast_date);
	return (
		<button
			type="button"
			onClick={() => onPick(scenario)}
			disabled={disabled}
			aria-busy={pending || undefined}
			aria-describedby={`scenario-${scenario.slug}-description`}
			className="flex w-full items-start gap-3 rounded-lg px-2 py-2 text-left transition-colors outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-busy:opacity-100"
		>
			<span className="mt-0.5 flex size-4 shrink-0 items-center justify-center text-muted-foreground">
				{pending ? (
					<Icon icon={Loading03Icon} className="animate-spin text-primary" />
				) : (
					<Icon icon={CloudAngledZapIcon} />
				)}
			</span>
			<span className="flex min-w-0 flex-col gap-0.5">
				<span className="font-medium">{scenario.title}</span>
				<span className="text-xs text-muted-foreground">
					Recorded storm · {recorded}
				</span>
				<span
					id={`scenario-${scenario.slug}-description`}
					className="line-clamp-1 text-xs text-muted-foreground"
				>
					{scenario.description}
				</span>
			</span>
		</button>
	);
}

function ScenarioListSkeleton() {
	return (
		<div aria-busy="true" className="flex flex-col">
			<span className="sr-only">Loading recorded storms…</span>
			{["a", "b"].map((key) => (
				<div key={key} className="flex flex-col gap-1.5 py-2 pr-2 pl-9">
					<Skeleton className="h-4 w-3/4" />
					<Skeleton className="h-3 w-1/3" />
					<Skeleton className="h-3 w-full" />
				</div>
			))}
		</div>
	);
}
