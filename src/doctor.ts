import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { resolvePiAgentDir } from "./agent-dir.js";
import { getDebugLogFilePath, redactDebugMessage } from "./debug-logger.js";
import type { ToolDisplayCapabilities } from "./capabilities.js";
import {
	getToolDisplayConfigPath,
	getToolDisplayProjectConfigPath,
} from "./config-store.js";
import { BUILT_IN_TOOL_OVERRIDE_NAMES, type ToolDisplayConfig } from "./types.js";

export interface DoctorConfigFileStatus {
	path: string;
	exists: boolean;
	valid: boolean;
	error?: string;
}

export interface DoctorApiSupport {
	registerToolRenderer: boolean;
	registerMarkdownTransformer: boolean;
	setHiddenThinkingLabel: boolean | undefined;
}

export interface DoctorInfo {
	extensionVersion: string;
	piVersion: string;
	cwd: string;
	userConfig: DoctorConfigFileStatus;
	projectConfig: DoctorConfigFileStatus;
	capabilities: ToolDisplayCapabilities;
	hasCodemode: boolean;
	claimedBuiltIns: readonly string[];
	api: DoctorApiSupport;
	debugLogFile: string;
	recentErrors: readonly string[];
}

interface DoctorPiLike {
	getAllTools?: () => readonly unknown[];
	registerToolRenderer?: unknown;
	registerMarkdownTransformer?: unknown;
}

export interface DoctorUiLike {
	setHiddenThinkingLabel?: unknown;
}

function readPackageVersion(packagePath: string): string {
	try {
		const raw = JSON.parse(readFileSync(packagePath, "utf-8")) as { version?: unknown };
		return typeof raw.version === "string" ? raw.version : "unknown";
	} catch {
		return "unknown";
	}
}

export function detectExtensionVersion(): string {
	return readPackageVersion(join(dirname(fileURLToPath(import.meta.url)), "..", "package.json"));
}

export function detectPiVersion(): string {
	try {
		const require = createRequire(import.meta.url);
		const packagePath = require.resolve("@earendil-works/pi-coding-agent/package.json");
		return readPackageVersion(packagePath);
	} catch {
		return "unknown";
	}
}

export function inspectConfigFile(configFile: string): DoctorConfigFileStatus {
	if (!existsSync(configFile)) {
		return { path: configFile, exists: false, valid: false };
	}
	try {
		JSON.parse(readFileSync(configFile, "utf-8"));
		return { path: configFile, exists: true, valid: true };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return { path: configFile, exists: true, valid: false, error: message };
	}
}

function readRecentDebugErrors(limit = 5): string[] {
	const debugFile = getDebugLogFilePath();
	if (!existsSync(debugFile)) {
		return [];
	}
	try {
		const lines = readFileSync(debugFile, "utf-8")
			.split(/\r?\n/)
			.filter((line) => line.trim().length > 0);
		return lines
			.filter((line) => /\b(error|failed|failure)\b/i.test(line))
			.slice(-limit)
			.map((line) => redactDebugMessage(line));
	} catch {
		return [];
	}
}

export function collectDoctorInfo(
	pi: DoctorPiLike,
	config: ToolDisplayConfig,
	capabilities: ToolDisplayCapabilities,
	ui: DoctorUiLike | undefined,
	cwd: string = process.cwd(),
): DoctorInfo {
	let toolNames: string[] = [];
	try {
		toolNames = (pi.getAllTools?.() ?? [])
			.map((tool) => {
				const record = tool as { name?: unknown };
				return typeof record.name === "string" ? record.name : "";
			})
			.filter((name) => name.length > 0);
	} catch {
		toolNames = [];
	}

	const claimedBuiltIns = BUILT_IN_TOOL_OVERRIDE_NAMES.filter(
		(toolName) => config.registerToolOverrides[toolName],
	);

	return {
		extensionVersion: detectExtensionVersion(),
		piVersion: detectPiVersion(),
		cwd,
		userConfig: inspectConfigFile(getToolDisplayConfigPath()),
		projectConfig: inspectConfigFile(getToolDisplayProjectConfigPath(cwd)),
		capabilities,
		hasCodemode: toolNames.includes("codemode"),
		claimedBuiltIns,
		api: {
			registerToolRenderer: typeof pi.registerToolRenderer === "function",
			registerMarkdownTransformer: typeof pi.registerMarkdownTransformer === "function",
			setHiddenThinkingLabel:
				ui === undefined ? undefined : typeof ui.setHiddenThinkingLabel === "function",
		},
		debugLogFile: getDebugLogFilePath(),
		recentErrors: readRecentDebugErrors(),
	};
}

function formatConfigStatus(label: string, status: DoctorConfigFileStatus): string {
	const state = !status.exists
		? "missing"
		: status.valid
			? "valid"
			: `invalid (${status.error ?? "parse error"})`;
	return `${label}: ${status.path} [${state}]`;
}

function formatYesNo(value: boolean): string {
	return value ? "yes" : "no";
}

export function buildDoctorReport(info: DoctorInfo): string[] {
	const setHidden =
		info.api.setHiddenThinkingLabel === undefined
			? "unknown"
			: formatYesNo(info.api.setHiddenThinkingLabel);
	const claims = info.claimedBuiltIns.length > 0 ? info.claimedBuiltIns.join(", ") : "none";
	const errors = info.recentErrors.length > 0 ? info.recentErrors : ["none"];
	return [
		"pi-tool-display doctor",
		`extension version: ${info.extensionVersion}`,
		`pi version: ${info.piVersion}`,
		`cwd: ${info.cwd}`,
		formatConfigStatus("user config", info.userConfig),
		formatConfigStatus("project config", info.projectConfig),
		`agent dir: ${resolvePiAgentDir()}`,
		`capabilities: mcp=${formatYesNo(info.capabilities.hasMcpTooling)}, rtk=${formatYesNo(info.capabilities.hasRtkOptimizer)}, codemode=${formatYesNo(info.hasCodemode)}`,
		`claimed built-ins: ${claims}`,
		`pi api: registerToolRenderer=${formatYesNo(info.api.registerToolRenderer)}, registerMarkdownTransformer=${formatYesNo(info.api.registerMarkdownTransformer)}, setHiddenThinkingLabel=${setHidden}`,
		`debug log: ${info.debugLogFile}`,
		...errors.map((line, index) => `recent debug error ${index + 1}: ${line}`),
	];
}
