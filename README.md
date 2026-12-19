<div align="center">

# pi-tool-display

Compact, OpenCode-style tool rendering for the [Pi coding agent](https://github.com/mariozechner/pi). Leia fork of [noctrex/pi-tool-display-next](https://github.com/noctrex/pi-tool-display-next) 0.9.0, which rebuilt [MasuRii/pi-tool-display](https://github.com/MasuRii/pi-tool-display) for Pi >= 1.0 on the official `pi.registerToolRenderer` API.

[![License](https://img.shields.io/badge/License-MIT-green?style=for-the-badge)](LICENSE)
[![Platform](https://img.shields.io/badge/Platform-macOS%20%7C%20Linux%20%7C%20Windows-blue?style=for-the-badge)]()

</div>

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
- Bash output modes, `# intent:` comment headers, command truncation
- Opt-in thinking labels; bordered native user message box
- `/tool-display` settings modal, three presets, adapter API for other extensions

## Usage

```text
/tool-display                  # open the settings modal
/tool-display show             # print the effective config summary
/tool-display reset            # back to the opencode preset
/tool-display preset <name>    # opencode | balanced | verbose
/tool-display layout <name>    # individual | aggregate (individual is the current renderer)
/tool-display inspect <tool>   # explain which resolver branch claims a tool
/tool-display export [path]    # write the effective JSON config for a bug report
/tool-display doctor           # config paths, capabilities, API support, debug errors
```

The modal has `Overview`, `Tools`, `Output`, `Diff`, `Bash`, `Advanced`, and `About` tabs with a live preview on Overview. Keys: `↑↓` move, `Space/Enter/←→` change, `Tab/Shift+Tab` switch tabs, `p` cycle preset, `r` reset current tab, `s` save, `?` help, `/` toggle advanced details, `Esc` close.

Modal controls cover every setting: the extension master switch, per-tool claim toggles, all output modes, preview and line budgets, bash intent and command truncation, diff layout, width, collapsing and wrapping, security toggles (`strictAnsiSanitization`, `allowExternalDiffPreviews`), thinking label, user message box, truncation hints, and debug logging. Only `customToolOverrides` stays a manual JSON edit because it maps arbitrary tool names. MCP and RTK controls only appear when the environment supports them. Presets switch the verbosity profile only; every other setting survives a preset change, and `reset` restores factory defaults.

## Presets

| Preset | Read | Search | MCP | Bash | Preview lines | Bash lines |
|--------|------|--------|-----|------|---------------|------------|
| `opencode` (default) | hidden | hidden | hidden | collapsed | 8 | 10 |
| `balanced` | summary | count | summary | line count | 8 | 10 |
| `verbose` | preview | preview | preview | preview | 12 | 20 |

## Configuration

Stored at `<agent-dir>/pi-tool-display.json` (respects `PI_CODING_AGENT_DIR`). Legacy `pi-tool-display-next.json` and pre-fork `extensions/pi-tool-display/config.json` are imported once and left in place. Project overrides can be placed in `<cwd>/.pi/pi-tool-display.json`; project settings override user settings when `projectConfig` is enabled. Starter template: `config/config.example.json`. Changes apply after `/reload`.

| Option | Default | Notes |
|--------|---------|-------|
| `enabled` | `true` | `false` exits the extension at load entirely |
| `registerToolOverrides` | all `true` | Per built-in tool rendering claims |
| `customToolOverrides` | `{}` | Opt-in rendering for named non-built-in tools |
| `enableNativeUserMessageBox` | `true` | Bordered user prompt box |
| `projectConfig` | `true` | Read `<cwd>/.pi/pi-tool-display.json` and let it override user settings |
| `toolCallLayout` | `individual` | `individual` or `aggregate` ledger layout |
| `aggregateFoldMessages` | `false` | In aggregate layout, hide intermediate assistant messages with tool calls |
| `aggregateShowDiffs` | `true` | Keep edit/write diffs visible while aggregate ledger counts them |
| `aggregateReceipt` | all `true` | Aggregate receipt fields: `duration`, `tokens`, `cacheReads`, `localTime` |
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
| `showTruncationHints` | `false` | Truncation indicators on compacted output |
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

## Adapter API (for extension authors)

```ts
import { decorateToolForDisplay } from "pi-tool-display/tool-display-api-consumer";

decorateToolForDisplay(tool, { kind: "generic" });
```

Registers a render adapter under the tool's name and returns the tool unchanged. Pi renders it through this extension's resolver regardless of load order, and `outputSchema` plus structured results pass through untouched. `kind` is one of `"read"`, `"edit"`, `"mcp"`, `"search"`, `"generic"`. A `search` adapter accepts `searchUnit` / `searchUnitPlural` (defaults `match` / `matches`). Another extension that owns a built-in tool can call `claimBuiltInToolDisplay(toolName, owner)` so this extension defers that tool to `next()`.

## Troubleshooting

- Another renderer extension fights over a built-in tool: set its `registerToolOverrides` entry to `false`, then `/reload`
- Settings not applying: check the JSON parses, run `/reload`, then `/tool-display show`
- Unknown extension tool renders raw: add its name to `customToolOverrides` (`"kind": "generic"`, or `"mcp"` for MCP-style arguments)

## Development

```bash
npm install
npm run check    # typecheck + full test suite
```

## Provenance and credits

- Original: [MasuRii/pi-tool-display](https://github.com/MasuRii/pi-tool-display) 0.5.0
- Base for this fork: [noctrex/pi-tool-display-next](https://github.com/noctrex/pi-tool-display-next) 0.9.0 (MIT)
- This fork: Leia `pi-tool-display`, preserving MIT license and original copyright.

Also by the upstream author: [pi-image-tools](https://github.com/MasuRii/pi-image-tools), [pi-hide-messages](https://github.com/MasuRii/pi-hide-messages), [pi-startup-redraw-fix](https://github.com/MasuRii/pi-startup-redraw-fix), [pi-permission-system](https://github.com/MasuRii/pi-permission-system).

MIT - [LICENSE](LICENSE).
