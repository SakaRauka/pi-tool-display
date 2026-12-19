import { resolvePiAgentDir } from "./agent-dir.js";
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
	BUILT_IN_TOOL_OVERRIDE_NAMES,
	BASH_OUTPUT_MODES,
	BASH_INTENT_MODES,
	CUSTOM_TOOL_OUTPUT_MODES,
	CUSTOM_TOOL_OVERRIDE_KINDS,
	DEFAULT_TOOL_DISPLAY_CONFIG,
	type ConfigLoadResult,
	type ConfigSaveResult,
	type CustomToolOverrideConfig,
	DIFF_INDICATOR_MODES,
	DIFF_VIEW_MODES,
	MCP_OUTPUT_MODES,
	CODEMODE_OUTPUT_MODES,
	READ_OUTPUT_MODES,
	SEARCH_OUTPUT_MODES,
	TOOL_CALL_LAYOUTS,
	type ToolDisplayConfig,
	type ToolOverrideOwnership,
} from "./types.js";
import { toRecord } from "./tool-metadata.js";

const CONFIG_DIR = resolvePiAgentDir();
const CONFIG_FILE = join(CONFIG_DIR, "pi-tool-display.json");
const LEGACY_NEXT_CONFIG_FILE = join(CONFIG_DIR, "pi-tool-display-next.json");
// Legacy location from the pre-fork releases, where the config lived inside
// the installed extension directory. Read-only after the one-time import.
const LEGACY_CONFIG_FILE = join(CONFIG_DIR, "extensions", "pi-tool-display", "config.json");
const PROJECT_CONFIG_SEGMENTS = [".pi", "pi-tool-display.json"] as const;

let legacyImportAttempted = false;

export function getToolDisplayProjectConfigPath(cwd: string = process.cwd()): string {
	return join(cwd, ...PROJECT_CONFIG_SEGMENTS);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUnsafeRecordKey(key: string): boolean {
	return key === "__proto__" || key === "constructor" || key === "prototype";
}

function mergeRawConfigs(
	base: Record<string, unknown>,
	override: Record<string, unknown>,
): Record<string, unknown> {
	const merged: Record<string, unknown> = {};
	for (const key of Object.keys(base)) {
		if (!isUnsafeRecordKey(key)) {
			merged[key] = base[key];
		}
	}
	for (const key of Object.keys(override)) {
		if (isUnsafeRecordKey(key)) {
			continue;
		}
		const baseValue = merged[key];
		const overrideValue = override[key];
		merged[key] =
			isPlainRecord(baseValue) && isPlainRecord(overrideValue)
				? mergeRawConfigs(baseValue, overrideValue)
				: overrideValue;
	}
	return merged;
}

function readConfigFile(configFile: string): { raw?: unknown; rawText?: string; error?: string } {
	if (!existsSync(configFile)) {
		return {};
	}
	try {
		const rawText = readFileSync(configFile, "utf-8");
		return { raw: JSON.parse(rawText) as unknown, rawText };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return { error: `Failed to parse ${configFile}: ${message}` };
	}
}

/**
 * Copy a pre-fork config to the new agent-dir location exactly once, so an
 * existing install keeps its settings across the rename. Returns true when a
 * copy happened. Skips when the new file already exists, the legacy file is
 * missing, or the legacy content is not valid JSON (the loader would surface
 * that itself once the user points it at the legacy file).
 */
export function maybeImportLegacyConfig(
	configFile: string = CONFIG_FILE,
	legacyFile: string = LEGACY_CONFIG_FILE,
): boolean {
	try {
		if (existsSync(configFile) || !existsSync(legacyFile)) {
			return false;
		}
		const rawText = readFileSync(legacyFile, "utf-8");
		JSON.parse(rawText);
		mkdirSync(dirname(configFile), { recursive: true });
		copyFileSync(legacyFile, configFile);
		return true;
	} catch {
		// A broken legacy file must not block the new default config path.
		return false;
	}
}

interface LegacyToolDisplayConfigSource extends Partial<ToolDisplayConfig> {
	registerReadToolOverride?: unknown;
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
	if (typeof value !== "number" || Number.isNaN(value)) {
		return fallback;
	}
	const rounded = Math.floor(value);
	if (rounded < min) return min;
	if (rounded > max) return max;
	return rounded;
}

function toBoolean(value: unknown, fallback: boolean): boolean {
	return typeof value === "boolean" ? value : fallback;
}

function toReadOutputMode(value: unknown): ToolDisplayConfig["readOutputMode"] {
	return READ_OUTPUT_MODES.includes(value as ToolDisplayConfig["readOutputMode"])
		? (value as ToolDisplayConfig["readOutputMode"])
		: DEFAULT_TOOL_DISPLAY_CONFIG.readOutputMode;
}

function toSearchOutputMode(value: unknown): ToolDisplayConfig["searchOutputMode"] {
	return SEARCH_OUTPUT_MODES.includes(value as ToolDisplayConfig["searchOutputMode"])
		? (value as ToolDisplayConfig["searchOutputMode"])
		: DEFAULT_TOOL_DISPLAY_CONFIG.searchOutputMode;
}

function toMcpOutputMode(value: unknown): ToolDisplayConfig["mcpOutputMode"] {
	return MCP_OUTPUT_MODES.includes(value as ToolDisplayConfig["mcpOutputMode"])
		? (value as ToolDisplayConfig["mcpOutputMode"])
		: DEFAULT_TOOL_DISPLAY_CONFIG.mcpOutputMode;
}

function toCodemodeOutputMode(value: unknown): ToolDisplayConfig["codemodeOutputMode"] {
	return CODEMODE_OUTPUT_MODES.includes(value as ToolDisplayConfig["codemodeOutputMode"])
		? (value as ToolDisplayConfig["codemodeOutputMode"])
		: DEFAULT_TOOL_DISPLAY_CONFIG.codemodeOutputMode;
}

function toBashOutputMode(value: unknown): ToolDisplayConfig["bashOutputMode"] {
	return BASH_OUTPUT_MODES.includes(value as ToolDisplayConfig["bashOutputMode"])
		? (value as ToolDisplayConfig["bashOutputMode"])
		: DEFAULT_TOOL_DISPLAY_CONFIG.bashOutputMode;
}

function toBashIntentMode(value: unknown): ToolDisplayConfig["bashIntentMode"] {
	return BASH_INTENT_MODES.includes(value as ToolDisplayConfig["bashIntentMode"])
		? (value as ToolDisplayConfig["bashIntentMode"])
		: DEFAULT_TOOL_DISPLAY_CONFIG.bashIntentMode;
}

function toToolCallLayout(value: unknown): ToolDisplayConfig["toolCallLayout"] {
	return TOOL_CALL_LAYOUTS.includes(value as ToolDisplayConfig["toolCallLayout"])
		? (value as ToolDisplayConfig["toolCallLayout"])
		: DEFAULT_TOOL_DISPLAY_CONFIG.toolCallLayout;
}

function toDiffViewMode(value: unknown): ToolDisplayConfig["diffViewMode"] {
	if (value === "stacked") {
		// Backward compatibility with older config naming.
		return "unified";
	}

	return DIFF_VIEW_MODES.includes(value as ToolDisplayConfig["diffViewMode"])
		? (value as ToolDisplayConfig["diffViewMode"])
		: DEFAULT_TOOL_DISPLAY_CONFIG.diffViewMode;
}

function toDiffIndicatorMode(value: unknown): ToolDisplayConfig["diffIndicatorMode"] {
	return DIFF_INDICATOR_MODES.includes(value as ToolDisplayConfig["diffIndicatorMode"])
		? (value as ToolDisplayConfig["diffIndicatorMode"])
		: DEFAULT_TOOL_DISPLAY_CONFIG.diffIndicatorMode;
}

export function cloneCustomToolOverrides(
	overrides: Record<string, CustomToolOverrideConfig>,
): Record<string, CustomToolOverrideConfig> {
	return Object.fromEntries(
		Object.entries(overrides).map(([toolName, override]) => [
			toolName,
			{ ...override },
		]),
	);
}

function cloneDefaultConfig(): ToolDisplayConfig {
	return {
		...DEFAULT_TOOL_DISPLAY_CONFIG,
		registerToolOverrides: { ...DEFAULT_TOOL_DISPLAY_CONFIG.registerToolOverrides },
		customToolOverrides: cloneCustomToolOverrides(DEFAULT_TOOL_DISPLAY_CONFIG.customToolOverrides),
		aggregateReceipt: { ...DEFAULT_TOOL_DISPLAY_CONFIG.aggregateReceipt },
	};
}

let cachedConfigFile: string | undefined;
let cachedProjectConfigFile: string | undefined;
let cachedConfigFingerprint: string | undefined;
let cachedConfigResult: ConfigLoadResult | undefined;

function cloneConfig(config: ToolDisplayConfig): ToolDisplayConfig {
	return normalizeToolDisplayConfig(config);
}

function cloneLoadResult(result: ConfigLoadResult): ConfigLoadResult {
	return {
		...result,
		config: cloneConfig(result.config),
	};
}

function getFileFingerprint(file: string): string {
	try {
		const stats = statSync(file);
		return `${stats.mtimeMs}:${stats.size}`;
	} catch {
		return "missing";
	}
}

function getConfigFingerprint(configFile: string, projectFile?: string): string {
	return `${getFileFingerprint(configFile)}|${projectFile ? getFileFingerprint(projectFile) : "none"}`;
}

function normalizeToolOverrideOwnership(
	rawOverrides: unknown,
	legacyRegisterReadToolOverride: unknown,
): ToolOverrideOwnership {
	const source = toRecord(rawOverrides);
	const defaults = DEFAULT_TOOL_DISPLAY_CONFIG.registerToolOverrides;
	const legacyReadDefault = toBoolean(legacyRegisterReadToolOverride, defaults.read);

	const overrides = { ...defaults };
	for (const toolName of BUILT_IN_TOOL_OVERRIDE_NAMES) {
		const fallback = toolName === "read" ? legacyReadDefault : defaults[toolName];
		overrides[toolName] = toBoolean(source[toolName], fallback);
	}

	return overrides;
}

function isBuiltInToolOverrideName(toolName: string): boolean {
	return (BUILT_IN_TOOL_OVERRIDE_NAMES as readonly string[]).includes(toolName);
}

export function toCustomToolOverrideKind(value: unknown): CustomToolOverrideConfig["kind"] {
	return CUSTOM_TOOL_OVERRIDE_KINDS.includes(value as CustomToolOverrideConfig["kind"])
		? (value as CustomToolOverrideConfig["kind"])
		: "generic";
}

export function toCustomToolOutputMode(value: unknown): CustomToolOverrideConfig["outputMode"] {
	return CUSTOM_TOOL_OUTPUT_MODES.includes(value as CustomToolOverrideConfig["outputMode"])
		? (value as CustomToolOverrideConfig["outputMode"])
		: "summary";
}

export function normalizeCustomToolOverrideEntry(rawEntry: unknown): CustomToolOverrideConfig | undefined {
	if (typeof rawEntry === "boolean") {
		return {
			enabled: rawEntry,
			kind: "generic",
			outputMode: "summary",
		};
	}

	if (!rawEntry || typeof rawEntry !== "object" || Array.isArray(rawEntry)) {
		return undefined;
	}

	const source = toRecord(rawEntry);
	return {
		enabled: toBoolean(source.enabled, true),
		kind: toCustomToolOverrideKind(source.kind),
		outputMode: toCustomToolOutputMode(source.outputMode),
	};
}

function normalizeCustomToolOverrides(rawOverrides: unknown): Record<string, CustomToolOverrideConfig> {
	const source = toRecord(rawOverrides);
	// Prototype-shaping keys are skipped before any assignment: JSON.parse can
	// surface a `__proto__` key as an own property, and assigning it on a plain
	// record would rebind the prototype instead of storing an entry.
	const overrides: Record<string, CustomToolOverrideConfig> = {};

	for (const [rawToolName, rawEntry] of Object.entries(source)) {
		const toolName = rawToolName.trim();
		if (
			!toolName ||
			isBuiltInToolOverrideName(toolName) ||
			toolName === "__proto__" ||
			toolName === "constructor" ||
			toolName === "prototype"
		) {
			continue;
		}

		const normalized = normalizeCustomToolOverrideEntry(rawEntry);
		if (!normalized) {
			continue;
		}

		overrides[toolName] = normalized;
	}

	return overrides;
}

export function normalizeAggregateReceipt(raw: unknown): ToolDisplayConfig["aggregateReceipt"] {
	const source = toRecord(raw);
	const defaults = DEFAULT_TOOL_DISPLAY_CONFIG.aggregateReceipt;
	return {
		duration: toBoolean(source.duration, defaults.duration),
		tokens: toBoolean(source.tokens, defaults.tokens),
		cacheReads: toBoolean(source.cacheReads, defaults.cacheReads),
		localTime: toBoolean(source.localTime, defaults.localTime),
	};
}

export function normalizeToolDisplayConfig(raw: unknown): ToolDisplayConfig {
	const source =
		typeof raw === "object" && raw !== null ? (raw as LegacyToolDisplayConfigSource) : ({} as LegacyToolDisplayConfigSource);

	return {
		enabled: toBoolean(source.enabled, DEFAULT_TOOL_DISPLAY_CONFIG.enabled),
		registerToolOverrides: normalizeToolOverrideOwnership(
			source.registerToolOverrides,
			source.registerReadToolOverride,
		),
		customToolOverrides: normalizeCustomToolOverrides(source.customToolOverrides),
		enableNativeUserMessageBox: toBoolean(
			source.enableNativeUserMessageBox,
			DEFAULT_TOOL_DISPLAY_CONFIG.enableNativeUserMessageBox,
		),
		projectConfig: toBoolean(source.projectConfig, DEFAULT_TOOL_DISPLAY_CONFIG.projectConfig),
		toolCallLayout: toToolCallLayout(source.toolCallLayout),
		aggregateFoldMessages: toBoolean(
			source.aggregateFoldMessages,
			DEFAULT_TOOL_DISPLAY_CONFIG.aggregateFoldMessages,
		),
		aggregateShowDiffs: toBoolean(
			source.aggregateShowDiffs,
			DEFAULT_TOOL_DISPLAY_CONFIG.aggregateShowDiffs,
		),
		aggregateReceipt: normalizeAggregateReceipt(source.aggregateReceipt),
		thinkingLabel: toBoolean(source.thinkingLabel, DEFAULT_TOOL_DISPLAY_CONFIG.thinkingLabel),
		readOutputMode: toReadOutputMode(source.readOutputMode),
		searchOutputMode: toSearchOutputMode(source.searchOutputMode),
		mcpOutputMode: toMcpOutputMode(source.mcpOutputMode),
		codemodeOutputMode: toCodemodeOutputMode(source.codemodeOutputMode),
		previewLines: clampNumber(source.previewLines, 1, 80, DEFAULT_TOOL_DISPLAY_CONFIG.previewLines),
		expandedPreviewMaxLines: clampNumber(
			source.expandedPreviewMaxLines,
			0,
			20_000,
			DEFAULT_TOOL_DISPLAY_CONFIG.expandedPreviewMaxLines,
		),
		bashOutputMode: toBashOutputMode(source.bashOutputMode),
		bashCollapsedLines: clampNumber(source.bashCollapsedLines, 0, 80, DEFAULT_TOOL_DISPLAY_CONFIG.bashCollapsedLines),
		bashCommandCollapsedLines: clampNumber(
			source.bashCommandCollapsedLines,
			0,
			80,
			DEFAULT_TOOL_DISPLAY_CONFIG.bashCommandCollapsedLines,
		),
		bashCommandMaxChars: clampNumber(source.bashCommandMaxChars, 0, 2000, DEFAULT_TOOL_DISPLAY_CONFIG.bashCommandMaxChars),
		bashIntentMode: toBashIntentMode(source.bashIntentMode),
		bashIntentShowCommand: toBoolean(
			source.bashIntentShowCommand,
			DEFAULT_TOOL_DISPLAY_CONFIG.bashIntentShowCommand,
		),
		diffViewMode: toDiffViewMode(source.diffViewMode),
		diffIndicatorMode: toDiffIndicatorMode(source.diffIndicatorMode),
		diffSplitMinWidth: clampNumber(source.diffSplitMinWidth, 70, 240, DEFAULT_TOOL_DISPLAY_CONFIG.diffSplitMinWidth),
		diffCollapsedLines: clampNumber(source.diffCollapsedLines, 4, 240, DEFAULT_TOOL_DISPLAY_CONFIG.diffCollapsedLines),
		diffWordWrap: toBoolean(source.diffWordWrap, DEFAULT_TOOL_DISPLAY_CONFIG.diffWordWrap),
		allowExternalDiffPreviews: toBoolean(
			source.allowExternalDiffPreviews,
			DEFAULT_TOOL_DISPLAY_CONFIG.allowExternalDiffPreviews,
		),
		strictAnsiSanitization: toBoolean(
			source.strictAnsiSanitization,
			DEFAULT_TOOL_DISPLAY_CONFIG.strictAnsiSanitization,
		),
		debug: toBoolean(source.debug, DEFAULT_TOOL_DISPLAY_CONFIG.debug),
		showTruncationHints: toBoolean(source.showTruncationHints, DEFAULT_TOOL_DISPLAY_CONFIG.showTruncationHints),
		showRtkCompactionHints: toBoolean(
			source.showRtkCompactionHints,
			DEFAULT_TOOL_DISPLAY_CONFIG.showRtkCompactionHints,
		),
	};
}

export function loadToolDisplayConfig(
	configFile = CONFIG_FILE,
	cwd: string = process.cwd(),
): ConfigLoadResult {
	const useDefaultConfig = configFile === CONFIG_FILE;
	if (useDefaultConfig && !legacyImportAttempted) {
		legacyImportAttempted = true;
		if (!maybeImportLegacyConfig(CONFIG_FILE, LEGACY_NEXT_CONFIG_FILE)) {
			maybeImportLegacyConfig(CONFIG_FILE, LEGACY_CONFIG_FILE);
		}
	}

	const projectFile = useDefaultConfig ? getToolDisplayProjectConfigPath(cwd) : undefined;
	const fingerprint = getConfigFingerprint(configFile, projectFile);
	if (
		cachedConfigResult &&
		cachedConfigFile === configFile &&
		cachedProjectConfigFile === projectFile &&
		cachedConfigFingerprint === fingerprint
	) {
		return cloneLoadResult(cachedConfigResult);
	}

	const errors: string[] = [];
	const userSource = readConfigFile(configFile);
	if (userSource.error) {
		errors.push(userSource.error);
	}
	const userRaw = userSource.raw;
	const userConfig = normalizeToolDisplayConfig(userRaw ?? {});

	let effectiveRaw: unknown = userRaw ?? {};
	if (projectFile && userConfig.projectConfig) {
		const projectSource = readConfigFile(projectFile);
		if (projectSource.error) {
			errors.push(projectSource.error);
		}
		if (projectSource.raw !== undefined) {
			effectiveRaw = mergeRawConfigs(
				isPlainRecord(userRaw) ? userRaw : {},
				isPlainRecord(projectSource.raw) ? projectSource.raw : {},
			);
		}
	}

	const result: ConfigLoadResult = errors.length > 0
		? { config: normalizeToolDisplayConfig(effectiveRaw), error: errors.join("; ") }
		: { config: normalizeToolDisplayConfig(effectiveRaw) };

	cachedConfigFile = configFile;
	cachedProjectConfigFile = projectFile;
	cachedConfigFingerprint = fingerprint;
	cachedConfigResult = cloneLoadResult(result);
	return result;
}

export function saveToolDisplayConfig(config: ToolDisplayConfig, configFile = CONFIG_FILE): ConfigSaveResult {
	const normalized = normalizeToolDisplayConfig(config);
	const tmpFile = `${configFile}.tmp`;

	try {
		mkdirSync(dirname(configFile), { recursive: true });
		writeFileSync(tmpFile, `${JSON.stringify(normalized, null, 2)}\n`, "utf-8");
		renameSync(tmpFile, configFile);
		cachedConfigFile = undefined;
		cachedProjectConfigFile = undefined;
		cachedConfigFingerprint = undefined;
		cachedConfigResult = undefined;
		return { success: true };
	} catch (error) {
		try {
			if (existsSync(tmpFile)) {
				unlinkSync(tmpFile);
			}
		} catch (cleanupError) {
			// Ignore cleanup errors.
			void cleanupError;
		}
		const message = error instanceof Error ? error.message : String(error);
		return {
			success: false,
			error: `Failed to save ${configFile}: ${message}`,
		};
	}
}

export function getToolDisplayConfigPath(): string {
	return CONFIG_FILE;
}
