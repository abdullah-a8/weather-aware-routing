import { Loading03Icon } from "@hugeicons/core-free-icons";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { cn } from "@/lib/utils";

/**
 * `POST /api/plans` is one request, so the stages are paced by time rather
 * than reported by the server: they show what the wait is for, not progress.
 */
export const PLAN_STAGES = [
	"Finding routes",
	"Sampling weather",
	"Scoring risk",
] as const;

const STAGE_STARTS_MS = [0, 2000, 6000];

export function stageAt(elapsedMs: number): number {
	let stage = 0;
	while (
		stage + 1 < STAGE_STARTS_MS.length &&
		elapsedMs >= STAGE_STARTS_MS[stage + 1]
	) {
		stage += 1;
	}
	return stage;
}

/**
 * Takes the Plan button's place while a Plan is built, at its size: the
 * current stage, and a step per stage filling in as they pass.
 */
export function PlanProgress() {
	const [stage, setStage] = useState(0);

	useEffect(() => {
		const timers = STAGE_STARTS_MS.slice(1).map((start) =>
			setTimeout(() => setStage(stageAt(start)), start),
		);
		return () => timers.forEach(clearTimeout);
	}, []);

	return (
		<div className="flex h-10 items-center gap-2.5 rounded-lg bg-primary/10 px-3 text-sm font-medium">
			<Icon
				icon={Loading03Icon}
				className="shrink-0 animate-spin text-primary"
			/>
			<output className="min-w-0 flex-1 truncate">{PLAN_STAGES[stage]}…</output>
			<span aria-hidden="true" className="flex shrink-0 gap-1">
				{PLAN_STAGES.map((label, index) => (
					<span
						key={label}
						className={cn(
							"h-1 w-4 rounded-full transition-colors duration-200",
							index <= stage ? "bg-primary" : "bg-primary/25",
						)}
					/>
				))}
			</span>
		</div>
	);
}
