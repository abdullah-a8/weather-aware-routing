import { CheckIcon, LoaderCircleIcon } from "lucide-react";
import { useEffect, useState } from "react";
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

export function PlanProgress() {
	const [stage, setStage] = useState(0);

	useEffect(() => {
		const timers = STAGE_STARTS_MS.slice(1).map((start) =>
			setTimeout(() => setStage(stageAt(start)), start),
		);
		return () => timers.forEach(clearTimeout);
	}, []);

	return (
		<div className="rounded-lg border bg-card px-3 py-2.5">
			<output className="sr-only">{PLAN_STAGES[stage]}…</output>
			<ol aria-hidden="true" className="flex flex-col gap-1.5">
				{PLAN_STAGES.map((label, index) => {
					const state =
						index < stage ? "done" : index === stage ? "active" : "next";
					return (
						<li
							key={label}
							className={cn(
								"flex items-center gap-2.5 transition-colors",
								state === "next" && "text-muted-foreground/70",
								state === "done" && "text-muted-foreground",
							)}
						>
							<span className="flex size-4 items-center justify-center">
								{state === "done" && <CheckIcon className="size-3.5" />}
								{state === "active" && (
									<LoaderCircleIcon className="size-3.5 animate-spin text-primary" />
								)}
								{state === "next" && (
									<span className="size-1.5 rounded-full bg-current" />
								)}
							</span>
							<span className={cn(state === "active" && "font-medium")}>
								{label}
							</span>
						</li>
					);
				})}
			</ol>
		</div>
	);
}
