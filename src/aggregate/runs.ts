export type RunCallState =
	| { readonly kind: "pending" }
	| { readonly kind: "running"; readonly startedAt: number }
	| { readonly kind: "done" }
	| { readonly kind: "failed" }
	| { readonly kind: "cancelled" };

export interface RunCall {
	readonly id: string;
	readonly toolName: string;
	args: Record<string, unknown>;
	state: RunCallState;
}

export interface Run {
	readonly startedAt: number;
	readonly calls: RunCall[];
	turns: number;
	readonly usage: { input: number; output: number; cacheRead: number };
	lastActivityAt: number;
	settled: boolean;
}

export type RowPlacement =
	| { readonly kind: "outside" }
	| { readonly kind: "hidden" }
	| { readonly kind: "ledger"; readonly run: Run };

const OUTSIDE: RowPlacement = { kind: "outside" };
const HIDDEN: RowPlacement = { kind: "hidden" };

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNumber(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

interface ToolCallBlock {
	id?: string;
	name?: string;
	arguments?: unknown;
}

function toolCallsOf(message: Record<string, unknown>): Array<{ id: string; name: string; args: Record<string, unknown> }> {
	const content = Array.isArray(message.content) ? message.content : [];
	const calls: Array<{ id: string; name: string; args: Record<string, unknown> }> = [];
	for (const block of content) {
		if (!isRecord(block) || block.type !== "toolCall") {
			continue;
		}
		const call = block as ToolCallBlock;
		if (typeof call.id !== "string" || typeof call.name !== "string") {
			continue;
		}
		calls.push({
			id: call.id,
			name: call.name,
			args: isRecord(call.arguments) ? call.arguments : {},
		});
	}
	return calls;
}

export class RunLedger {
	private readonly runsByCallId = new Map<string, Run>();
	private current: Run | undefined;
	private segmentStart: number | undefined;
	private turnOpen = false;

	rebuild(entries: readonly unknown[], idle: boolean): void {
		this.runsByCallId.clear();
		this.current = undefined;
		this.segmentStart = undefined;
		this.turnOpen = false;
		for (const entry of entries) {
			if (!isRecord(entry)) {
				continue;
			}
			switch (entry.type) {
				case "message":
					this.ingest(entry.message);
					break;
				case "custom_message":
					if (entry.display) {
						this.beginSegment(Date.parse(String(entry.timestamp ?? "")) || 0);
					}
					break;
				case "compaction":
				case "branch_summary":
					this.beginSegment(Date.parse(String(entry.timestamp ?? "")) || 0);
					break;
			}
		}
		if (idle) {
			this.settle();
		}
	}

	ingest(message: unknown): void {
		if (!isRecord(message)) {
			return;
		}
		const timestamp = asNumber(message.timestamp);
		switch (message.role) {
			case "assistant":
				this.recordAssistant(message, timestamp);
				return;
			case "toolResult":
				this.recordResult(
					typeof message.toolCallId === "string" ? message.toolCallId : "",
					message.isError === true,
					timestamp,
				);
				return;
			case "custom":
				if (message.display) {
					this.beginSegment(timestamp);
				}
				return;
			case "user":
			case "bashExecution":
			case "branchSummary":
			case "compactionSummary":
				this.beginSegment(timestamp);
				return;
		}
	}

	ingestPartial(message: unknown): void {
		if (!isRecord(message) || message.role !== "assistant") {
			return;
		}
		const calls = toolCallsOf(message);
		if (calls.length > 0) {
			this.addTurnCalls(this.openRun(asNumber(message.timestamp)), calls);
		}
	}

	markRunning(toolCallId: string, startedAt: number): void {
		const call = this.runsByCallId.get(toolCallId)?.calls.find((candidate) => candidate.id === toolCallId);
		if (call?.state.kind === "pending") {
			call.state = { kind: "running", startedAt };
		}
	}

	settle(): void {
		const run = this.current;
		if (!run) {
			return;
		}
		for (const call of run.calls) {
			if (call.state.kind === "pending" || call.state.kind === "running") {
				call.state = { kind: "cancelled" };
			}
		}
		run.settled = true;
		this.current = undefined;
		this.turnOpen = false;
	}

	placementOf(toolCallId: string): RowPlacement {
		const run = this.runsByCallId.get(toolCallId);
		if (!run) {
			return OUTSIDE;
		}
		const latest = run.calls[run.calls.length - 1];
		return latest?.id === toolCallId ? { kind: "ledger", run } : HIDDEN;
	}

	private beginSegment(at: number): void {
		this.settle();
		this.segmentStart = at;
	}

	private openRun(at: number): Run {
		if (this.current) {
			return this.current;
		}
		const run: Run = {
			startedAt: this.segmentStart ?? at,
			calls: [],
			turns: 0,
			usage: { input: 0, output: 0, cacheRead: 0 },
			lastActivityAt: at,
			settled: false,
		};
		this.segmentStart = undefined;
		this.current = run;
		return run;
	}

	private recordAssistant(message: Record<string, unknown>, timestamp: number): void {
		const calls = toolCallsOf(message);
		const run = calls.length > 0 ? this.openRun(timestamp) : this.current;
		if (!run) {
			return;
		}
		this.addTurnCalls(run, calls);
		this.turnOpen = false;
		const usage = isRecord(message.usage) ? message.usage : {};
		run.usage.input += asNumber(usage.input) + asNumber(usage.cacheWrite);
		run.usage.output += asNumber(usage.output);
		run.usage.cacheRead += asNumber(usage.cacheRead);
		run.lastActivityAt = Math.max(run.lastActivityAt, timestamp + asNumber(message.durationMs));
	}

	private recordResult(toolCallId: string, isError: boolean, at: number): void {
		const run = this.runsByCallId.get(toolCallId);
		const call = run?.calls.find((candidate) => candidate.id === toolCallId);
		if (!run || !call) {
			return;
		}
		call.state = isError ? { kind: "failed" } : { kind: "done" };
		run.lastActivityAt = Math.max(run.lastActivityAt, at);
	}

	private addTurnCalls(
		run: Run,
		calls: ReadonlyArray<{ id: string; name: string; args: Record<string, unknown> }>,
	): void {
		if (calls.length === 0) {
			return;
		}
		if (!this.turnOpen) {
			run.turns += 1;
			this.turnOpen = true;
		}
		for (const { id, name, args } of calls) {
			const existing = run.calls.find((call) => call.id === id);
			if (existing) {
				existing.args = args;
				continue;
			}
			const call: RunCall = { id, toolName: name, args, state: { kind: "pending" } };
			run.calls.push(call);
			this.runsByCallId.set(id, run);
		}
	}
}
