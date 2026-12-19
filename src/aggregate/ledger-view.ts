import { shortenPath } from "../render-utils.js";
import type { AggregateReceiptConfig } from "../types.js";
import type { Run, RunCall } from "./runs.js";

export interface LedgerTheme {
	fg(color: string, text: string): string;
	bold(text: string): string;
}

const TARGET_KEYS = ["path", "file_path", "command", "cmd", "pattern", "query", "url", "code"] as const;
const PATH_KEYS: ReadonlySet<string> = new Set(["path", "file_path"]);

function pluralize(count: number, word: string): string {
	return count === 1 ? word : `${word}s`;
}

export function formatElapsed(elapsedMs: number): string {
	const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
	if (totalSeconds < 60) {
		return `${totalSeconds}s`;
	}
	const totalMinutes = Math.floor(totalSeconds / 60);
	const seconds = totalSeconds % 60;
	if (totalMinutes < 60) {
		return `${totalMinutes}m ${seconds}s`;
	}
	const hours = Math.floor(totalMinutes / 60);
	const minutes = totalMinutes % 60;
	return `${hours}h ${minutes}m`;
}

export function formatTokenCount(count: number): string {
	if (count < 1000) {
		return String(count);
	}
	const [value, unit] = count < 1_000_000 ? [count / 1000, "k"] : [count / 1_000_000, "M"];
	return `${Number(value.toFixed(1))}${unit}`;
}

export function formatLocalTime(ms: number): string {
	const date = new Date(ms);
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function firstLine(text: string): string {
	return text.split("\n", 1)[0] ?? "";
}

function getArgText(args: Record<string, unknown>, key: string): string | undefined {
	const value = args[key];
	return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

export function callTarget(args: Record<string, unknown>): string {
	for (const key of TARGET_KEYS) {
		const value = getArgText(args, key);
		if (value) {
			return PATH_KEYS.has(key) ? shortenPath(value) : firstLine(value);
		}
	}
	for (const key of Object.keys(args)) {
		const value = getArgText(args, key);
		if (value) {
			return firstLine(value);
		}
	}
	return "";
}

export function ledgerHeader(run: Run, theme: LedgerTheme): string {
	const mark = run.settled ? theme.fg("success", "✓") : theme.fg("accent", "●");
	const callCount = run.calls.length;
	const summary = `(${callCount} ${pluralize(callCount, "call")} · ${run.turns} ${pluralize(run.turns, "turn")})`;
	const parts = [`${mark} ${theme.bold("Tools")} ${theme.fg("muted", summary)}`];
	const countsByTool = new Map<string, number>();
	for (const call of run.calls) {
		countsByTool.set(call.toolName, (countsByTool.get(call.toolName) ?? 0) + 1);
	}
	for (const [toolName, count] of countsByTool) {
		parts.push(`${theme.fg("accent", toolName)} ${theme.fg("muted", `×${count}`)}`);
	}
	const failed = run.calls.filter((call) => call.state.kind === "failed").length;
	const cancelled = run.calls.filter((call) => call.state.kind === "cancelled").length;
	if (failed > 0) {
		parts.push(theme.fg("error", `${failed} failed`));
	}
	if (cancelled > 0) {
		parts.push(theme.fg("warning", `${cancelled} cancelled`));
	}
	return parts.join(theme.fg("muted", " · "));
}

export function currentCall(run: Run): RunCall | undefined {
	for (let index = run.calls.length - 1; index >= 0; index -= 1) {
		const call = run.calls[index];
		if (call && (call.state.kind === "running" || call.state.kind === "pending")) {
			return call;
		}
	}
	return run.calls[run.calls.length - 1];
}

export function liveCallLine(call: RunCall | undefined, theme: LedgerTheme, now: number): string {
	if (!call) {
		return "";
	}
	const target = callTarget(call.args);
	const elapsed = call.state.kind === "running" ? ` · ${formatElapsed(now - call.state.startedAt)}` : "";
	return `${theme.fg("muted", "↳")} ${theme.fg("toolTitle", call.toolName)}${theme.fg("muted", `${target ? ` ${target}` : ""}${elapsed}`)}`;
}

export function receiptLine(run: Run, receipt: AggregateReceiptConfig, theme: LedgerTheme): string {
	const items: string[] = [];
	if (receipt.duration && Number.isFinite(run.startedAt) && Number.isFinite(run.lastActivityAt)) {
		items.push(`took ${formatElapsed(Math.max(0, run.lastActivityAt - run.startedAt))}`);
	}
	if (receipt.tokens && (run.usage.input > 0 || run.usage.output > 0)) {
		items.push(`tok ↑${formatTokenCount(run.usage.input)} ↓${formatTokenCount(run.usage.output)}`);
	}
	if (receipt.cacheReads && run.usage.cacheRead > 0) {
		items.push(`cache read ${formatTokenCount(run.usage.cacheRead)}`);
	}
	if (receipt.localTime && run.lastActivityAt > 0) {
		items.push(`at ${formatLocalTime(run.lastActivityAt)}`);
	}
	return items.length > 0 ? theme.fg("muted", items.join(" · ")) : "";
}

export function renderLedgerLines(
	run: Run,
	receipt: AggregateReceiptConfig,
	theme: LedgerTheme,
	now: number,
): string[] {
	const detail = run.settled ? receiptLine(run, receipt, theme) : liveCallLine(currentCall(run), theme, now);
	return detail ? [ledgerHeader(run, theme), `  ${detail}`] : [ledgerHeader(run, theme)];
}

function truncateVisible(text: string, width: number): string {
	if (width <= 0) {
		return "";
	}
	let visible = 0;
	let result = "";
	let truncated = false;
	const chars = Array.from(text);
	for (let index = 0; index < chars.length; index += 1) {
		const char = chars[index] ?? "";
		if (char === "\x1b" && chars[index + 1] === "[") {
			let end = index + 2;
			while (end < chars.length && chars[end] !== "m") {
				end += 1;
			}
			result += chars.slice(index, end + 1).join("");
			index = end;
			continue;
		}
		if (visible >= width) {
			truncated = true;
			break;
		}
		result += char;
		visible += 1;
	}
	if (!truncated) {
		return result;
	}
	return `${result.slice(0, Math.max(0, result.length - 1))}…`;
}

export function fitLedgerLines(lines: readonly string[], width: number): string[] {
	return lines.map((line) => truncateVisible(line, width));
}
