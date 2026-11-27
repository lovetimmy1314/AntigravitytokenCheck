import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, 'dist');
fs.mkdirSync(outDir, { recursive: true });

const built = await esbuild.build({
  entryPoints: [path.join(__dirname, 'src', 'app.js')],
  bundle: true,
  format: 'iife',
  target: 'es2022',
  minify: true,
  write: false,
});

const jsCode = built.outputFiles[0].text;

const css = `
:root {
  color-scheme: light dark;
  --cm-surface: var(--color-background-primary, #0f1117);
  --cm-card: var(--color-background-secondary, rgba(148, 163, 184, 0.08));
  --cm-inset: var(--color-background-primary, rgba(15, 23, 42, 0.35));
  --cm-track: var(--color-background-tertiary, rgba(148, 163, 184, 0.2));
  --cm-text: var(--color-text-primary, #e6edf3);
  --cm-muted: var(--color-text-secondary, #94a3b8);
  --cm-border: var(--color-border-secondary, rgba(148, 163, 184, 0.2));
  --cm-border-strong: var(--color-border-primary, rgba(148, 163, 184, 0.3));
  --cm-grid: rgba(148, 163, 184, 0.16);
  --cm-accent: #3b82f6;
  --cm-accent-text: #60a5fa;
  --cm-ok: #10b981;
  --cm-warn: #f59e0b;
  --cm-danger: #ef4444;
  --cm-sub: #a855f7;
}
:root[data-theme="light"] {
  --cm-surface: var(--color-background-primary, #ffffff);
  --cm-card: var(--color-background-secondary, #f8fafc);
  --cm-inset: var(--color-background-primary, #ffffff);
  --cm-track: var(--color-background-tertiary, #e2e8f0);
  --cm-text: var(--color-text-primary, #0f172a);
  --cm-muted: var(--color-text-secondary, #475569);
  --cm-border: var(--color-border-secondary, #e2e8f0);
  --cm-border-strong: var(--color-border-primary, #cbd5e1);
  --cm-grid: rgba(15, 23, 42, 0.1);
  --cm-accent-text: #1d4ed8;
  --cm-ok: #059669;
  --cm-warn: #b45309;
  --cm-danger: #dc2626;
  --cm-sub: #7e22ce;
}
@media (prefers-color-scheme: light) {
  :root:not([data-theme="dark"]) {
    --cm-surface: var(--color-background-primary, #ffffff);
    --cm-card: var(--color-background-secondary, #f8fafc);
    --cm-inset: var(--color-background-primary, #ffffff);
    --cm-track: var(--color-background-tertiary, #e2e8f0);
    --cm-text: var(--color-text-primary, #0f172a);
    --cm-muted: var(--color-text-secondary, #475569);
    --cm-border: var(--color-border-secondary, #e2e8f0);
    --cm-border-strong: var(--color-border-primary, #cbd5e1);
    --cm-grid: rgba(15, 23, 42, 0.1);
    --cm-accent-text: #1d4ed8;
    --cm-ok: #059669;
    --cm-warn: #b45309;
    --cm-danger: #dc2626;
    --cm-sub: #7e22ce;
  }
}
* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  background: var(--cm-surface);
  color: var(--cm-text);
  font-family: var(--font-sans, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
  font-size: 13px;
  line-height: 1.45;
}
.shell {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-width: 720px;
  margin: 0 auto;
}
.dashboard-grid {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.col-primary, .col-secondary {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}
@media (min-width: 860px) {
  .shell {
    max-width: 1160px;
    padding: 16px 20px;
    gap: 12px;
  }
  .dashboard-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
    gap: 12px;
    align-items: start;
  }
}
.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.title-wrap {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}
.title {
  font-weight: 600;
  font-size: 14px;
  white-space: nowrap;
}
.live-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--color-text-tertiary, #64748b);
  flex-shrink: 0;
}
.live-dot.on {
  background: var(--cm-ok);
  box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.22);
}
.live-dot.pulse {
  background: #38bdf8;
  box-shadow: 0 0 0 4px rgba(56, 189, 248, 0.32);
}
.poll-strip {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: var(--cm-muted);
  padding: 0 2px;
}
.model-pill {
  font-size: 11px;
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--cm-card);
  color: var(--cm-muted);
  border: 1px solid var(--cm-border);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.actions { display: flex; align-items: center; gap: 5px; flex-shrink: 0; }
.controls {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.active-conv {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 8px;
  border-radius: 7px;
  background: var(--cm-card);
  border: 1px solid var(--cm-border);
  font-size: 12px;
  min-width: 0;
}
.active-conv-tag {
  font-size: 10px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(59, 130, 246, 0.14);
  color: var(--cm-accent-text);
  flex-shrink: 0;
}
.active-conv-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
}
.conv-dropdown {
  position: relative;
  width: 100%;
}
.conv-trigger {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 9px;
  border-radius: 8px;
  border: 1px solid var(--cm-border-strong);
  background: var(--cm-card);
  color: var(--cm-text);
  font: inherit;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.conv-trigger:hover, .conv-trigger.open {
  border-color: var(--cm-accent);
}
.conv-trigger-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.conv-caret {
  font-size: 11px;
  color: var(--cm-muted);
  flex-shrink: 0;
  transition: transform 0.15s ease;
}
.conv-trigger.open .conv-caret {
  transform: rotate(180deg);
}
.conv-menu {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  right: 0;
  max-height: 300px;
  overflow-y: auto;
  padding: 4px;
  border-radius: 9px;
  border: 1px solid var(--cm-border-strong);
  background: var(--cm-surface);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.36);
  z-index: 40;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.conv-menu[hidden] {
  display: none;
}
.conv-opt {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--cm-text);
  font: inherit;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.conv-opt:hover {
  background: var(--cm-card);
}
.conv-opt.selected {
  background: rgba(59, 130, 246, 0.18);
  color: var(--cm-accent-text);
  font-weight: 600;
}
.conv-opt-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.conv-opt-meta {
  font-size: 11px;
  color: var(--cm-muted);
  flex-shrink: 0;
}
.conv-opt.selected .conv-opt-meta {
  color: var(--cm-accent-text);
}
.btn-refresh {
  min-width: 52px;
  text-align: center;
}
.budget-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.chips { display: flex; gap: 4px; flex-wrap: wrap; }
.chip {
  padding: 2px 7px;
  border-radius: 6px;
  border: 1px solid var(--cm-border);
  background: transparent;
  color: var(--cm-muted);
  font-size: 11px;
  cursor: pointer;
}
.chip:hover { border-color: var(--cm-border-strong); color: var(--cm-text); }
.chip.active {
  background: var(--color-background-info, rgba(59, 130, 246, 0.16));
  color: var(--color-text-info, var(--cm-accent-text));
  border-color: var(--color-border-info, var(--cm-accent));
  font-weight: 600;
}
.btn {
  padding: 4px 9px;
  border-radius: 7px;
  border: 1px solid var(--cm-border-strong);
  background: var(--cm-card);
  color: var(--cm-text);
  font-size: 12px;
  cursor: pointer;
  white-space: nowrap;
}
.btn:hover:not(:disabled) { opacity: 0.88; }
.btn:disabled { opacity: 0.55; cursor: not-allowed; }
.btn.ghost {
  background: transparent;
  border-color: var(--cm-border);
  color: var(--cm-text);
}
.btn.ghost:hover:not(:disabled) {
  background: var(--cm-card);
  border-color: var(--cm-border-strong);
}
.btn.primary {
  background: #2563eb;
  border-color: #2563eb;
  color: #fff;
  font-weight: 500;
}
.btn.attached {
  background: rgba(16, 185, 129, 0.15);
  border-color: var(--cm-ok);
  color: var(--cm-ok);
  font-weight: 500;
}
.card {
  background: var(--cm-card);
  border: 1px solid var(--cm-border);
  border-radius: 10px;
  padding: 11px 12px;
}
.card.error {
  border-color: var(--color-border-danger, var(--cm-danger));
  color: var(--color-text-danger, var(--cm-danger));
}
.card.alert {
  border-color: var(--color-border-warning, var(--cm-warn));
  background: rgba(245, 158, 11, 0.1);
  color: var(--cm-text);
}
.toast {
  padding: 7px 10px;
  border-radius: 8px;
  font-size: 12px;
  border: 1px solid var(--cm-border);
  background: var(--cm-card);
}
.toast.ok { border-color: var(--cm-ok); color: var(--cm-ok); }
.toast.warn { border-color: var(--cm-warn); color: var(--cm-warn); }
.toast.error { border-color: var(--cm-danger); color: var(--cm-danger); }
#banner-slot { display: flex; flex-direction: column; gap: 8px; }
#banner-slot:empty { display: none; }
.hero-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
}
.hero-num {
  margin-top: 2px;
  display: flex;
  align-items: baseline;
  gap: 6px;
  flex-wrap: wrap;
}
.big { font-size: 24px; font-weight: 700; letter-spacing: -0.02em; }
.pct { font-size: 13px; font-weight: 600; }
.pct.ok { color: var(--color-text-success, var(--cm-ok)); }
.pct.warn { color: var(--color-text-warning, var(--cm-warn)); }
.pct.danger { color: var(--color-text-danger, var(--cm-danger)); }
.status-pill {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  white-space: nowrap;
}
.status-pill.ok { background: rgba(16, 185, 129, 0.15); color: var(--cm-ok); }
.status-pill.warn { background: rgba(245, 158, 11, 0.16); color: var(--cm-warn); }
.status-pill.danger { background: rgba(239, 68, 68, 0.16); color: var(--cm-danger); }
.progress-track {
  margin-top: 10px;
  height: 8px;
  border-radius: 999px;
  background: var(--cm-track);
  overflow: hidden;
}
.progress-fill { height: 100%; border-radius: 999px; transition: width 0.25s ease; }
.progress-fill.ok { background: linear-gradient(90deg, #3b82f6, #10b981); }
.progress-fill.warn { background: linear-gradient(90deg, #f59e0b, #fbbf24); }
.progress-fill.danger { background: linear-gradient(90deg, #ef4444, #f97316); }
.hero-sub {
  margin-top: 6px;
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: 11px;
  color: var(--cm-muted);
}
.runway-strip {
  margin-top: 5px;
  font-size: 11px;
  color: var(--cm-accent-text);
  font-weight: 500;
}
.kpi-grid {
  margin-top: 10px;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.kpi {
  padding: 8px;
  border-radius: 8px;
  background: var(--cm-inset);
  border: 1px solid var(--cm-border);
}
.kpi.kpi-alert {
  border-color: var(--cm-warn);
}
.kpi-k { font-size: 11px; color: var(--cm-muted); }
.kpi-v { font-size: 15px; font-weight: 600; margin-top: 2px; }
.kpi-s { font-size: 11px; margin-top: 1px; }
.hero-actions {
  margin-top: 10px;
  display: flex;
  justify-content: flex-end;
  gap: 7px;
  flex-wrap: wrap;
}
.sec-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.sec-title { font-weight: 600; font-size: 13px; }
.scope-tabs {
  display: inline-flex;
  border-radius: 6px;
  border: 1px solid var(--cm-border);
  overflow: hidden;
}
.scope-tab {
  border: none;
  background: transparent;
  color: var(--cm-muted);
  font-size: 11px;
  padding: 2px 7px;
  cursor: pointer;
}
.scope-tab.active {
  background: rgba(59, 130, 246, 0.16);
  color: var(--cm-accent-text);
  font-weight: 600;
}
.stacked-bar {
  display: flex;
  height: 10px;
  border-radius: 999px;
  overflow: hidden;
  background: var(--cm-track);
  margin-bottom: 9px;
}
.seg { height: 100%; }
.bd-list { display: flex; flex-direction: column; gap: 5px; }
.bd-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 12px;
}
.bd-left { display: flex; align-items: center; gap: 7px; min-width: 0; }
.bd-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bd-right { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.dot { width: 8px; height: 8px; border-radius: 2px; flex-shrink: 0; }
.chart-wrap { position: relative; width: 100%; }
.sparkline { width: 100%; height: auto; display: block; }
.svg-axis { font-size: 9px; fill: var(--cm-muted); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.svg-ref { font-size: 9px; font-weight: 600; }
.svg-ref.warn { fill: var(--cm-warn); }
.svg-ref.danger { fill: var(--cm-danger); }
.spark-dot { transition: r 0.12s ease; pointer-events: none; }
.spark-dot.active { r: 4.8; }
.spark-hit { cursor: crosshair; }
.chart-tooltip {
  position: absolute;
  top: 4px;
  transform: translateX(-50%);
  pointer-events: none;
  background: var(--cm-surface);
  border: 1px solid var(--cm-border-strong);
  border-radius: 7px;
  padding: 5px 8px;
  font-size: 11px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25);
  white-space: nowrap;
  z-index: 5;
}
.chart-tooltip.align-right { transform: translateX(-92%); }
.chart-tooltip.align-left { transform: translateX(-8%); }
.tt-head { display: flex; align-items: center; gap: 6px; }
.tt-sub { display: flex; gap: 8px; color: var(--cm-muted); margin-top: 2px; }
.tt-tag {
  font-size: 10px;
  padding: 0 4px;
  border-radius: 4px;
  background: rgba(16, 185, 129, 0.16);
  color: var(--cm-ok);
}
.empty-chart { font-size: 12px; color: var(--cm-muted); padding: 12px 0; text-align: center; }
.heavy-list, .subagent-list { display: flex; flex-direction: column; gap: 7px; }
.heavy-item, .subagent-item {
  width: 100%;
  text-align: left;
  padding: 7px 8px;
  border-radius: 8px;
  background: var(--cm-inset);
  border: 1px solid var(--cm-border);
  color: inherit;
  font: inherit;
}
.heavy-item.clickable, .subagent-item {
  cursor: pointer;
  transition: border-color 0.15s ease;
}
.heavy-item.clickable:hover, .subagent-item:hover {
  border-color: var(--cm-accent);
}
.heavy-top, .subagent-top { display: flex; align-items: center; gap: 6px; }
.heavy-label { font-weight: 500; font-size: 12px; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.heavy-tok { font-size: 12px; font-weight: 600; flex-shrink: 0; }
.open-hint {
  font-size: 10px;
  color: var(--cm-accent-text);
  flex-shrink: 0;
}
.heavy-preview-row {
  margin-top: 3px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.heavy-preview {
  font-size: 11px;
  color: var(--cm-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
  flex: 1;
}
.subagent-meta {
  margin-top: 3px;
  display: flex;
  justify-content: space-between;
  gap: 8px;
}
.badge {
  font-size: 10px;
  font-weight: 600;
  padding: 1px 5px;
  border-radius: 4px;
  text-transform: uppercase;
  flex-shrink: 0;
}
.cat-tool { background: rgba(245, 158, 11, 0.16); color: var(--cm-warn); }
.cat-agent { background: rgba(16, 185, 129, 0.16); color: var(--cm-ok); }
.cat-user { background: rgba(59, 130, 246, 0.16); color: var(--cm-accent-text); }
.cat-sub { background: rgba(168, 85, 247, 0.16); color: var(--cm-sub); }
.mono { font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace); }
.muted { color: var(--cm-muted); }
.small { font-size: 11px; }
`;

const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Context Monitor</title>
  <style>${css}</style>
</head>
<body>
  <div id="app"></div>
  <script>${jsCode}</script>
</body>
</html>
`;

fs.writeFileSync(path.join(outDir, 'app.html'), html, 'utf8');
console.log(`Built dist/app.html (${Buffer.byteLength(html, 'utf8')} bytes)`);
