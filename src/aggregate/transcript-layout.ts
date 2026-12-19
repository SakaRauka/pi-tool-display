import { Box, truncateToWidth } from "@earendil-works/pi-tui";
import { logToolDisplayDebug } from "../debug-logger.js";
import { registerCleanup } from "../disposable.js";
import type { AggregateReceiptConfig, ToolCallLayout } from "../types.js";
import type { DiffToolDefinitionLookup } from "../tool-overrides.js";
import { renderLedgerLines, type LedgerTheme } from "./ledger-view.js";
import { RunLedger, type Run } from "./runs.js";

export interface AggregateLayoutConfig {
	toolCallLayout: ToolCallLayout;
	aggregateFoldMessages: boolean;
	aggregateShowDiffs: boolean;
	aggregateReceipt: AggregateReceiptConfig;
}

export interface AggregateLayoutEvents {
	on(eventName: string, handler: (...args: unknown[]) => unknown): void;
}

export interface AggregateLayoutDeps {
	ToolExecutionComponent?: unknown;
	AssistantMessageComponent?: unknown;
	diffToolDefinition?: DiffToolDefinitionLookup;
	onUnavailable?: (message: string) => void;
}

export interface AggregateLayoutController {
	sync(): void;
	dispose(): void;
	isPatched(): boolean;
}

interface SessionUi {
	theme: LedgerTheme & { bg?: (color: string, text: string) => string };
	getToolsExpanded?: () => boolean;
}

interface SessionContextLike {
	ui: SessionUi;
	sessionManager: { getBranch(): readonly unknown[] };
	isIdle(): boolean;
}

interface ToolRow {
	toolCallId: string;
	toolName: string;
	outputPad: number;
	ui: unknown;
	cwd: string;
	result?: { details?: unknown };
	render(width: number): readonly string[];
}

interface AssistantRow {
	hasToolCalls: boolean;
	render(width: number): readonly string[];
}

interface NestedDiffComponent {
	updateResult(result: unknown): void;
	render(width: number): readonly string[];
}

type RenderFn = (this: ToolRow, width: number) => readonly string[];
type AssistantRenderFn = (this: AssistantRow, width: number) => readonly string[];

const NO_LINES: readonly string[] = [];
const DIFF_TOOL_NAMES: ReadonlySet<string> = new Set(["edit", "write"]);

interface NestedDiffTrace {
	id: string;
	name: "edit" | "write";
	input: Record<string, unknown>;
	nativeCallIds: string[];
	result: { content: unknown[]; details?: unknown };
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseNestedDiffTrace(value: unknown): NestedDiffTrace | undefined {
	if (!isRecord(value)) {
		return undefined;
	}
	if (value.name !== "edit" && value.name !== "write") {
		return undefined;
	}
	if (value.status !== "done" || value.preview === true) {
		return undefined;
	}
	if (typeof value.id !== "string" || !isRecord(value.input) || !isRecord(value.result)) {
		return undefined;
	}
	if (!Array.isArray(value.result.content)) {
		return undefined;
	}
	const nativeCallIds = Array.isArray(value.nativeCallIds)
		? value.nativeCallIds.filter((id): id is string => typeof id === "string")
		: [];
	if (nativeCallIds.length === 0) {
		return undefined;
	}
	return {
		id: value.id,
		name: value.name,
		input: value.input,
		nativeCallIds,
		result: { content: value.result.content, details: value.result.details },
	};
}

function getNestedTraces(details: unknown): NestedDiffTrace[] {
	if (!isRecord(details) || !Array.isArray(details.traces)) {
		return [];
	}
	return details.traces
		.map((trace) => parseNestedDiffTrace(trace))
		.filter((trace): trace is NestedDiffTrace => trace !== undefined);
}

function prototypeOf(ctor: unknown): Record<string, unknown> | undefined {
	if (typeof ctor !== "function") {
		return undefined;
	}
	const prototype = (ctor as { prototype?: unknown }).prototype;
	return typeof prototype === "object" && prototype !== null ? (prototype as Record<string, unknown>) : undefined;
}

function renderLedgerBox(
	run: Run,
	receipt: AggregateReceiptConfig,
	theme: SessionUi["theme"],
	outputPad: number,
	width: number,
	now: number,
): string[] {
	const lines = renderLedgerLines(run, receipt, theme, now);
	const background = (text: string): string =>
		typeof theme.bg === "function"
			? theme.bg(run.settled ? "toolSuccessBg" : "toolPendingBg", text)
			: text;
	const box = new Box(outputPad, 1, background);
	box.addChild({
		render: (innerWidth: number) => lines.map((line) => truncateToWidth(line, innerWidth)),
		invalidate() {},
	});
	return ["", ...box.render(width)];
}

export function registerAggregateDisplay(
	pi: AggregateLayoutEvents,
	getConfig: () => AggregateLayoutConfig,
	deps: AggregateLayoutDeps = {},
): AggregateLayoutController {
	const onUnavailable = deps.onUnavailable ?? ((message: string) => logToolDisplayDebug(message));
	const toolPrototype = prototypeOf(deps.ToolExecutionComponent);
	const assistantPrototype = prototypeOf(deps.AssistantMessageComponent);
	const originalRender = toolPrototype?.render;
	const originalAssistantRender = assistantPrototype?.render;

	if (
		!toolPrototype ||
		typeof originalRender !== "function" ||
		!assistantPrototype ||
		typeof originalAssistantRender !== "function"
	) {
		onUnavailable(
			"Aggregate layout fallback to individual: ToolExecutionComponent or AssistantMessageComponent render not found.",
		);
		return {
			sync() {},
			dispose() {},
			isPatched: () => false,
		};
	}

	const ledger = new RunLedger();
	const nestedRows = new WeakMap<ToolRow, Map<string, NestedDiffComponent>>();
	let ui: SessionUi | undefined;
	let patched = false;

	const nestedDiffRows = (row: ToolRow): NestedDiffComponent[] => {
		const traces = getNestedTraces(row.result?.details);
		if (traces.length === 0 || !deps.diffToolDefinition || typeof deps.ToolExecutionComponent !== "function") {
			return [];
		}
		const cached = nestedRows.get(row) ?? new Map<string, NestedDiffComponent>();
		nestedRows.set(row, cached);
		const ComponentCtor = deps.ToolExecutionComponent as new (
			toolName: string,
			callId: string,
			args: unknown,
			options: unknown,
			definition: unknown,
			ui: unknown,
			cwd: string,
		) => NestedDiffComponent;
		const rows: NestedDiffComponent[] = [];
		for (const trace of traces) {
			let component = cached.get(trace.id);
			if (!component) {
				const definition = deps.diffToolDefinition(trace.name);
				if (!definition) {
					continue;
				}
				const callId = trace.nativeCallIds[trace.nativeCallIds.length - 1] ?? trace.id;
				component = new ComponentCtor(
					trace.name,
					callId,
					trace.input,
					{ showImages: false, outputPad: row.outputPad },
					definition,
					row.ui,
					row.cwd,
				);
				component.updateResult({
					content: trace.result.content,
					details: trace.result.details,
					isError: false,
				});
				cached.set(trace.id, component);
			}
			rows.push(component);
		}
		return rows;
	};

	const originalToolRender = originalRender as RenderFn;
	const diffLines = (row: ToolRow, width: number): readonly string[] =>
		DIFF_TOOL_NAMES.has(row.toolName)
			? originalToolRender.call(row, width)
			: nestedDiffRows(row).flatMap((component) => component.render(width));

	const render = function (this: ToolRow, width: number): readonly string[] {
		if (!ui) {
			return originalToolRender.call(this, width);
		}
		const config = getConfig();
		const expanded = ui.getToolsExpanded?.() === true;
		if (config.toolCallLayout === "individual" || expanded) {
			return originalToolRender.call(this, width);
		}
		const placement = ledger.placementOf(this.toolCallId);
		switch (placement.kind) {
			case "outside":
				return originalToolRender.call(this, width);
			case "hidden":
				return config.aggregateShowDiffs ? diffLines(this, width) : NO_LINES;
			case "ledger": {
				const ledgerLines = renderLedgerBox(
					placement.run,
					config.aggregateReceipt,
					ui.theme,
					this.outputPad,
					width,
					Date.now(),
				);
				return config.aggregateShowDiffs
					? [...diffLines(this, width), ...ledgerLines]
					: ledgerLines;
			}
		}
	};

	const originalAssistant = originalAssistantRender as AssistantRenderFn;
	const assistantRender = function (this: AssistantRow, width: number): readonly string[] {
		const config = getConfig();
		const folded =
			ui !== undefined &&
			config.toolCallLayout === "aggregate" &&
			config.aggregateFoldMessages &&
			this.hasToolCalls &&
			ui.getToolsExpanded?.() !== true;
		return folded ? NO_LINES : originalAssistant.call(this, width);
	};

	const install = (): void => {
		if (patched) {
			return;
		}
		(toolPrototype as { render: unknown }).render = render;
		(assistantPrototype as { render: unknown }).render = assistantRender;
		patched = true;
	};

	const restore = (): void => {
		if (!patched) {
			return;
		}
		if (toolPrototype.render === render) {
			(toolPrototype as { render: unknown }).render = originalRender;
		}
		if (assistantPrototype.render === assistantRender) {
			(assistantPrototype as { render: unknown }).render = originalAssistantRender;
		}
		patched = false;
	};

	const sync = (): void => {
		if (getConfig().toolCallLayout === "aggregate") {
			install();
		} else {
			restore();
		}
	};

	const rebuild = (ctx: unknown): void => {
		const candidate = ctx as Partial<SessionContextLike> | undefined;
		const candidateUi = candidate?.ui;
		ui = candidateUi && typeof candidateUi.theme?.fg === "function" ? candidateUi : undefined;
		const sessionManager = candidate?.sessionManager;
		if (sessionManager && typeof sessionManager.getBranch === "function") {
			const branch = sessionManager.getBranch();
			ledger.rebuild(
				Array.isArray(branch) ? branch : [],
				typeof candidate?.isIdle === "function" ? candidate.isIdle() : false,
			);
		}
		sync();
	};

	registerCleanup(() => {
		ui = undefined;
		restore();
	});
	pi.on("session_start", (_event, ctx) => rebuild(ctx));
	pi.on("session_tree", (_event, ctx) => rebuild(ctx));
	pi.on("session_compact", (_event, ctx) => rebuild(ctx));
	pi.on("message_update", (event) => ledger.ingestPartial((event as { message?: unknown }).message));
	pi.on("message_end", (event) => ledger.ingest((event as { message?: unknown }).message));
	pi.on("tool_execution_start", (event) => {
		const typed = event as { parentToolCallId?: string; toolCallId?: string };
		if (!typed.parentToolCallId && typeof typed.toolCallId === "string") {
			ledger.markRunning(typed.toolCallId, Date.now());
		}
	});
	pi.on("agent_end", () => ledger.settle());
	pi.on("session_shutdown", () => {
		ui = undefined;
		restore();
	});

	sync();

	return {
		sync,
		dispose: () => {
			ui = undefined;
			restore();
		},
		isPatched: () => patched,
	};
}
