# Antigravity Context Monitor

Google Antigravity 2.0 桌面端原生 **实时上下文监控面板** 插件（基于 MCP Apps 协议）。

直接读取本地会话日志（`~/.gemini/antigravity/brain/<conversation-id>/.system_generated/logs/transcript.jsonl`）中模型真实返回的 `input_tokens`、`cache_read_tokens` 和 `output_tokens`，在 Antigravity 桌面端的 **右侧辅助面板（Aux Pane）** 或 **左侧导航栏（Global 全屏双栏）** 中实时可视化展示。

## 功能特性

- **真实上下文占用与阈值解耦**：精确显示活跃 token 数与模型硬上限占比，自动按模型匹配推荐警戒线，支持 `推荐` / `128K` / `200K` / `400K` / `1M` 阈值切换与持久化。
- **核心指标、缓存告警与增速预测**：同时展示最新与整场会话平均缓存命中率，检测缓存命中率骤降并告警，基于近期轮次估算触达 80% 警戒线的剩余轮次。
- **压缩前后双视角拆解**：准确识别 `/compact` 压缩边界，默认聚焦压缩后当前窗口的构成占比与 Top 6 重型步骤，并可一键切换查看全会话历史。
- **可行动的重型步骤与诊断附带**：自动剥离工具日志前置时间戳、识别读写文件名与命令摘要；点击带文件路径的步骤可直接在辅助面板打开对应文件，并支持一键将上下文诊断快照附带到下一条消息或发送 `/compact`。
- **交互式趋势图与关联子代理**：带 55%/80% 参考线与悬停详情浮层的无变形 SVG 趋势图；自动关联展示当前会话派生的 Subagent 消耗并支持一键跳转监控。
- **低开销实时轮询与偏好持久化**：服务端基于文件 `mtime/size` 缓存解析结果，前端在数据未变时仅增量刷新时间条不打断下拉交互；轮询间隔（`2s/3s/5s/10s`）、阈值与视角通过 `${PLUGIN_DATA}` 持久保存。
- **跨平台**：支持 Windows、macOS、Linux（依赖 Node.js ≥ 18）。

---

## 快速安装（在其他电脑上使用）

前置要求：已安装 **Node.js ≥ 18** 与 **Google Antigravity**。

### Windows (PowerShell)

在项目根目录执行：

```powershell
.\install.ps1
```

### macOS / Linux (Bash)

在项目根目录执行：

```bash
chmod +x ./install.sh
./install.sh
```

### 手动安装

1. 将本项目复制到 Antigravity 全局插件目录：
   - Windows: `%USERPROFILE%\.gemini\config\plugins\context-monitor`
   - macOS / Linux: `~/.gemini/config/plugins/context-monitor`
2. 在目标目录安装依赖并打包：
   ```bash
   npm ci
   npm run build
   ```
3. 无需重启 Antigravity，系统会自动发现插件。

---

## 使用方式

1. **右侧辅助面板（推荐）**：点击右侧辅助面板顶部 **`+`** → 选择 **`Context Monitor`**。
2. **左侧导航栏**：直接点击左侧边栏的 **`Context Monitor`** 全屏双栏视图。
3. **对话内呼出**：在对话中说“打开 Context Monitor”。

> **说明**：当在左侧切换查看历史对话（未发送新消息）时，自动模式仍停留在最近写入日志的会话；如需查看其他历史会话，请在面板顶部的下拉框中手动选择。

---

## 本地开发与测试

```bash
npm ci          # 安装锁定依赖
npm run check   # 语法检查
npm run build   # 打包 src/app.js + 样式为单文件 dist/app.html
npm test        # 运行单元测试与 MCP Stdio 集成测试
```

- 前端入口：[src/app.js](./src/app.js)
- 样式与单文件打包：[build.mjs](./build.mjs)
- MCP 服务端：[server.mjs](./server.mjs)
- 日志解析与缓存：[src/analyzer.mjs](./src/analyzer.mjs)
- 偏好持久化：[src/prefs.mjs](./src/prefs.mjs)
- 自动化测试：[test/](./test/)
- 插件声明：[plugin.json](./plugin.json)、[mcp_config.json](./mcp_config.json)
