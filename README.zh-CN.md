<div align="center">
  <img src="./assets/logo.svg" alt="Antigravity Context Monitor Logo" width="88" height="88" />
  <h1>Antigravity Context Monitor</h1>
  <p><strong>Google Antigravity 2.0 桌面端原生实时上下文监控面板（基于 MCP Apps 协议）</strong></p>
  <p>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-GPLv3-blue.svg" alt="License: GPL v3" /></a>
    <img src="https://img.shields.io/badge/Node.js-%E2%89%A5%2018-339933.svg" alt="Node.js >= 18" />
    <img src="https://img.shields.io/badge/Protocol-MCP%20Apps-6366f1.svg" alt="MCP Apps" />
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-64748b.svg" alt="跨平台支持" />
  </p>
  <p>
    <a href="./README.md">English</a> · <strong>简体中文</strong>
  </p>
</div>

---

**Antigravity Context Monitor** 直接读取本地会话日志（`transcript.jsonl`）中模型真实返回的 `input_tokens`、`cache_read_tokens` 和 `output_tokens`，在 Antigravity 桌面端的 **右侧辅助面板（Aux Pane）** 或 **左侧导航栏（Global 全屏双栏）** 中实时可视化呈现。

让你随时掌握：**当前上下文占用了多少**、**哪些工具输出最占空间**、**缓存命中率是否突然骤降**，以及**什么时候应该执行 `/compact`** —— 全程 100% 本地运行，零云端上传。

## 界面导览

<p align="center">
  <img src="./assets/preview-dashboard.svg" alt="Antigravity Context Monitor 界面导览" width="100%" />
</p>

1. **会话切换与实时轮询栏**：默认自动跟随当前最新活跃会话，也可下拉手动切换查看任意历史会话；支持自定义轮询频率（`2s` / `3s` / `5s` / `10s`）、暂停自动刷新或手动立即刷新。
2. **真实上下文水位与阈值切换**：精确展示模型真实活跃 Token 数，将推荐警戒线与模型硬上限解耦，自带 `55%`（偏高提醒）与 `80%`（建议压缩）刻度线，支持一键切换并持久化 `推荐` / `128K` / `200K` / `400K` / `1M` 参考阈值。
3. **缓存健康度与增速预测卡**：同时显示最新一轮与整场会话的平均缓存命中率，命中率骤降时主动告警；结合近期每轮平均增量，自动估算触达 `80%` 警戒线的剩余轮次。
4. **交互式逐轮增长趋势图**：清晰绘制每轮模型调用的上下文变化曲线与 `55%` / `80%` 参考线，支持悬停查看单轮详情，直观呈现 `/compact` 压缩前后的水位回落。
5. **压缩前后双视角、Top 6 重型步骤与子代理**：自动识别 `/compact` 边界，支持在**当前窗口**与**全会话历史**之间一键切换；点击带文件路径的重型步骤可直接在 Antigravity 中打开对应文件；自动关联展示当前会话派生的 Subagent 消耗并支持一键跳转监控。
6. **一键操作栏**：支持将结构化的上下文诊断快照一键附带到下一条对话消息中，或直接向对话发送 `/compact` 触发压缩。

---

## 核心特性

- **真实 API Token 数据**：不靠字符数粗略估算，直接读取 Antigravity 本地日志记录的真实 `input_tokens` / `cache_read_tokens` / `output_tokens`。
- **阈值与模型硬上限解耦**：即使是 1M 上下文窗口的模型，在达到上限前也会出现注意力稀释与响应变慢；面板自动匹配推荐警戒阈值，也可按需锁定自定义阈值。
- **缓存骤降告警**：实时监测 Prompt Cache 命中率异常下跌，帮你第一时间发现缓存失效导致的耗时或费用飙升。
- **聚焦压缩后当前窗口**：准确识别 `/compact` 压缩点，默认只统计当前有效窗口内的占比与 Top 6 重型步骤，避免历史内容干扰判断。
- **可行动的重型步骤**：自动剥离工具日志前置时间戳、提取读写文件名与命令摘要，点击文件名即可直接定位并打开文件。
- **低开销且偏好持久化**：服务端基于 `mtime`/`size` 缓存解析结果，前端数据无变化时仅增量刷新状态栏、不打断下拉交互；个人设置自动保存至 `${PLUGIN_DATA}`。
- **原生深浅色主题同步**：自动适配 Antigravity 宿主深浅色外观与字体。

---

## 快速安装

### 前置要求

- **Google Antigravity 2.0+** 桌面端
- **Node.js ≥ 18**

### 方式一：一键安装脚本（推荐）

克隆或下载本仓库后，在项目根目录执行对应系统的安装脚本：

#### Windows (PowerShell)

```powershell
.\install.ps1
```

#### macOS / Linux (Bash)

```bash
chmod +x ./install.sh
./install.sh
```

安装脚本会自动校验 Node.js 版本（≥ 18），将插件同步到 Antigravity 全局插件目录（`~/.gemini/config/plugins/context-monitor`），安装依赖并构建单文件面板 `dist/app.html`。

### 方式二：手动安装

1. 将本项目复制到 Antigravity 全局插件目录：
   - **Windows**：`%USERPROFILE%\.gemini\config\plugins\context-monitor`
   - **macOS / Linux**：`~/.gemini/config/plugins/context-monitor`
2. 进入目标目录安装依赖并打包：
   ```bash
   npm ci
   npm run build
   ```
3. 无需重启 Antigravity，系统会自动发现该插件。

---

## 使用指南

### 三种打开方式

| 入口位置 | 打开方法 | 适用场景 |
| --- | --- | --- |
| **右侧辅助面板** *（推荐）* | 点击右侧辅助面板顶部的 **`+`** → 选择 **`Context Monitor`** | 边对话边实时伴随监控 |
| **左侧导航栏（全局视图）** | 直接点击左侧边栏的 **`Context Monitor`** | 自适应双栏全屏深度排查 |
| **对话内呼出** | 在对话框直接说：“打开 Context Monitor” | 按需临时唤起 |

### 日常使用技巧

- **查看历史对话**：自动跟随模式会锁定最近写入日志的会话；当你在左侧切换浏览历史对话（未发送新消息）时，日志不会产生新写入，直接在监控面板**顶部下拉框**中手动选择该会话即可。
- **把握 `/compact` 时机**：关注进度条上的 `55%` / `80%` 刻度线及「剩余轮次预测」；当健康标签变红时，可直接点击底部的 **发送 `/compact`**。
- **让 Agent 帮你排查上下文膨胀**：点击底部 **附带诊断快照**，即可把当前 Token 占用与 Top 重型步骤整理为精简 Markdown 附带到下一条消息里。
- **追踪 Subagent 消耗**：当主对话派生了子代理时，面板会自动列出关联 Subagent 及其 Token 消耗，点击即可跳转监控子代理的独立上下文。

---

## 工作原理与隐私说明

<p align="center">
  <img src="./assets/architecture-flow.svg" alt="本地工作原理与隐私架构图" width="100%" />
</p>

- **100% 本地运行**：插件以本地 Stdio MCP Server（`server.mjs`）方式运行，**不发起任何外网请求**，不会上传任何会话日志或代码内容。
- **只读容错解析**：仅以只读方式读取 `~/.gemini/antigravity/brain/<conversation-id>/.system_generated/logs/transcript.jsonl`，兼容模型流式输出时的局部截断行。
- **本地偏好存储**：轮询频率、警戒阈值与视角模式保存在本地 `${PLUGIN_DATA}/preferences.json`。

---

## 常见问题（FAQ）

<details>
<summary><strong>为什么我在左侧点了历史对话，监控面板没有自动切过去？</strong></summary>

自动跟随模式依据本地 `transcript.jsonl` 的最新写入时间判定活跃会话。仅查看历史对话并不会写入日志，因此在监控面板顶部的会话下拉框中手动选择该会话即可查看。
</details>

<details>
<summary><strong>在右侧辅助面板的「+」菜单中找不到 Context Monitor？</strong></summary>

1. 确认插件已复制到 `~/.gemini/config/plugins/context-monitor`（Windows 为 `%USERPROFILE%\.gemini\config\plugins\context-monitor`）。
2. 确认目标目录中已通过 `npm run build` 生成 `dist/app.html`。
3. 确认系统 `PATH` 中的 `node -v` 版本 ≥ `18`。
</details>

<details>
<summary><strong>为什么模型上限是 1M，默认警戒阈值却更低？</strong></summary>

大上下文窗口在逼近硬上限前通常已出现延迟上升、费用增加与注意力下降。插件会按模型自动推荐合理警戒线，你也可以随时点击上方 `128K` / `200K` / `400K` / `1M` 按钮自由切换。
</details>

---

## 本地开发与测试

```bash
npm ci          # 安装锁定依赖
npm run check   # 语法检查
npm run build   # 打包 src/app.js + 样式为单文件 dist/app.html
npm test        # 运行单元测试与 MCP Stdio 集成测试
```

### 目录结构

- [`server.mjs`](./server.mjs) — 本地 MCP Stdio 服务端（暴露 `open_context_monitor`、`get_context_snapshot`、`save_preferences`）
- [`src/analyzer.mjs`](./src/analyzer.mjs) — 带 `mtime`/`size` 缓存的 `transcript.jsonl` 解析、缓存骤降与压缩检测
- [`src/prefs.mjs`](./src/prefs.mjs) — 用户偏好校验与 `${PLUGIN_DATA}` 持久化
- [`src/app.js`](./src/app.js) — 前端面板逻辑、交互式 SVG 趋势图与宿主主题同步
- [`build.mjs`](./build.mjs) — 基于 `esbuild` 的单文件 HTML + CSS 打包脚本
- [`test/`](./test/) — 基于 `node:test` 的单元测试与 Stdio 集成测试
- [`plugin.json`](./plugin.json) / [`mcp_config.json`](./mcp_config.json) — Antigravity 插件元信息与 MCP 配置

---

## 开源协议

本项目基于 **GNU General Public License v3.0 (GPL-3.0)** 协议开源，详见 [LICENSE](./LICENSE) 文件。
