import {
  App,
  McpUiOpenLinkResultSchema,
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';

const app = new App(
  { name: 'Context Monitor', version: '1.1.0' },
  {},
);

const BUDGET_PRESETS = [
  { label: '128K', val: 128_000 },
  { label: '200K', val: 200_000 },
  { label: '400K', val: 400_000 },
  { label: '1M', val: 1_000_000 },
];

const POLL_INTERVAL_OPTIONS = [
  { label: '2s', val: 2000 },
  { label: '3s', val: 3000 },
  { label: '5s', val: 5000 },
  { label: '10s', val: 10000 },
];

const state = {
  data: null,
  selectedConvId: '', // '' = auto-follow latest active conversation
  budgetTokens: 200_000,
  budgetLockedByUser: false,
  autoRefresh: true,
  pollIntervalMs: 3000,
  scopeMode: 'active', // 'active' | 'full'
  prefsHydrated: false,
  polling: false,
  pollCount: 0,
  lastCheckedAt: null,
  timerId: null,
  canMessage: false,
  canUpdateModelContext: false,
  canServerTools: true,
  compactStatus: 'idle', // 'idle' | 'sending' | 'sent'
  compactResetTimer: null,
  contextAttached: false,
  toast: null, // { id, kind, text }
  toastTimer: null,
  error: null,
  shellMounted: false,
  lastConvListKey: '',
  pendingConvSync: false,
  convMenuOpen: false,
  deferredPollAfterMenu: false,
  lastRenderedKey: null,
  pendingRender: false,
};

function fmtNum(n) {
  if (n == null || Number.isNaN(n)) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

function fmtExact(n) {
  return Number(n || 0).toLocaleString('en-US');
}

function fmtPct(ratio) {
  return `${Math.round((ratio || 0) * 100)}%`;
}

function fmtTime(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '—';
  }
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getHealth(pct) {
  if (pct >= 0.8) return { cls: 'danger', label: '建议立即 /compact' };
  if (pct >= 0.55) return { cls: 'warn', label: '上下文偏高，留意压缩' };
  return { cls: 'ok', label: '健康' };
}

function extractSnapshot(res) {
  if (!res) return null;
  if (res.structuredContent && typeof res.structuredContent === 'object') {
    return res.structuredContent;
  }
  const text = res.content?.[0]?.text;
  if (typeof text === 'string' && text.trim().startsWith('{')) {
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }
  return null;
}

function showToast(text, kind = 'info', durationMs = 3200) {
  if (state.toastTimer) clearTimeout(state.toastTimer);
  state.toast = { id: Date.now(), kind, text };
  render(true);
  state.toastTimer = setTimeout(() => {
    state.toast = null;
    render(true);
  }, durationMs);
}

function getSnapshotRevision(data) {
  if (!data?.ok) return 'no-data';
  if (data.revision) return data.revision;
  const c = data.conversation || {};
  const m = data.metrics || {};
  return `${c.id || ''}:${c.updatedAt || ''}:${m.stepCount || 0}:${m.currentContextTokens || 0}`;
}

function getRenderKey() {
  const rev = getSnapshotRevision(state.data);
  return [
    rev,
    state.data?.ok ? '1' : '0',
    state.selectedConvId,
    state.budgetTokens,
    state.budgetLockedByUser ? '1' : '0',
    state.scopeMode,
    state.autoRefresh ? '1' : '0',
    state.pollIntervalMs,
    state.compactStatus,
    state.contextAttached ? '1' : '0',
    state.toast?.id || '',
    state.error || '',
    state.canMessage ? '1' : '0',
    state.canUpdateModelContext ? '1' : '0',
    state.canServerTools ? '1' : '0',
  ].join('|');
}

function isDropdownBusy() {
  return state.convMenuOpen;
}

function updateLiveStrip(manual = false) {
  const dot = document.getElementById('live-dot');
  if (dot) {
    dot.className = `live-dot ${state.autoRefresh && state.canServerTools ? 'on' : ''} ${state.polling ? 'pulse' : ''}`;
  }
  const timeEl = document.getElementById('poll-time');
  if (timeEl) {
    timeEl.textContent = fmtTime(state.lastCheckedAt || state.data?.generatedAt);
  }
  const countEl = document.getElementById('poll-count');
  if (countEl) {
    countEl.textContent = `#${state.pollCount}`;
  }
  const updatedEl = document.getElementById('conv-updated-at');
  if (updatedEl && state.data?.conversation?.updatedAt) {
    updatedEl.textContent = fmtTime(state.data.conversation.updatedAt);
  }
  const btnRefresh = document.getElementById('btn-refresh');
  if (btnRefresh) {
    btnRefresh.disabled = (manual && state.polling) || !state.canServerTools;
    btnRefresh.textContent = manual && state.polling ? '刷新中' : '刷新';
  }
}

function persistPrefs(patch) {
  if (!state.canServerTools) return;
  app
    .callServerTool({ name: 'save_preferences', arguments: patch })
    .catch(() => {
      // Non-fatal: keep UI responsive even if host rejects background save
    });
}

function buildDiagnosticMarkdown(data) {
  const { conversation, metrics, scopes } = data;
  const activeScope = scopes?.[state.scopeMode] || {
    breakdown: data.breakdown || [],
    topHeavySteps: data.topHeavySteps || [],
  };
  const budget = state.budgetTokens;
  const pct = budget > 0 ? Math.round((metrics.currentContextTokens / budget) * 100) : 0;
  const topLines = (activeScope.topHeavySteps || [])
    .slice(0, 5)
    .map(
      (s) =>
        `- #${s.stepIndex} [${s.category}] ${s.label}: ~${fmtNum(s.estTokens)} tokens${s.preview ? ` — ${s.preview.slice(0, 60)}` : ''}`,
    )
    .join('\n');

  const lines = [
    `# Context Monitor 诊断快照`,
    `- 会话：${conversation.title} (\`${conversation.id.slice(0, 8)}\`)`,
    `- 模型：${conversation.model}（模型上限 ${fmtNum(conversation.defaultWindow)}，当前参考阈值 ${fmtNum(budget)}）`,
    `- 当前占用：${fmtExact(metrics.currentContextTokens)} tokens (${pct}%)，Prompt ${fmtExact(metrics.latestPromptTokens)} + Output ${fmtExact(metrics.latestOutput)}`,
    `- 缓存命中率：最新 ${fmtPct(metrics.latestCacheHitRate)} / 会话均值 ${fmtPct(metrics.sessionCacheHitRate)}${metrics.cacheAlert?.dropped ? `（⚠️ 较前序均值下降 ${metrics.cacheAlert.dropPoints}pp）` : ''}`,
    `- 轮次 / 工具 / 压缩：${metrics.modelTurns} 轮 / ${metrics.toolCallCount} 次工具 / ${metrics.compactionCount} 次压缩`,
  ];
  if (metrics.avgGrowthPerTurn > 0) {
    lines.push(`- 近期增速：平均 +${fmtNum(metrics.avgGrowthPerTurn)} tokens/轮`);
  }
  if (topLines) {
    lines.push(`\n## 最占上下文的步骤 (${state.scopeMode === 'active' ? '当前窗口' : '全会话'})\n${topLines}`);
  }
  return lines.join('\n');
}

function renderSparkline(series, budget) {
  if (!series || series.length === 0) {
    return `<div class="empty-chart">暂无模型轮次记录</div>`;
  }

  const w = 420;
  const h = 122;
  const padL = 42;
  const padR = 12;
  const padT = 14;
  const padB = 20;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const dataMax = Math.max(...series.map((d) => d.total || 0), 1);
  const warnVal = budget * 0.55;
  const dangerVal = budget * 0.8;

  // Keep chart readable: include 55%/80% threshold lines only when reasonably close to current scale
  let maxVal = dataMax * 1.15;
  if (dataMax >= budget * 0.35) {
    maxVal = Math.max(maxVal, dangerVal * 1.08);
  } else {
    maxVal = Math.max(maxVal, budget * 0.15);
  }

  const yFor = (val) => padT + plotH - Math.min(1, Math.max(0, val / maxVal)) * plotH;

  const pts = series.map((d, i) => {
    const x =
      series.length === 1
        ? padL + plotW / 2
        : padL + (i / (series.length - 1)) * plotW;
    const y = yFor(d.total || 0);
    return { x, y, d, idx: i };
  });

  const linePath = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(' ');
  const baselineY = (padT + plotH).toFixed(1);
  const areaPath = `${linePath} L${pts[pts.length - 1].x.toFixed(1)},${baselineY} L${pts[0].x.toFixed(1)},${baselineY} Z`;

  const refLines = [];
  if (warnVal <= maxVal) {
    const y = yFor(warnVal).toFixed(1);
    refLines.push(
      `<line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="var(--cm-warn)" stroke-opacity="0.45" stroke-dasharray="3 3" stroke-width="1"/>`,
      `<text x="${w - padR}" y="${Number(y) - 3}" text-anchor="end" class="svg-ref warn">55%</text>`,
    );
  }
  if (dangerVal <= maxVal) {
    const y = yFor(dangerVal).toFixed(1);
    refLines.push(
      `<line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="var(--cm-danger)" stroke-opacity="0.55" stroke-dasharray="3 3" stroke-width="1"/>`,
      `<text x="${w - padR}" y="${Number(y) - 3}" text-anchor="end" class="svg-ref danger">80%</text>`,
    );
  }

  const compactGuides = pts
    .filter((p) => p.d.compacted)
    .map(
      (p) =>
        `<line x1="${p.x.toFixed(1)}" y1="${padT}" x2="${p.x.toFixed(1)}" y2="${baselineY}" stroke="var(--cm-ok)" stroke-opacity="0.45" stroke-dasharray="2 2" stroke-width="1"/>`,
    )
    .join('');

  const dots = pts
    .map((p) => {
      const fill = p.d.compacted ? 'var(--cm-ok)' : 'var(--cm-accent)';
      const r = p.d.compacted ? 4 : 2.8;
      return `<circle class="spark-dot" data-idx="${p.idx}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}" fill="${fill}" stroke="var(--cm-surface)" stroke-width="1.2"/>`;
    })
    .join('');

  const stepW = series.length > 1 ? plotW / (series.length - 1) : plotW;
  const hitRects = pts
    .map((p) => {
      const rx = Math.max(padL, p.x - stepW / 2);
      const rw = Math.min(w - padR - rx, stepW);
      return `<rect class="spark-hit" data-idx="${p.idx}" x="${rx.toFixed(1)}" y="${padT}" width="${Math.max(8, rw).toFixed(1)}" height="${plotH}" fill="transparent"/>`;
    })
    .join('');

  const firstTurn = series[0].turn;
  const lastTurn = series[series.length - 1].turn;

  return `
    <div class="chart-wrap" id="spark-wrap">
      <svg viewBox="0 0 ${w} ${h}" class="sparkline" preserveAspectRatio="xMidYMid meet" role="img" aria-label="逐轮上下文 token 增长趋势">
        <defs>
          <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#3b82f6" stop-opacity="0.26"/>
            <stop offset="100%" stop-color="#3b82f6" stop-opacity="0.02"/>
          </linearGradient>
        </defs>
        <line x1="${padL}" y1="${padT}" x2="${w - padR}" y2="${padT}" stroke="var(--cm-grid)" stroke-width="1"/>
        <line x1="${padL}" y1="${baselineY}" x2="${w - padR}" y2="${baselineY}" stroke="var(--cm-grid)" stroke-width="1"/>
        <text x="${padL - 5}" y="${padT + 4}" text-anchor="end" class="svg-axis">${esc(fmtNum(maxVal))}</text>
        <text x="${padL - 5}" y="${padT + plotH / 2 + 3}" text-anchor="end" class="svg-axis">${esc(fmtNum(maxVal / 2))}</text>
        <text x="${padL - 5}" y="${Number(baselineY) + 3}" text-anchor="end" class="svg-axis">0</text>
        <text x="${padL}" y="${h - 4}" text-anchor="start" class="svg-axis">T${firstTurn}</text>
        <text x="${w - padR}" y="${h - 4}" text-anchor="end" class="svg-axis">T${lastTurn}</text>
        ${refLines.join('')}
        ${compactGuides}
        <path d="${areaPath}" fill="url(#areaGrad)"/>
        <path d="${linePath}" fill="none" stroke="var(--cm-accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
        ${dots}
        ${hitRects}
      </svg>
      <div class="chart-tooltip" id="spark-tooltip" hidden></div>
    </div>
  `;
}

function bindSparklineTooltip(series) {
  const wrap = document.getElementById('spark-wrap');
  const tip = document.getElementById('spark-tooltip');
  if (!wrap || !tip || !series || series.length === 0) return;

  const showFor = (idx, clientX) => {
    const pt = series[idx];
    if (!pt) return;
    const hitRate = pt.promptTokens > 0 ? Math.round((pt.cacheRead / pt.promptTokens) * 100) : 0;
    tip.innerHTML = `
      <div class="tt-head">
        <b>Turn ${pt.turn}</b>${pt.compacted ? ' <span class="tt-tag">已压缩</span>' : ''}
        <span class="mono">${fmtExact(pt.total)} tok</span>
      </div>
      <div class="tt-sub">
        <span>Prompt ${fmtNum(pt.promptTokens)}</span>
        <span>缓存 ${hitRate}%</span>
        <span>输出 ${fmtNum(pt.output)}</span>
      </div>
    `;
    tip.hidden = false;
    const rect = wrap.getBoundingClientRect();
    const relX = Math.max(12, Math.min(rect.width - 12, clientX - rect.left));
    tip.style.left = `${relX}px`;
    tip.classList.toggle('align-right', relX > rect.width * 0.65);
    tip.classList.toggle('align-left', relX < rect.width * 0.35);

    wrap.querySelectorAll('.spark-dot').forEach((dot) => {
      const isActive = Number(dot.getAttribute('data-idx')) === idx;
      dot.classList.toggle('active', isActive);
    });
  };

  wrap.querySelectorAll('.spark-hit').forEach((el) => {
    el.addEventListener('mousemove', (e) => {
      showFor(Number(el.getAttribute('data-idx')), e.clientX);
    });
    el.addEventListener('mouseenter', (e) => {
      showFor(Number(el.getAttribute('data-idx')), e.clientX);
    });
  });

  wrap.addEventListener('mouseleave', () => {
    tip.hidden = true;
    wrap.querySelectorAll('.spark-dot.active').forEach((d) => d.classList.remove('active'));
  });
}

function setConvMenuOpen(open) {
  const next = Boolean(open);
  if (state.convMenuOpen === next) return;
  state.convMenuOpen = next;

  const trigger = document.getElementById('conv-trigger');
  const menu = document.getElementById('conv-menu');
  if (trigger) {
    trigger.setAttribute('aria-expanded', next ? 'true' : 'false');
    trigger.classList.toggle('open', next);
  }
  if (menu) {
    menu.hidden = !next;
  }

  if (!next) {
    if (state.pendingConvSync || state.pendingRender) {
      render(true);
    }
    if (state.deferredPollAfterMenu) {
      state.deferredPollAfterMenu = false;
      pollNow(false);
    }
  }
}

function syncConvDropdown(optionItems) {
  const labelEl = document.getElementById('conv-trigger-label');
  const menuEl = document.getElementById('conv-menu');
  if (!labelEl || !menuEl) return;

  if (state.selectedConvId === '') {
    labelEl.textContent = '自动跟随当前活跃会话';
  } else {
    const matched = optionItems.find((c) => c.id === state.selectedConvId);
    labelEl.textContent = matched
      ? `${matched.title} (${fmtNum(matched.currentTokens)})`
      : state.selectedConvId.slice(0, 8);
  }

  const listKey = [
    state.selectedConvId,
    ...optionItems.map((c) => `${c.id}:${c.title}:${fmtNum(c.currentTokens)}`),
  ].join('|');

  if (listKey === state.lastConvListKey) return;

  if (state.convMenuOpen) {
    state.pendingConvSync = true;
    return;
  }

  state.pendingConvSync = false;
  state.lastConvListKey = listKey;

  const rows = [
    `<button type="button" role="option" class="conv-opt ${state.selectedConvId === '' ? 'selected' : ''}" data-conv-id="">
      <span class="conv-opt-title">自动跟随当前活跃会话</span>
      <span class="conv-opt-meta mono">AUTO</span>
    </button>`,
    ...optionItems.map((c) => {
      const sel = state.selectedConvId === c.id ? 'selected' : '';
      return `<button type="button" role="option" class="conv-opt ${sel}" data-conv-id="${esc(c.id)}" title="${esc(c.title)}">
        <span class="conv-opt-title">${esc(c.title)}</span>
        <span class="conv-opt-meta mono">${fmtNum(c.currentTokens)}</span>
      </button>`;
    }),
  ];
  menuEl.innerHTML = rows.join('');
}

function mountPersistentShell(root) {
  root.innerHTML = `
    <div class="shell">
      <header class="topbar">
        <div class="title-wrap">
          <span id="live-dot" class="live-dot"></span>
          <span class="title">Context Monitor</span>
          <span id="model-pill" class="model-pill"></span>
        </div>
        <div class="actions">
          <button id="btn-interval" class="btn ghost mono" type="button" title="点击切换轮询频率（2s / 3s / 5s / 10s）">3s</button>
          <button id="btn-live" class="btn ghost" type="button" title="切换自动轮询"></button>
          <button id="btn-refresh" class="btn ghost btn-refresh" type="button" title="立即刷新">刷新</button>
        </div>
      </header>

      <div class="poll-strip">
        <span>上次检查：<b id="poll-time" class="mono">—</b> <span id="poll-count">#0</span></span>
        <span>会话活跃：<b id="conv-updated-at" class="mono">—</b></span>
      </div>

      <div id="banner-slot"></div>

      <div class="controls">
        <div id="conv-dropdown" class="conv-dropdown">
          <button id="conv-trigger" class="conv-trigger" type="button" aria-haspopup="listbox" aria-expanded="false">
            <span id="conv-trigger-label" class="conv-trigger-label">自动跟随当前活跃会话</span>
            <span class="conv-caret" aria-hidden="true">▾</span>
          </button>
          <div id="conv-menu" class="conv-menu" role="listbox" aria-label="选择会话" hidden></div>
        </div>
        <div id="active-conv-box" class="active-conv"></div>
        <div id="budget-bar" class="budget-bar"></div>
      </div>

      <div id="dashboard-slot" class="dashboard-grid"></div>
    </div>
  `;

  state.shellMounted = true;
  state.lastConvListKey = '';
  state.convMenuOpen = false;

  document.getElementById('btn-refresh')?.addEventListener('click', () => pollNow(true));
  document.getElementById('btn-live')?.addEventListener('click', () => {
    state.autoRefresh = !state.autoRefresh;
    persistPrefs({ autoRefresh: state.autoRefresh });
    schedulePoll();
    render(true);
  });

  document.getElementById('btn-interval')?.addEventListener('click', () => {
    const idx = POLL_INTERVAL_OPTIONS.findIndex((o) => o.val === state.pollIntervalMs);
    const nextOpt = POLL_INTERVAL_OPTIONS[(idx + 1) % POLL_INTERVAL_OPTIONS.length];
    state.pollIntervalMs = nextOpt.val;
    persistPrefs({ pollIntervalMs: nextOpt.val });
    schedulePoll();
    render(true);
  });

  const dropdown = document.getElementById('conv-dropdown');
  const trigger = document.getElementById('conv-trigger');
  const menu = document.getElementById('conv-menu');

  trigger?.addEventListener('click', (e) => {
    e.stopPropagation();
    setConvMenuOpen(!state.convMenuOpen);
  });

  menu?.addEventListener('click', (e) => {
    const opt = e.target.closest('[data-conv-id]');
    if (!opt) return;
    const nextId = opt.getAttribute('data-conv-id') ?? '';
    state.selectedConvId = nextId;
    state.contextAttached = false;
    state.deferredPollAfterMenu = false;
    setConvMenuOpen(false);
    pollNow(true);
  });

  if (!window.__cmGlobalListenersBound) {
    window.__cmGlobalListenersBound = true;
    document.addEventListener('click', (e) => {
      if (!state.convMenuOpen) return;
      const dd = document.getElementById('conv-dropdown');
      if (dd && !dd.contains(e.target)) {
        setConvMenuOpen(false);
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.convMenuOpen) {
        setConvMenuOpen(false);
      }
    });
  }
}

function render(force = false) {
  const root = document.getElementById('app');
  if (!root) return;

  if (state.error && !state.data) {
    state.shellMounted = false;
    state.lastRenderedKey = null;
    root.innerHTML = `<div class="shell"><div class="card error">加载失败：${esc(state.error)}<div style="margin-top:8px"><button id="btn-retry" class="btn">重试</button></div></div></div>`;
    document.getElementById('btn-retry')?.addEventListener('click', () => pollNow(true));
    return;
  }

  if (!state.data) {
    state.shellMounted = false;
    state.lastRenderedKey = null;
    root.innerHTML = `<div class="shell"><div class="card muted">正在读取 Antigravity 会话上下文...</div></div>`;
    return;
  }

  if (!state.data.ok) {
    state.shellMounted = false;
    state.lastRenderedKey = null;
    root.innerHTML = `<div class="shell"><div class="card error">${esc(state.data.error || '无法读取会话日志')}</div></div>`;
    return;
  }

  if (!force && state.shellMounted && state.convMenuOpen) {
    state.pendingRender = true;
    return;
  }

  const key = getRenderKey();
  if (!force && state.shellMounted && state.lastRenderedKey === key) {
    updateLiveStrip();
    return;
  }

  if (!state.shellMounted || !document.getElementById('dashboard-slot')) {
    mountPersistentShell(root);
  }

  const prevScrollY = window.scrollY;
  state.pendingRender = false;
  state.lastRenderedKey = key;

  const { conversation, metrics, series, conversations, scopes, subagents = [] } = state.data;
  const hasCompaction = metrics.compactionCount > 0;
  const effectiveScopeKey = hasCompaction && state.scopeMode === 'full' ? 'full' : 'active';
  const scopeData = scopes?.[effectiveScopeKey] || {
    breakdown: state.data.breakdown || [],
    topHeavySteps: state.data.topHeavySteps || [],
    stepCount: metrics.stepCount,
  };
  const breakdown = scopeData.breakdown || [];
  const topHeavySteps = scopeData.topHeavySteps || [];

  const budget = state.budgetTokens;
  const usageRatio = budget > 0 ? metrics.currentContextTokens / budget : 0;
  const usagePctClamped = Math.min(100, Math.round(usageRatio * 100));
  const health = getHealth(usageRatio);
  const hardWindow = conversation.defaultWindow || 200_000;
  const recommendedBudget = conversation.recommendedBudget || 200_000;
  const hardPct = hardWindow > 0 ? Math.round((metrics.currentContextTokens / hardWindow) * 100) : 0;

  let runwayText = '';
  if (metrics.avgGrowthPerTurn > 0) {
    const remainingToDanger = budget * 0.8 - metrics.currentContextTokens;
    if (remainingToDanger > 0) {
      const estTurns = Math.max(1, Math.floor(remainingToDanger / metrics.avgGrowthPerTurn));
      runwayText = `均增 +${fmtNum(metrics.avgGrowthPerTurn)}/轮 · 约 ${estTurns} 轮达 80%`;
    } else {
      runwayText = `均增 +${fmtNum(metrics.avgGrowthPerTurn)}/轮 · 已超 80% 警戒`;
    }
  }

  const inList = conversations.some((c) => c.id === conversation.id);
  const optionItems = inList
    ? conversations
    : [
        {
          id: conversation.id,
          title: conversation.title,
          currentTokens: metrics.currentContextTokens,
        },
        ...conversations,
      ];

  // Update persistent header & controls in-place without touching open menu
  updateLiveStrip(false);
  const modelPill = document.getElementById('model-pill');
  if (modelPill) {
    modelPill.textContent = conversation.model;
    modelPill.title = `模型上限 ${fmtExact(hardWindow)} tokens`;
  }
  const btnInterval = document.getElementById('btn-interval');
  if (btnInterval) {
    const opt = POLL_INTERVAL_OPTIONS.find((o) => o.val === state.pollIntervalMs) || POLL_INTERVAL_OPTIONS[1];
    btnInterval.disabled = !state.canServerTools;
    btnInterval.textContent = opt.label;
  }
  const btnLive = document.getElementById('btn-live');
  if (btnLive) {
    btnLive.disabled = !state.canServerTools;
    btnLive.textContent = state.autoRefresh ? '实时' : '已暂停';
  }

  syncConvDropdown(optionItems);

  const activeConvBox = document.getElementById('active-conv-box');
  if (activeConvBox) {
    activeConvBox.title = `${conversation.title} (${conversation.id})`;
    activeConvBox.innerHTML = `
      <span class="active-conv-tag">${state.selectedConvId ? '已手动锁定' : '当前监控'}</span>
      <span class="active-conv-title">${esc(conversation.title)}</span>
      <span class="mono muted small">${esc(conversation.id.slice(0, 8))}</span>
    `;
  }

  const budgetButtons = [
    `<button class="chip ${!state.budgetLockedByUser ? 'active' : ''}" data-budget="auto" title="跟随当前模型推荐警戒阈值 (${fmtNum(recommendedBudget)})">推荐 ${fmtNum(recommendedBudget)}</button>`,
    ...BUDGET_PRESETS.map(
      (b) =>
        `<button class="chip ${state.budgetLockedByUser && state.budgetTokens === b.val ? 'active' : ''}" data-budget="${b.val}">${b.label}</button>`,
    ),
  ].join('');
  const budgetBar = document.getElementById('budget-bar');
  if (budgetBar) {
    budgetBar.innerHTML = `
      <span class="muted small">参考阈值 <span class="mono">(上限 ${fmtNum(hardWindow)})</span></span>
      <div class="chips">${budgetButtons}</div>
    `;
  }

  const cacheAlertBanner = metrics.cacheAlert?.dropped
    ? `<div class="card alert small">⚠️ <b>缓存命中率骤降 ${metrics.cacheAlert.dropPoints}pp</b>（近轮均值 ${fmtPct(metrics.cacheAlert.prevAvgRate)} → Turn ${metrics.cacheAlert.turn} ${fmtPct(metrics.cacheAlert.latestRate)}）：${esc(metrics.cacheAlert.reasonHint)}</div>`
    : '';
  const passiveNotice = !state.canServerTools
    ? `<div class="card muted small">当前宿主未开放服务端工具轮询，仅展示初始快照。</div>`
    : '';
  const errorBanner = state.error
    ? `<div class="card error small">轮询异常：${esc(state.error)}</div>`
    : '';
  const toastBanner = state.toast
    ? `<div class="toast ${esc(state.toast.kind)}">${esc(state.toast.text)}</div>`
    : '';
  const bannerSlot = document.getElementById('banner-slot');
  if (bannerSlot) {
    bannerSlot.innerHTML = `${toastBanner}${passiveNotice}${errorBanner}${cacheAlertBanner}`;
  }

  const stackedSegments = breakdown
    .map((b) => {
      const w =
        metrics.currentContextTokens > 0
          ? Math.max(1.5, (b.tokens / metrics.currentContextTokens) * 100)
          : 0;
      return `<div class="seg" style="width:${w.toFixed(2)}%;background:${b.color}" title="${esc(b.label)}: ${fmtExact(b.tokens)}"></div>`;
    })
    .join('');

  const breakdownRows = breakdown
    .map((b) => {
      const share =
        metrics.currentContextTokens > 0
          ? Math.round((b.tokens / metrics.currentContextTokens) * 100)
          : 0;
      return `
        <div class="bd-row">
          <div class="bd-left">
            <span class="dot" style="background:${b.color}"></span>
            <span class="bd-label">${esc(b.label)}</span>
          </div>
          <div class="bd-right">
            <span class="mono">${fmtNum(b.tokens)}</span>
            <span class="muted small">${share}%</span>
          </div>
        </div>
      `;
    })
    .join('');

  const heavyRows =
    topHeavySteps.length === 0
      ? `<div class="muted small">暂无步骤明细</div>`
      : topHeavySteps
          .map((s) => {
            const clickable = Boolean(s.fileUri);
            const openTag = clickable
              ? `<span class="open-hint" title="在右侧辅助面板打开文件">打开 ↗</span>`
              : '';
            const truncBadge =
              s.truncatedBytes > 0
                ? `<span class="muted small">含截断 ${fmtNum(s.truncatedBytes)}B</span>`
                : '';
            return `
              <div class="heavy-item ${clickable ? 'clickable' : ''}" ${clickable ? `data-file-uri="${esc(s.fileUri)}" role="button" tabindex="0"` : ''}>
                <div class="heavy-top">
                  <span class="badge cat-${esc(s.category.toLowerCase())}">${esc(s.category)}</span>
                  <span class="heavy-label" title="${esc(s.filePath || s.label)}">#${s.stepIndex} ${esc(s.label)}</span>
                  ${openTag}
                  <span class="mono heavy-tok">~${fmtNum(s.estTokens)}</span>
                </div>
                <div class="heavy-preview-row">
                  <span class="heavy-preview">${esc(s.preview || '—')}</span>
                  ${truncBadge}
                </div>
              </div>
            `;
          })
          .join('');

  const scopeToggle = hasCompaction
    ? `
      <div class="scope-tabs" role="tablist" aria-label="统计范围">
        <button class="scope-tab ${effectiveScopeKey === 'active' ? 'active' : ''}" data-scope="active">压缩后窗口</button>
        <button class="scope-tab ${effectiveScopeKey === 'full' ? 'active' : ''}" data-scope="full">全会话历史</button>
      </div>
    `
    : '';

  const compactLabel =
    state.compactStatus === 'sending'
      ? '发送中...'
      : state.compactStatus === 'sent'
        ? '已发送 /compact ✓'
        : '发送 /compact';
  const compactBtn = state.canMessage
    ? `<button id="btn-compact" class="btn primary" ${state.compactStatus !== 'idle' ? 'disabled' : ''}>${compactLabel}</button>`
    : '';

  const contextBtn = state.canUpdateModelContext
    ? `<button id="btn-attach-ctx" class="btn ${state.contextAttached ? 'attached' : 'ghost'}" title="将当前上下文诊断摘要附带到下一条发送给 Agent 的消息">${state.contextAttached ? '已附带诊断 · 清除' : '附带诊断到消息'}</button>`
    : '';

  const heroActions =
    compactBtn || contextBtn
      ? `<div class="hero-actions">${contextBtn}${compactBtn}</div>`
      : '';

  const subagentSection =
    subagents.length > 0
      ? `
        <section class="card">
          <div class="sec-head">
            <span class="sec-title">关联子代理 (${subagents.length})</span>
            <span class="muted small">合计 ${fmtNum(metrics.subagentTotalTokens)} tokens</span>
          </div>
          <div class="subagent-list">
            ${subagents
              .map(
                (sub) => `
              <button class="subagent-item" data-sub-id="${esc(sub.id)}" title="点击切换到该子代理会话">
                <div class="subagent-top">
                  <span class="badge cat-sub">${esc(sub.role)}</span>
                  <span class="heavy-label">${esc(sub.title)}</span>
                  <span class="mono heavy-tok">${fmtNum(sub.currentTokens)}</span>
                </div>
                <div class="subagent-meta muted small">
                  <span>${esc(sub.model)}</span>
                  <span>${sub.turns} 轮 · 输出 ${fmtNum(sub.totalOutput)}</span>
                </div>
              </button>
            `,
              )
              .join('')}
          </div>
        </section>
      `
      : '';

  const dashboardSlot = document.getElementById('dashboard-slot');
  if (dashboardSlot) {
    dashboardSlot.innerHTML = `
      <div class="col-primary">
        <section class="card hero">
          <div class="hero-head">
            <div>
              <div class="muted small">当前真实上下文占用</div>
              <div class="hero-num">
                <span class="mono big">${fmtNum(metrics.currentContextTokens)}</span>
                <span class="muted"> / ${fmtNum(budget)}</span>
                <span class="pct ${health.cls}">${Math.round(usageRatio * 100)}%</span>
              </div>
            </div>
            <span class="status-pill ${health.cls}">${health.label}</span>
          </div>

          <div class="progress-track">
            <div class="progress-fill ${health.cls}" style="width:${usagePctClamped}%"></div>
          </div>

          <div class="hero-sub">
            <span>精确值：<b class="mono">${fmtExact(metrics.currentContextTokens)}</b> (占模型上限 ${hardPct}%)</span>
            <span>步骤：<b class="mono">${metrics.stepCount}</b></span>
          </div>
          ${runwayText ? `<div class="runway-strip">${esc(runwayText)}</div>` : ''}

          <div class="kpi-grid">
            <div class="kpi ${metrics.cacheAlert?.dropped ? 'kpi-alert' : ''}">
              <div class="kpi-k">缓存命中率（最新 / 均值）</div>
              <div class="kpi-v mono">${fmtPct(metrics.latestCacheHitRate)} <span class="muted small">/ ${fmtPct(metrics.sessionCacheHitRate)}</span></div>
              <div class="kpi-s muted">命中 ${fmtNum(metrics.latestCacheRead)}</div>
            </div>
            <div class="kpi">
              <div class="kpi-k">最新增量输入</div>
              <div class="kpi-v mono">+${fmtNum(metrics.latestUncachedInput)}</div>
              <div class="kpi-s muted">Prompt ${fmtNum(metrics.latestPromptTokens)} · 输出 ${fmtNum(metrics.latestOutput)}</div>
            </div>
            <div class="kpi">
              <div class="kpi-k">轮次 / 工具</div>
              <div class="kpi-v mono">${metrics.modelTurns} / ${metrics.toolCallCount}</div>
              <div class="kpi-s muted">压缩 ${metrics.compactionCount} 次${metrics.subagentCount > 0 ? ` · 子代理 ${metrics.subagentCount}` : ''}</div>
            </div>
            <div class="kpi">
              <div class="kpi-k">会话累计消耗</div>
              <div class="kpi-v mono">${fmtNum(metrics.totalOutput)} <span class="muted small">输出</span></div>
              <div class="kpi-s muted">累计新输入 ${fmtNum(metrics.totalUncachedInput)}</div>
            </div>
          </div>

          ${heroActions}
        </section>

        <section class="card">
          <div class="sec-head">
            <span class="sec-title">上下文构成占比</span>
            ${scopeToggle || `<span class="muted small">归一化对齐真实总 Token</span>`}
          </div>
          <div class="stacked-bar">${stackedSegments}</div>
          <div class="bd-list">${breakdownRows}</div>
        </section>
      </div>

      <div class="col-secondary">
        <section class="card">
          <div class="sec-head">
            <span class="sec-title">逐轮增长趋势</span>
            <span class="muted small">最近 ${series.length} 次模型调用（悬停查看详情）</span>
          </div>
          ${renderSparkline(series, budget)}
        </section>

        <section class="card">
          <div class="sec-head">
            <span class="sec-title">最占上下文的步骤 (Top 6)</span>
            <span class="muted small">${hasCompaction ? (effectiveScopeKey === 'active' ? '当前窗口' : '全会话') : '点击带路径步骤可打开文件'}</span>
          </div>
          <div class="heavy-list">${heavyRows}</div>
        </section>

        ${subagentSection}
      </div>
    `;
  }

  bindSparklineTooltip(series);

  document.querySelectorAll('[data-budget]').forEach((el) => {
    el.addEventListener('click', () => {
      const raw = el.getAttribute('data-budget');
      if (raw === 'auto') {
        state.budgetLockedByUser = false;
        state.budgetTokens = recommendedBudget;
        persistPrefs({ budgetLockedByUser: false, budgetTokens: null });
      } else {
        const val = Number(raw) || 200_000;
        state.budgetTokens = val;
        state.budgetLockedByUser = true;
        persistPrefs({ budgetLockedByUser: true, budgetTokens: val });
      }
      render(true);
    });
  });

  document.querySelectorAll('[data-scope]').forEach((el) => {
    el.addEventListener('click', () => {
      const mode = el.getAttribute('data-scope') === 'full' ? 'full' : 'active';
      if (state.scopeMode !== mode) {
        state.scopeMode = mode;
        persistPrefs({ scopeMode: mode });
        render(true);
      }
    });
  });

  document.querySelectorAll('[data-file-uri]').forEach((el) => {
    const openFile = async () => {
      const uri = el.getAttribute('data-file-uri');
      if (!uri) return;
      try {
        const res = await app.request(
          {
            method: 'com.google.antigravity/toggle-aux-pane',
            params: { tabType: 'fileView', uri },
          },
          McpUiOpenLinkResultSchema,
        );
        if (res?.isError) {
          showToast('当前视图无法直接打开该文件（请确认文件在工作区内且位于辅助面板）', 'warn');
        } else {
          showToast('已在辅助面板打开文件', 'ok', 2000);
        }
      } catch {
        showToast('当前宿主视图不支持直接打开文件', 'warn');
      }
    };
    el.addEventListener('click', openFile);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openFile();
      }
    });
  });

  document.querySelectorAll('[data-sub-id]').forEach((el) => {
    el.addEventListener('click', () => {
      const subId = el.getAttribute('data-sub-id');
      if (!subId) return;
      state.selectedConvId = subId;
      state.contextAttached = false;
      pollNow(true);
    });
  });

  document.getElementById('btn-attach-ctx')?.addEventListener('click', async () => {
    try {
      if (state.contextAttached) {
        await app.updateModelContext({ content: [] });
        state.contextAttached = false;
        showToast('已清除附带的上下文诊断', 'info', 2000);
      } else {
        const markdown = buildDiagnosticMarkdown(state.data);
        await app.updateModelContext({
          content: [{ type: 'text', text: markdown }],
        });
        state.contextAttached = true;
        showToast('已附带诊断快照，发送下一条消息时会自动带给 Agent', 'ok');
      }
    } catch (err) {
      showToast(`附带诊断失败：${err?.message || String(err)}`, 'error');
    }
  });

  document.getElementById('btn-compact')?.addEventListener('click', async () => {
    if (state.compactStatus !== 'idle') return;
    state.compactStatus = 'sending';
    render(true);
    try {
      const res = await app.sendMessage({
        role: 'user',
        content: [{ type: 'text', text: '/compact' }],
      });
      if (res?.isError) {
        state.compactStatus = 'idle';
        showToast('宿主拒绝发送 /compact', 'warn');
      } else {
        state.compactStatus = 'sent';
        render(true);
        if (state.compactResetTimer) clearTimeout(state.compactResetTimer);
        state.compactResetTimer = setTimeout(() => {
          state.compactStatus = 'idle';
          render(true);
        }, 3500);
      }
    } catch (err) {
      state.compactStatus = 'idle';
      state.error = err?.message || String(err);
      render(true);
    }
  });

  if (prevScrollY > 0) {
    window.scrollTo(0, prevScrollY);
  }
}

function hydratePreferences(prefs) {
  if (!prefs || state.prefsHydrated) return;
  state.prefsHydrated = true;
  if (typeof prefs.autoRefresh === 'boolean') {
    state.autoRefresh = prefs.autoRefresh;
  }
  if (typeof prefs.pollIntervalMs === 'number' && prefs.pollIntervalMs >= 1000) {
    state.pollIntervalMs = prefs.pollIntervalMs;
  }
  if (prefs.scopeMode === 'active' || prefs.scopeMode === 'full') {
    state.scopeMode = prefs.scopeMode;
  }
  if (prefs.budgetLockedByUser && typeof prefs.budgetTokens === 'number') {
    state.budgetLockedByUser = true;
    state.budgetTokens = prefs.budgetTokens;
  }
}

function applySnapshot(payload) {
  if (!payload) return;
  if (payload.preferences) {
    hydratePreferences(payload.preferences);
  }
  state.data = payload;
  state.error = null;
  state.lastCheckedAt = new Date().toISOString();
  state.pollCount += 1;
  if (!state.budgetLockedByUser && payload.conversation) {
    state.budgetTokens =
      payload.conversation.recommendedBudget ||
      payload.conversation.defaultWindow ||
      200_000;
  }
  render(false);
}

async function callWithTimeout(toolName, args, timeoutMs = 8000) {
  return Promise.race([
    app.callServerTool({ name: toolName, arguments: args }),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`调用 ${toolName} 超时 (${timeoutMs}ms)`)), timeoutMs),
    ),
  ]);
}

async function pollNow(manual = false) {
  if (state.polling || !state.canServerTools) return;
  if (!manual && state.convMenuOpen) {
    state.deferredPollAfterMenu = true;
    schedulePoll();
    return;
  }
  state.polling = true;
  if (manual) updateLiveStrip(true);
  const args = state.selectedConvId ? { conversationId: state.selectedConvId } : {};
  try {
    let res = await callWithTimeout('get_context_snapshot', args);
    let snap = !res?.isError ? extractSnapshot(res) : null;

    if (!snap) {
      res = await callWithTimeout('open_context_monitor', args);
      snap = !res?.isError ? extractSnapshot(res) : null;
    }

    if (snap) {
      applySnapshot(snap);
    } else {
      const detail = res?.content?.[0]?.text || '服务端未返回有效快照数据';
      state.error = detail;
      state.lastCheckedAt = new Date().toISOString();
    }
  } catch (err) {
    state.error = err?.message || String(err);
    state.lastCheckedAt = new Date().toISOString();
  } finally {
    state.polling = false;
    if (!state.convMenuOpen) {
      render(false);
    } else {
      state.pendingRender = true;
    }
    schedulePoll();
  }
}

function schedulePoll() {
  if (state.timerId) {
    clearTimeout(state.timerId);
    state.timerId = null;
  }
  if (state.autoRefresh && state.canServerTools) {
    state.timerId = setTimeout(() => {
      pollNow(false);
    }, state.pollIntervalMs);
  }
}

function applyTheme(ctx) {
  if (!ctx) return;
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  if (ctx.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts);
}

app.ontoolinput = () => {
  render(false);
};

app.ontoolresult = (result) => {
  const snap = extractSnapshot(result);
  if (snap) {
    applySnapshot(snap);
  }
  schedulePoll();
};

app.onhostcontextchanged = (ctx) => {
  applyTheme(ctx);
};

async function init() {
  render(true);
  await app.connect();
  applyTheme(app.getHostContext());
  const caps = app.getHostCapabilities();
  state.canMessage = Boolean(caps?.message);
  state.canUpdateModelContext = Boolean(caps?.updateModelContext);
  state.canServerTools = caps?.serverTools !== false;
  if (!state.data && state.canServerTools) {
    await pollNow(false);
  } else {
    render(true);
    schedulePoll();
  }
}

init().catch((err) => {
  state.error = err?.message || String(err);
  render(true);
});
