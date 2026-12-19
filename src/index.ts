import type {
  ExtensionAPI,
  ExtensionCommandContext,
} from "@earendil-works/pi-coding-agent";
import * as piCodingAgent from "@earendil-works/pi-coding-agent";
import {
  loadToolDisplayConfig,
  normalizeToolDisplayConfig,
  saveToolDisplayConfig,
} from "./config-store.js";
import {
  applyCapabilityConfigGuards,
  detectToolDisplayCapabilities,
  type ToolDisplayCapabilities,
} from "./capabilities.js";
import { getRegisteredToolDisplayAdapter, registerToolDisplayOverrides } from "./tool-overrides.js";
import { registerAggregateDisplay } from "./aggregate/transcript-layout.js";
import { buildBashIntentSystemPrompt } from "./bash-intent.js";
import { buildDoctorReport, collectDoctorInfo, type DoctorUiLike } from "./doctor.js";
import { inspectTool } from "./inspector.js";
import { getTextField, isMcpToolCandidate } from "./tool-metadata.js";
import { disposeAll, resetDisposed } from "./disposable.js";
import { registerThinkingLabeling } from "./thinking-label.js";
import registerNativeUserMessageBox from "./user-message-box-native.js";
import {
  BUILT_IN_TOOL_OVERRIDE_NAMES,
  type ToolDisplayConfig,
} from "./types.js";

function ownershipChanged(
  previous: ToolDisplayConfig,
  next: ToolDisplayConfig,
): boolean {
  return BUILT_IN_TOOL_OVERRIDE_NAMES.some(
    (toolName) =>
      previous.registerToolOverrides[toolName] !==
      next.registerToolOverrides[toolName],
  );
}

export default function toolDisplayExtension(pi: ExtensionAPI): void {
  const initial = loadToolDisplayConfig();
  if (!initial.config.enabled) {
    return;
  }

  resetDisposed();

  pi.on("session_shutdown", (event: { reason: string }) => {
    if (event.reason === "reload") {
      disposeAll();
    }
  });

  let config: ToolDisplayConfig = initial.config;
  let pendingLoadError = initial.error;
  let capabilities: ToolDisplayCapabilities = {
    hasMcpTooling: false,
    hasRtkOptimizer: false,
  };

  const refreshCapabilities = (): void => {
    capabilities = detectToolDisplayCapabilities(pi, process.cwd());
  };

  const getConfig = (): ToolDisplayConfig => config;
  const getCapabilities = (): ToolDisplayCapabilities => capabilities;
  const getEffectiveConfig = (): ToolDisplayConfig =>
    applyCapabilityConfigGuards(config, capabilities);

  let aggregateLayout: { sync(): void } | undefined;

  const setConfig = (
    next: ToolDisplayConfig,
    ctx: ExtensionCommandContext,
  ): void => {
    const normalized = normalizeToolDisplayConfig(next);
    const requiresReload = ownershipChanged(config, normalized);
    config = normalized;
    aggregateLayout?.sync();

    const saved = saveToolDisplayConfig(normalized);
    if (!saved.success && saved.error) {
      ctx.ui.notify(saved.error, "error");
    }

    if (requiresReload) {
      ctx.ui.notify(
        "Tool ownership updates apply after /reload.",
        "warning",
      );
    }
  };

  const diffToolDefinition = registerToolDisplayOverrides(pi, getEffectiveConfig);
  aggregateLayout = registerAggregateDisplay(pi, getEffectiveConfig, {
    ToolExecutionComponent: (piCodingAgent as unknown as Record<string, unknown>).ToolExecutionComponent,
    AssistantMessageComponent: (piCodingAgent as unknown as Record<string, unknown>).AssistantMessageComponent,
    diffToolDefinition,
  });
  registerNativeUserMessageBox(pi, getConfig);
  registerThinkingLabeling(pi, getConfig);

  pi.registerCommand("tool-display", {
    description: "Configure tool output rendering (OpenCode-style)",
    handler: async (args, ctx) => {
      const { runToolDisplayCommandHandler } = await import("./config-modal.js");
      await runToolDisplayCommandHandler(args, ctx, {
        getConfig,
        setConfig,
        getCapabilities,
        getDoctorLines: (commandCtx) => {
          refreshCapabilities();
          return buildDoctorReport(
            collectDoctorInfo(
              pi,
              getEffectiveConfig(),
              capabilities,
              commandCtx.ui as unknown as DoctorUiLike,
              process.cwd(),
            ),
          );
        },
        inspectTool: (toolName) => {
          refreshCapabilities();
          let allTools: readonly unknown[] = [];
          try {
            allTools = pi.getAllTools?.() ?? [];
          } catch {
            allTools = [];
          }
          const tool = allTools.find((candidate) => getTextField(candidate, "name") === toolName);
          const toolMeta = tool
            ? {
                registered: true,
                isMcp: isMcpToolCandidate(tool),
                label: getTextField(tool, "label"),
                description: getTextField(tool, "description"),
              }
            : {
                registered: false,
                isMcp: isMcpToolCandidate({ name: toolName }),
              };
          return inspectTool({
            config: getEffectiveConfig(),
            toolName,
            toolMeta,
            adapter: getRegisteredToolDisplayAdapter(toolName),
          });
        },
      });
    },
  });

  pi.on("session_start", async (_event, ctx) => {
    refreshCapabilities();
    if (pendingLoadError) {
      ctx.ui.notify(pendingLoadError, "warning");
      pendingLoadError = undefined;
    }
  });

  pi.on("before_agent_start", async (event) => {
    refreshCapabilities();

    // Opt-in: teach the intent-comment convention so the model supplies it
    // without the user having to ask.
    const systemPrompt = buildBashIntentSystemPrompt(event.systemPrompt, getEffectiveConfig());
    if (systemPrompt === undefined) {
      return;
    }

    return { systemPrompt };
  });
}
