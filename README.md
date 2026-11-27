<div align="center">
  <img src="./assets/logo.svg" alt="Antigravity Context Monitor Logo" width="88" height="88" />
  <h1>Antigravity Context Monitor</h1>
  <p><strong>Real-time native context window monitor for Google Antigravity 2.0 Desktop (MCP Apps)</strong></p>
  <p>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-GPLv3-blue.svg" alt="License: GPL v3" /></a>
    <img src="https://img.shields.io/badge/Node.js-%E2%89%A5%2018-339933.svg" alt="Node.js >= 18" />
    <img src="https://img.shields.io/badge/Protocol-MCP%20Apps-6366f1.svg" alt="MCP Apps" />
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-64748b.svg" alt="Cross-platform" />
  </p>
  <p>
    <strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a>
  </p>
</div>

---

**Antigravity Context Monitor** reads the exact `input_tokens`, `cache_read_tokens`, and `output_tokens` reported by the model in your local Antigravity session logs (`transcript.jsonl`) and visualizes them live inside the **Right Aux Pane** or **Left Sidebar (Global Fullscreen View)**.

Know **when** your context is getting heavy, **what** is filling it up, **whether** your prompt cache just dropped, and **when** to run `/compact` — all 100% locally.

## UI Walkthrough

<p align="center">
  <img src="./assets/preview-dashboard.svg" alt="Antigravity Context Monitor UI Walkthrough" width="100%" />
</p>

1. **Session Picker & Live Polling**: Automatically follows your latest active conversation, or lets you switch to inspect any historical session. Configure polling interval (`2s` / `3s` / `5s` / `10s`) or pause/refresh manually.
2. **True Token Gauge & Target Presets**: Shows exact active token usage against your chosen warning target (`Auto` / `128K` / `200K` / `400K` / `1M`), decoupled from the model's hard window limit, with clear `55%` (warn) and `80%` (compact recommended) markers.
3. **Cache Health & Growth Forecast**: Displays both latest-turn and session-average cache hit rates, alerts you when cache hit rate drops sharply, and estimates how many turns remain before hitting `80%`.
4. **Interactive Per-Turn Sparkline**: Tracks context growth across model turns with `55%` / `80%` reference lines, hover tooltips, and visible drops after `/compact`.
5. **Heaviest Steps & Subagents**: Toggle between **Current Window** (post-`/compact`) and **Full Session** views. Click any file-backed heavy step to open that file directly in Antigravity, or jump into spawned subagents to inspect their token usage.
6. **One-Click Actions**: Attach a structured Markdown diagnostic snapshot to your next chat message, or send `/compact` directly to the conversation.

---

## Key Features

- **Exact Model-Reported Tokens**: No rough character guessing — reads the real token usage recorded in Antigravity's local `transcript.jsonl`.
- **Smart Target Decoupling**: Even on 1M-context models, quality often degrades well before 100%. Use model-matched recommended targets or lock your own (`128K` / `200K` / `400K` / `1M`).
- **Cache Drop Detection**: Spots sudden prompt-cache invalidation so you can catch unexpected cost or latency spikes early.
- **Post-Compact Focus**: Automatically detects `/compact` boundaries so your breakdown and Top 6 heavy steps stay relevant to the active window.
- **Actionable Heavy Steps**: Strips noisy tool timestamps, extracts file paths and command summaries, and lets you click files to open them straight in the side pane.
- **Lightweight & Persistent**: Uses `mtime`/`size` caching on the server and incremental DOM updates in the UI; preferences are persisted in `${PLUGIN_DATA}`.
- **Native Theme Adaptation**: Automatically syncs with Antigravity's light and dark themes and host fonts.

---

## Quick Installation

### Prerequisites

- **Google Antigravity 2.0+** Desktop
- **Node.js ≥ 18**

### Option 1: One-Click Install Script (Recommended)

Clone or download this repository, then run the installer for your OS:

#### Windows (PowerShell)

```powershell
.\install.ps1
```

#### macOS / Linux (Bash)

```bash
chmod +x ./install.sh
./install.sh
```

The script automatically verifies Node.js ≥ 18, copies the plugin into your Antigravity plugins folder (`~/.gemini/config/plugins/context-monitor`), installs dependencies, and builds `dist/app.html`.

### Option 2: Manual Installation

1. Copy this repository to Antigravity's global plugins directory:
   - **Windows**: `%USERPROFILE%\.gemini\config\plugins\context-monitor`
   - **macOS / Linux**: `~/.gemini/config/plugins/context-monitor`
2. Install dependencies and build inside that directory:
   ```bash
   npm ci
   npm run build
   ```
3. No restart required — Antigravity automatically discovers the plugin.

---

## How to Use

### Three Ways to Open

| Entry Point | How to Open | Best For |
| --- | --- | --- |
| **Right Aux Pane** *(Recommended)* | Click **`+`** at the top of the right side pane → select **`Context Monitor`** | Live companion view while chatting |
| **Left Sidebar (Global)** | Click **`Context Monitor`** in the left navigation bar | Adaptive 2-column full dashboard |
| **In-Chat Prompt** | Ask the agent: *"Open Context Monitor"* | Quick on-demand check |

### Everyday Tips

- **Inspecting Historical Chats**: Auto-follow tracks the most recently updated log file. If you switch to an older conversation in the sidebar without sending a new message, pick that conversation manually from the **top dropdown** in Context Monitor.
- **When to Run `/compact`**: Watch the `55%` and `80%` markers and the **"turns to 80%"** forecast. When the badge turns red, click **`Send /compact`** directly from the panel footer.
- **Sharing Context Diagnostics with the Agent**: Click **`Attach Diagnostic Snapshot`** to pass a compact summary of your current token usage and heaviest steps into your next message.
- **Monitoring Subagents**: If your conversation invokes subagents, they appear automatically under the heavy steps section — click any subagent to switch the monitor to its transcript.

---

## How It Works & Privacy

<p align="center">
  <img src="./assets/architecture-flow.svg" alt="Local Architecture and Privacy Flow" width="100%" />
</p>

- **100% Local**: Runs as a local stdio MCP server (`server.mjs`) inside Antigravity. It makes **zero** external network requests and never uploads your logs.
- **Read-Only Log Parsing**: Only reads `~/.gemini/antigravity/brain/<conversation-id>/.system_generated/logs/transcript.jsonl` with a streaming-safe parser that tolerates partially written lines during active generation.
- **Local Preferences**: Polling interval, warning threshold, and scope mode are saved locally to `${PLUGIN_DATA}/preferences.json`.

---

## FAQ

<details>
<summary><strong>Why didn't the panel switch when I clicked an older conversation?</strong></summary>

Auto mode follows the conversation whose `transcript.jsonl` was most recently written. Viewing an older conversation does not modify its log file, so select it manually from the dropdown at the top of the Context Monitor panel.
</details>

<details>
<summary><strong>I don't see "Context Monitor" in the "+" menu.</strong></summary>

1. Confirm the plugin files exist in `~/.gemini/config/plugins/context-monitor` (or `%USERPROFILE%\.gemini\config\plugins\context-monitor` on Windows).
2. Confirm `dist/app.html` was generated by running `npm run build` in that folder.
3. Verify `node -v` outputs `v18.0.0` or higher in your system `PATH`.
</details>

<details>
<summary><strong>Why is the default warning target lower than my model's 1M limit?</strong></summary>

Large context models often experience higher latency, cost, and attention degradation long before reaching their hard maximum. Context Monitor defaults to a model-matched recommended budget, and you can switch to `128K`, `200K`, `400K`, or `1M` anytime.
</details>

---

## Development & Testing

```bash
npm ci          # Install locked dependencies
npm run check   # Syntax check all server/analyzer/prefs modules
npm run build   # Bundle src/app.js + styles into single-file dist/app.html
npm test        # Run unit tests and MCP stdio integration tests
```

### Project Layout

- [`server.mjs`](./server.mjs) — Local MCP stdio server (`open_context_monitor`, `get_context_snapshot`, `save_preferences`)
- [`src/analyzer.mjs`](./src/analyzer.mjs) — `mtime`/`size`-cached `transcript.jsonl` parser, cache-drop & compaction detector
- [`src/prefs.mjs`](./src/prefs.mjs) — User preference validation & `${PLUGIN_DATA}` persistence
- [`src/app.js`](./src/app.js) — Panel UI logic, interactive SVG sparkline, host theme sync
- [`build.mjs`](./build.mjs) — Single-file HTML + CSS bundler powered by `esbuild`
- [`test/`](./test/) — `node:test` unit & stdio integration suite
- [`plugin.json`](./plugin.json) / [`mcp_config.json`](./mcp_config.json) — Antigravity plugin & MCP server manifests

---

## License

This project is licensed under the **GNU General Public License v3.0 (GPL-3.0)** — see the [LICENSE](./LICENSE) file for details.
