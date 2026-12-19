import { getClaimedBuiltInOwner, getRegisteredToolDisplayAdapter, type ToolDisplayAdapter } from "./tool-overrides.js";
import { BUILT_IN_TOOL_OVERRIDE_NAMES, type BuiltInToolOverrideName, type ToolDisplayConfig } from "./types.js";

export interface InspectToolMeta {
	registered: boolean;
	isMcp: boolean;
	label?: string;
	description?: string;
}

export interface InspectToolInput {
	config: ToolDisplayConfig;
	toolName: string;
	toolMeta?: InspectToolMeta;
	externalOwner?: string;
	adapter?: ToolDisplayAdapter;
	isMcpByName?: boolean;
}

function isBuiltInToolName(toolName: string): toolName is BuiltInToolOverrideName {
	return (BUILT_IN_TOOL_OVERRIDE_NAMES as readonly string[]).includes(toolName);
}

function sourceLabel(toolName: string, toolMeta?: InspectToolMeta): string {
	if (isBuiltInToolName(toolName)) {
		return "built-in";
	}
	if (toolMeta?.isMcp) {
		return "MCP";
	}
	if (toolMeta?.registered) {
		return "extension";
	}
	return "unknown";
}

function builtInSettings(config: ToolDisplayConfig, toolName: BuiltInToolOverrideName): string[] {
	if (toolName === "read") {
		return [
			`readOutputMode=${config.readOutputMode}`,
			`previewLines=${config.previewLines}`,
			`expandedPreviewMaxLines=${config.expandedPreviewMaxLines}`,
		];
	}
	if (toolName === "grep" || toolName === "find" || toolName === "ls") {
		return [
			`searchOutputMode=${config.searchOutputMode}`,
			`previewLines=${config.previewLines}`,
			`expandedPreviewMaxLines=${config.expandedPreviewMaxLines}`,
		];
	}
	if (toolName === "bash") {
		return [
			`bashOutputMode=${config.bashOutputMode}`,
			`bashCollapsedLines=${config.bashCollapsedLines}`,
			`bashCommandCollapsedLines=${config.bashCommandCollapsedLines}`,
			`bashCommandMaxChars=${config.bashCommandMaxChars}`,
			`bashIntentMode=${config.bashIntentMode}`,
		];
	}
	return [
		`diffViewMode=${config.diffViewMode}`,
		`diffIndicatorMode=${config.diffIndicatorMode}`,
		`diffSplitMinWidth=${config.diffSplitMinWidth}`,
		`diffCollapsedLines=${config.diffCollapsedLines}`,
		`diffWordWrap=${config.diffWordWrap}`,
		`allowExternalDiffPreviews=${config.allowExternalDiffPreviews}`,
	];
}

export function inspectTool(input: InspectToolInput): string[] {
	const { config, toolName } = input;
	const externalOwner = input.externalOwner ?? getClaimedBuiltInOwner(toolName);
	const adapter = input.adapter ?? getRegisteredToolDisplayAdapter(toolName);
	const customOverride = config.customToolOverrides[toolName];
	const toolMeta = input.toolMeta;
	const mcpByName = input.isMcpByName ?? false;
	const lines: string[] = [
		`tool: ${toolName}`,
		`source: ${sourceLabel(toolName, toolMeta)}${toolMeta?.registered ? " (registered)" : " (not registered yet)"}`,
	];
	if (toolMeta?.label) {
		lines.push(`label: ${toolMeta.label}`);
	}

	let reason: string;
	let settings: string[];

	if (externalOwner) {
		reason = `next() — built-in claimed by another extension (${externalOwner})`;
		settings = [`registerToolOverrides.${toolName}=${isBuiltInToolName(toolName) ? (config.registerToolOverrides[toolName] ? "on" : "off") : "n/a"}`];
	} else if (customOverride?.enabled) {
		reason = `custom override (kind=${customOverride.kind}, outputMode=${customOverride.outputMode})`;
		settings = [`customToolOverrides.${toolName}.enabled=on`];
	} else if (adapter) {
		reason = `adapter (kind=${adapter.kind ?? "auto"})`;
		if (adapter.kind === "search") {
			settings = [`searchOutputMode=${config.searchOutputMode}`, `searchUnit=${adapter.searchUnit ?? "match"}`];
		} else if (adapter.kind === "read") {
			settings = [`readOutputMode=${config.readOutputMode}`, `previewLines=${config.previewLines}`];
		} else if (adapter.kind === "mcp") {
			settings = [`mcpOutputMode=${config.mcpOutputMode}`, `previewLines=${config.previewLines}`];
		} else if (adapter.kind === "edit") {
			settings = [`diffViewMode=${config.diffViewMode}`, `diffCollapsedLines=${config.diffCollapsedLines}`];
		} else {
			settings = [`mcpOutputMode=${config.mcpOutputMode}`, `previewLines=${config.previewLines}`];
		}
	} else if (isBuiltInToolName(toolName) && config.registerToolOverrides[toolName]) {
		reason = "built-in claim";
		settings = builtInSettings(config, toolName);
	} else if (toolName === "codemode") {
		reason = "codemode";
		settings = [`codemodeOutputMode=${config.codemodeOutputMode}`, `previewLines=${config.previewLines}`];
	} else if (toolMeta?.isMcp || mcpByName) {
		reason = "MCP heuristic";
		settings = [`mcpOutputMode=${config.mcpOutputMode}`, `previewLines=${config.previewLines}`];
	} else {
		reason = "next() — no claim from this extension";
		settings = [isBuiltInToolName(toolName) ? `registerToolOverrides.${toolName}=off` : "none"];
	}

	lines.push(`resolved by: ${reason}`);
	lines.push(`settings affecting this tool: ${settings.join(", ")}`);
	if (customOverride && !customOverride.enabled) {
		lines.push(`note: customToolOverrides.${toolName} exists but is disabled`);
	}
	return lines;
}
