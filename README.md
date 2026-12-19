<div align="center">

# pi-tool-display

Compact, OpenCode-style tool rendering for the [Pi coding agent](https://github.com/mariozechner/pi). Leia fork of [noctrex/pi-tool-display-next](https://github.com/noctrex/pi-tool-display-next) 0.9.0, which rebuilt [MasuRii/pi-tool-display](https://github.com/MasuRii/pi-tool-display) for Pi >= 1.0 on the official `pi.registerToolRenderer` API.

[![License](https://img.shields.io/github/license/SakaRauka/pi-tool-display?style=for-the-badge)](LICENSE)
[![Platform](https://img.shields.io/badge/Platform-macOS%20%7C%20Linux%20%7C%20Windows-blue?style=for-the-badge)](https://github.com/SakaRauka/pi-tool-display)
[![Tests](https://img.shields.io/badge/tests-870%20passing-brightgreen?style=for-the-badge)](https://github.com/SakaRauka/pi-tool-display/actions)
[![Pi](https://img.shields.io/badge/Pi-1.10.0-blueviolet?style=for-the-badge)](https://github.com/mariozechner/pi)
[![Release](https://img.shields.io/badge/release-1.0.1-orange?style=for-the-badge)](https://github.com/SakaRauka/pi-tool-display/releases)

</div>

## Layouts

Illustrative layout demos (not live captures):

| Individual (default) | Aggregate (ledger) | Review preset |
|---|---|---|
| ![individual](docs/shots/individual.svg) | ![aggregate](docs/shots/aggregate.svg) | ![review](docs/shots/review.svg) |

## Install

From git (works today):

```bash
pi install /path/to/pi-tool-display
```

For local development:

```bash
pi --extension /path/to/pi-tool-display/index.ts
```

Not published to npm yet. Do not confuse the local package name with the unmaintained upstream `npm:pi-tool-display` 0.5.0 for Pi 0.8x.

> Upstream's README and releases describe the old tool. Any text that mentions tool wrapping, decoration, ownership discovery, or the bare `pi-tool-display` package name applies to the old tool only, not this fork.

## What it does

- Claims the built-in tools (`read`, `grep`, `find`, `ls`, `bash`, `edit`, `write`) for rendering; unclaimed tools fall through to `next()` untouched, so other renderer extensions keep working
- MCP-aware rendering, including tools that register late or reappear on resume
- Adaptive edit/write diffs: split or unified layout, syntax highlighting, narrow-width clamping, streaming `pending edit` / `pending overwrite` / `pending create` previews, `LINE#HASH` gutter labels
- Collapsed codemode rows (status + call count), expandable
- Bash output modes, `# intent:` comment headers, command truncation, row-bounded command lines
- Aggregate tool-call layout: run ledger, receipt, fold messages, edit/write diffs, Ctrl+O expansion
- Review preset for compact diff-focused review sessions
- Opt-in thinking labels; bordered native user message box
- `/tool-display` tabbed settings modal, four presets, adapter API for other extensions

## Usage

```text
/tool-display                  # open the settings modal
/tool-display show             # print the effective config summary
/tool-display reset            # back to the opencode preset
/tool-display preset <name>    # opencode | balanced | verbose | review
/tool-display layout <name>    # individual | aggregate
/tool-display inspect <tool>   # explain which resolver branch claims a tool
/tool-display export [path]    # write the effective JSON config for a bug report
/tool-display doctor           # config paths, capabilities, API support, debug errors
```

The modal has `Overview`, `Tools`, `Output`, `Diff`, `Bash`, `Advanced`, and `About` tabs with a live preview on Overview. Keys: `↑↓` move, `Space/Enter/←→` change, `Tab/Shift+Tab` switch tabs, `p` cycle preset, `r` reset current tab, `s` save, `?` help, `/` toggle advanced details, `Esc` close.

Modal controls cover every setting: the extension master switch, per-tool claim toggles, all output modes, preview and line budgets, bash intent and command truncation, diff layout, width, collapsing and wrapping, aggregate layout/receipt toggles, security toggles (`strictAnsiSanitization`, `allowExternalDiffPreviews`), thinking label, user message box, truncation hints, project config, and debug logging. Only `customToolOverrides` stays a manual JSON edit because it maps arbitrary tool names. MCP and RTK controls only appear when the environment supports them. Presets switch the profile fields they define; other settings survive a preset change, and `reset` restores factory defaults.

## Presets

| Preset | Read | Search | MCP | Bash | Layout | Preview lines | Bash lines |
|--------|------|--------|-----|------|--------|---------------|------------|
| `opencode` (default) | hidden | hidden | hidden | collapsed | individual | 8 | 10 |
| `balanced` | summary | count | summary | line count | individual | 8 | 10 |
| `verbose` | preview | preview | preview | preview | individual | 12 | 20 |
| `review` | hidden | count | summary | summary | aggregate + fold + diffs | 8 | 10 |

## Configuration

Stored at `<agent-dir>/pi-tool-display.json` (respects `PI_CODING_AGENT_DIR`). Legacy `pi-tool-display-next.json` and pre-fork `extensions/pi-tool-display/config.json` are imported once and left in place. Project overrides can be placed in `<cwd>/.pi/pi-tool-display.json`; project settings override user settings when `projectConfig` is enabled. Starter template: `config/config.example.json`. Changes apply after `/reload`.

| Option | Default | Notes |
|--------|---------|-------|
| `enabled` | `true` | `false` exits the extension at load entirely |
| `registerToolOverrides` | all `true` | Per built-in rendering claims: `read`, `grep`, `find`, `ls`, `bash`, `edit`, `write` |
| `customToolOverrides` | `{}` | Opt-in rendering for named non-built-in tools |
| `enableNativeUserMessageBox` | `true` | Bordered user prompt box |
| `projectConfig` | `true` | Read `<cwd>/.pi/pi-tool-display.json` and let it override user settings |
| `toolCallLayout` | `individual` | `individual` or `aggregate` ledger layout |
| `aggregateFoldMessages` | `false` | In aggregate layout, hide intermediate assistant messages with tool calls |
| `aggregateShowDiffs` | `true` | Keep edit/write diffs visible while aggregate ledger counts them |
| `aggregateReceipt` | all `true` | Aggregate receipt fields (`duration`, `tokens`, `cacheReads`, `localTime`) |
| `aggregateReceipt.duration` | `true` | Show run duration in the aggregate receipt |
| `aggregateReceipt.tokens` | `true` | Show input/output token counts in the aggregate receipt |
| `aggregateReceipt.cacheReads` | `true` | Show prompt cache reads in the aggregate receipt |
| `aggregateReceipt.localTime` | `true` | Show local completion time in the aggregate receipt |
| `thinkingLabel` | `false` | Label thinking blocks; sets Pi's collapsed thinking label |
| `readOutputMode` | `hidden` | `hidden` / `summary` / `preview` |
| `searchOutputMode` | `hidden` | `hidden` / `count` / `preview` for grep, find, ls |
| `mcpOutputMode` | `hidden` | `hidden` / `summary` / `preview` |
| `codemodeOutputMode` | `calls` | `calls` (collapsed status + call count) / `summary` / `preview` |
| `previewLines` | `8` | Collapsed preview line budget |
| `expandedPreviewMaxLines` | `4000` | Cap when fully expanded |
| `bashOutputMode` | `opencode` | `opencode` (collapse) / `summary` (line count) / `preview` |
| `bashCollapsedLines` | `10` | Collapsed bash lines in opencode mode |
| `bashCommandCollapsedLines` | `3` | Max rendered bash command rows while collapsed (`0` = unlimited; Ctrl+O expands) |
| `bashCommandMaxChars` | `0` | Truncate displayed bash commands (`0` = off) |
| `bashIntentMode` | `off` | `off` / `render` (intent header) / `render-and-instruct` (header + system prompt note) |
| `bashIntentShowCommand` | `false` | Show the raw command under the intent header |
| `diffViewMode` | `auto` | `auto` / `split` / `unified` |
| `diffIndicatorMode` | `bars` | `bars` / `classic` / `none` |
| `diffSplitMinWidth` | `120` | Min width before `auto` prefers split diffs |
| `diffCollapsedLines` | `24` | Diff lines shown before collapsing |
| `diffWordWrap` | `true` | Wrap long diff lines |
| `allowExternalDiffPreviews` | `false` | Pending previews for paths outside the workspace |
| `strictAnsiSanitization` | `false` | Strip every escape sequence and control byte from untrusted tool content (`true` loses colors that external programs add; matches stock Pi hygiene) |
| `showTruncationHints` | `true` | Truncation indicators on compacted output |
| `showRtkCompactionHints` | `false` | RTK hints when RTK is detected |
| `debug` | `false` | Append diagnostics to `debug/debug.log` in the install directory (1 MB cap, secret-shaped tokens redacted) |

Opt in a noisy tool from another extension:

```json
{
  "customToolOverrides": {
    "custom_mcp_gateway": { "enabled": true, "kind": "mcp", "outputMode": "preview" }
  }
}
```

Entries take `enabled` (default `true`), `kind` (`generic` or `mcp`), and `outputMode` (`hidden`, `summary`, `preview`). Resolution happens at render time, so registration order does not matter.

## Migration and config precedence

- Effective config is loaded in this order: user config `<agent-dir>/pi-tool-display.json`, then project config `<cwd>/.pi/pi-tool-display.json` when `projectConfig` is on. Project keys override matching user keys; sibling keys from the user config are preserved.
- If the new user config is absent, legacy files are imported once, in priority order: `<agent-dir>/pi-tool-display-next.json` (noctrex 0.9.0), then `<agent-dir>/extensions/pi-tool-display/config.json` (MasuRii 0.5.0). The legacy file is copied to the new path and left in place.
- A broken legacy or project JSON file never blocks startup: defaults plus valid settings remain active and `/tool-display doctor` reports the parse error with the exact path.
- `/tool-display export [path]` writes the effective normalized config; `/tool-display inspect <tool>` explains why a tool is claimed; `/tool-display doctor` prints paths, versions, capabilities, API support and recent redacted debug errors.

## Architecture

- **Resolver first:** `src/tool-overrides.ts` answers `pi.registerToolRenderer` lookups at render time. Priority is custom override, consumer adapter, external built-in claim, built-in claim, codemode, MCP heuristic, then `next()`. Registration order does not matter.
- **Pure rendering helpers:** `src/ansi-utils.ts`, `src/render-utils.ts`, `src/wrapped-preview.ts`, `src/diff-renderer.ts` and `src/aggregate/ledger-view.ts` format lines without mutating Pi tool objects.
- **Aggregate layout:** `src/aggregate/runs.ts` is the pure `RunLedger`; `src/aggregate/ledger-view.ts` renders headers/live lines/receipts; `src/aggregate/transcript-layout.ts` is the only module that patches `ToolExecutionComponent`/`AssistantMessageComponent` prototypes, behind feature detection with automatic individual-layout fallback and `session_shutdown`/config-change restoration.
- **Config:** `src/config-store.ts` normalizes, migrates and merges user/project config; `src/presets.ts` holds the four presets; `src/commands` logic lives in `src/config-modal.ts` and the tabbed modal in `src/settings-inspector-modal.ts`.
- **Rendering safety:** untrusted tool text passes through the vendored ANSI sanitizer; OSC 8 links are https-only; debug logs are capped and secret-redacted.
- **Extensions API:** `tool-display-api-consumer.js` exposes `decorateToolForDisplay`, `decorateMcpToolForDisplay` and `claimBuiltInToolDisplay`.

## Adapter API (for extension authors)

```ts
import { decorateToolForDisplay } from "pi-tool-display/tool-display-api-consumer";

decorateToolForDisplay(tool, { kind: "generic" });
```

Registers a render adapter under the tool's name and returns the tool unchanged. Pi renders it through this extension's resolver regardless of load order, and `outputSchema` plus structured results pass through untouched. `kind` is one of `"read"`, `"edit"`, `"mcp"`, `"search"`, `"generic"`. A `search` adapter accepts `searchUnit` / `searchUnitPlural` (defaults `match` / `matches`). Another extension that owns a built-in tool can call `claimBuiltInToolDisplay(toolName, owner)` so this extension defers that tool to `next()`.

## Troubleshooting

- Run `/tool-display doctor` first: it prints user/project config paths and validity, Pi/extension versions, MCP/RTK/codemode capability detection, registered API support and recent redacted debug errors.
- Settings not applying: check `/tool-display show`, verify the JSON parses, run `/tool-display inspect <tool>` to see which resolver branch wins, then `/reload` if tool ownership changed.
- Another renderer extension fights over a built-in tool: set its `registerToolOverrides` entry to `false`, or call `claimBuiltInToolDisplay(toolName, owner)` from the owning extension, then `/reload`.
- Unknown extension tool renders raw: add its name to `customToolOverrides` (`"kind": "generic"`, or `"mcp"` for MCP-style arguments), or register a search adapter with `kind: "search"`.
- Aggregate layout does not appear: confirm `toolCallLayout` is `aggregate`; if Pi's transcript classes are missing, the extension logs one fallback warning to the debug log and stays in individual layout.
- Thinking labels look wrong on an old session: run `/reload`; labels are render-time only, and the context cleanup strips stored labels without touching signed thinking blocks.
- Attach `/tool-display export` output and `debug/debug.log` (with `debug: true`) when reporting a rendering bug.

## Development

```bash
npm install
npm run check    # typecheck + full test suite
bash tests/e2e/aggregate-layout.e2e.sh
bash tests/e2e/review-preset.e2e.sh
```

## Provenance and credits

- Original: [MasuRii/pi-tool-display](https://github.com/MasuRii/pi-tool-display) 0.5.0
- Base for this fork: [noctrex/pi-tool-display-next](https://github.com/noctrex/pi-tool-display-next) 0.9.0 (MIT)
- This fork: Leia `pi-tool-display`, preserving MIT license and original copyright.

Also by the upstream author: [pi-image-tools](https://github.com/MasuRii/pi-image-tools), [pi-hide-messages](https://github.com/MasuRii/pi-hide-messages), [pi-startup-redraw-fix](https://github.com/MasuRii/pi-startup-redraw-fix), [pi-permission-system](https://github.com/MasuRii/pi-permission-system).

MIT - [LICENSE](LICENSE).
