import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const UUID_REGEX = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const PREAMBLE_LINE_RE = /^(?:Created At|Completed At):\s*\d{4}-\d{2}-\d{2}T[^\r\n]*$/i;

export function estimateCharsToTokens(text) {
  if (!text) return 0;
  let cjk = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (
      (code >= 0x4e00 && code <= 0x9fff) ||
      (code >= 0x3000 && code <= 0x303f) ||
      (code >= 0xff00 && code <= 0xffef)
    ) {
      cjk++;
    }
  }
  const other = text.length - cjk;
  return Math.max(1, Math.round(cjk * 1.15 + other / 3.8));
}

export function estimateTruncatedBytesToTokens(truncatedBytes, sampleText = '') {
  const bytes = Number(truncatedBytes) || 0;
  if (bytes <= 0) return 0;
  if (!sampleText) return Math.round(bytes / 3.6);
  let cjk = 0;
  const len = Math.min(sampleText.length, 600);
  for (let i = 0; i < len; i++) {
    const code = sampleText.charCodeAt(i);
    if (
      (code >= 0x4e00 && code <= 0x9fff) ||
      (code >= 0x3000 && code <= 0x303f) ||
      (code >= 0xff00 && code <= 0xffef)
    ) {
      cjk++;
    }
  }
  const cjkRatio = len > 0 ? cjk / len : 0;
  // UTF-8 CJK ≈ 3 bytes per ~1.15 tokens (~2.6 bytes/token); ASCII ≈ 3.8 bytes/token
  const bytesPerToken = 3.8 - cjkRatio * 1.2;
  return Math.max(1, Math.round(bytes / bytesPerToken));
}

export function extractUserTitle(rawContent) {
  if (!rawContent || typeof rawContent !== 'string') return 'Untitled conversation';
  const match = rawContent.match(/<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/);
  const text = (match ? match[1] : rawContent).replace(/\s+/g, ' ').trim();
  if (!text) return 'Untitled conversation';
  return text.length > 52 ? `${text.slice(0, 52)}...` : text;
}

export function getModelProfile(modelName) {
  const m = (modelName || '').toLowerCase();
  if (m.includes('gemini')) {
    return { hardWindow: 1_000_000, recommendedBudget: 200_000 };
  }
  if (m.includes('claude')) {
    if (m.includes('1m')) {
      return { hardWindow: 1_000_000, recommendedBudget: 200_000 };
    }
    return { hardWindow: 200_000, recommendedBudget: 160_000 };
  }
  if (m.includes('gpt-5')) {
    return { hardWindow: 400_000, recommendedBudget: 200_000 };
  }
  if (m.includes('gpt-4o') || m.includes('gpt-4-turbo')) {
    return { hardWindow: 128_000, recommendedBudget: 100_000 };
  }
  if (m.includes('gpt-4') || /\bo[134]\b/.test(m) || m.includes('o1-') || m.includes('o3-') || m.includes('o4-')) {
    return { hardWindow: 200_000, recommendedBudget: 160_000 };
  }
  if (m.includes('deepseek')) {
    return { hardWindow: 128_000, recommendedBudget: 100_000 };
  }
  return { hardWindow: 200_000, recommendedBudget: 160_000 };
}

export function defaultWindowForModel(modelName) {
  return getModelProfile(modelName).hardWindow;
}

export function parseJsonlSafe(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, 'utf8');
  const lines = raw.split(/\r?\n/);
  const rows = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      rows.push(JSON.parse(trimmed));
    } catch {
      // Ignore partial line while transcript is actively streaming
    }
  }
  return rows;
}

export function unwrapToolArg(val) {
  if (val == null) return '';
  if (typeof val !== 'string') return String(val);
  const trimmed = val.trim();
  if (!trimmed) return '';
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed === 'string') return parsed.trim();
      return trimmed;
    } catch {
      // Keep raw value if not valid JSON
    }
  }
  return trimmed;
}

export function stripToolPreamble(rawText) {
  if (!rawText || typeof rawText !== 'string') return '';
  const lines = rawText.split(/\r?\n/);
  let idx = 0;
  while (idx < lines.length) {
    const line = lines[idx].trim();
    if (!line || PREAMBLE_LINE_RE.test(line)) {
      idx++;
    } else {
      break;
    }
  }
  const rest = lines.slice(idx).join('\n').trim();
  return rest || rawText.trim();
}

export function toSafeFileUri(filePath) {
  if (!filePath || typeof filePath !== 'string') return null;
  const cleaned = filePath.trim();
  if (!cleaned) return null;
  const isWinAbs = /^[a-zA-Z]:[\\/]/.test(cleaned);
  const isPosixAbs = cleaned.startsWith('/');
  if (!isWinAbs && !isPosixAbs) return null;
  try {
    if (isWinAbs && process.platform !== 'win32') {
      const normalized = cleaned.replace(/\\/g, '/');
      return `file:///${encodeURI(normalized)}`;
    }
    return pathToFileURL(cleaned).href;
  } catch {
    return null;
  }
}

function basenameCrossPlatform(p) {
  if (!p) return '';
  const parts = p.split(/[\\/]/).filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : p;
}

export function describeToolCall(call) {
  const name = call?.name || 'tool';
  const args = call?.args && typeof call.args === 'object' ? call.args : {};

  const rawPath = unwrapToolArg(
    args.Path ?? args.path ?? args.TargetFile ?? args.file_path ?? args.FilePath ?? '',
  );
  const fileUri = toSafeFileUri(rawPath);
  const fileBase = rawPath ? basenameCrossPlatform(rawPath) : '';

  let detail = '';
  if (fileBase) {
    detail = fileBase;
  } else if (args.toolSummary) {
    detail = unwrapToolArg(args.toolSummary);
  } else if (args.CommandLine || args.command) {
    detail = unwrapToolArg(args.CommandLine ?? args.command).slice(0, 42);
  } else if (args.Role || args.TypeName) {
    detail = unwrapToolArg(args.Role ?? args.TypeName);
  } else if (args.query || args.Query || args.Pattern) {
    detail = unwrapToolArg(args.query ?? args.Query ?? args.Pattern).slice(0, 42);
  } else if (args.focus) {
    detail = unwrapToolArg(args.focus).slice(0, 42);
  }

  const label = detail ? `${name} · ${detail}` : name;
  return {
    name,
    label,
    detail,
    filePath: rawPath || null,
    fileUri,
    role: args.Role ? unwrapToolArg(args.Role) : null,
    typeName: args.TypeName ? unwrapToolArg(args.TypeName) : null,
  };
}

function buildBreakdown(currentContextTokens, baseOverheadTokens, weights) {
  const clampedBase = Math.max(0, Math.min(currentContextTokens, baseOverheadTokens));
  const dynamicBudget = Math.max(0, currentContextTokens - clampedBase);
  const weightSum = weights.user + weights.tool + weights.assistant + weights.system;
  const scale = weightSum > 0 ? dynamicBudget / weightSum : 0;

  return [
    {
      key: 'system',
      label: 'System, Rules & Tools Schema',
      tokens: Math.round(clampedBase + weights.system * scale),
      color: '#6366f1',
    },
    {
      key: 'tool',
      label: 'Tool Outputs & File Reads',
      tokens: Math.round(weights.tool * scale),
      color: '#f59e0b',
    },
    {
      key: 'assistant',
      label: 'Agent Replies & Thinking',
      tokens: Math.round(weights.assistant * scale),
      color: '#10b981',
    },
    {
      key: 'user',
      label: 'User Messages',
      tokens: Math.round(weights.user * scale),
      color: '#3b82f6',
    },
  ].filter((b) => b.tokens > 0 || currentContextTokens === 0);
}

function createEmptyWeights() {
  return { user: 0, tool: 0, assistant: 0, system: 0 };
}

function sortTopHeavy(candidates, limit = 6) {
  return candidates
    .filter((s) => s.estTokens > 0)
    .sort((a, b) => b.estTokens - a.estTokens)
    .slice(0, limit);
}

function computeCacheAlert(series) {
  if (!series || series.length < 3) {
    return { dropped: false };
  }
  const latest = series[series.length - 1];
  if (!latest || latest.compacted || latest.promptTokens < 5000) {
    return { dropped: false };
  }
  const latestRate = latest.promptTokens > 0 ? latest.cacheRead / latest.promptTokens : 0;

  // Look at up to 5 previous turns (skip turn 1 where cache is cold)
  const history = [];
  for (let i = series.length - 2; i >= 0 && history.length < 5; i--) {
    const pt = series[i];
    if (pt.turn <= 1 || pt.promptTokens < 2000) continue;
    history.push(pt.cacheRead / pt.promptTokens);
    if (pt.compacted) break;
  }
  if (history.length === 0) return { dropped: false };

  const prevAvgRate = history.reduce((sum, v) => sum + v, 0) / history.length;
  const drop = prevAvgRate - latestRate;
  if (prevAvgRate >= 0.45 && drop >= 0.25) {
    return {
      dropped: true,
      prevAvgRate,
      latestRate,
      dropPoints: Math.round(drop * 100),
      turn: latest.turn,
      reasonHint: '可能发生前缀失效、模型切换或服务端缓存过期',
    };
  }
  return { dropped: false };
}

function computeGrowthRate(series) {
  if (!series || series.length < 2) {
    return { avgGrowthPerTurn: 0, sampleTurns: 0 };
  }
  const deltas = [];
  for (let i = series.length - 1; i >= 1 && deltas.length < 5; i--) {
    const curr = series[i];
    const prev = series[i - 1];
    if (curr.compacted) break;
    const delta = curr.promptTokens - prev.promptTokens;
    if (delta > 0) {
      deltas.push(delta);
    }
  }
  if (deltas.length === 0) {
    return { avgGrowthPerTurn: 0, sampleTurns: 0 };
  }
  const avg = Math.round(deltas.reduce((a, b) => a + b, 0) / deltas.length);
  return { avgGrowthPerTurn: avg, sampleTurns: deltas.length };
}

function extractSubagentIds(text, selfConvId) {
  if (!text || typeof text !== 'string') return [];
  const matches = text.match(UUID_REGEX) || [];
  const seen = new Set();
  const ids = [];
  for (const raw of matches) {
    const id = raw.toLowerCase();
    if (id === String(selfConvId || '').toLowerCase() || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

export function createAnalyzer(options = {}) {
  const brainDir =
    options.brainDir ||
    process.env.ANTIGRAVITY_BRAIN_DIR ||
    path.join(os.homedir(), '.gemini', 'antigravity', 'brain');

  const metaCache = new Map();
  const snapshotCache = new Map();
  const stats = {
    metaParses: 0,
    metaCacheHits: 0,
    snapshotParses: 0,
    snapshotCacheHits: 0,
  };

  function getTranscriptPaths(convId) {
    const logsDir = path.join(brainDir, convId, '.system_generated', 'logs');
    return {
      transcriptPath: path.join(logsDir, 'transcript.jsonl'),
      fullPath: path.join(logsDir, 'transcript_full.jsonl'),
    };
  }

  function readConversationMeta(convId, transcriptPath, stat) {
    const cached = metaCache.get(convId);
    if (cached && cached.mtimeMs === stat.mtimeMs && cached.sizeBytes === stat.size) {
      stats.metaCacheHits++;
      return cached.meta;
    }

    stats.metaParses++;
    const rows = parseJsonlSafe(transcriptPath);
    let title = 'Untitled conversation';
    let model = 'unknown';
    let currentTokens = 0;
    let promptTokens = 0;
    let totalOutput = 0;
    let totalUncachedInput = 0;
    let turns = 0;

    for (const r of rows) {
      if (title === 'Untitled conversation' && r.type === 'USER_INPUT' && r.content) {
        title = extractUserTitle(r.content);
      }
      if (r.type === 'PLANNER_RESPONSE') {
        turns++;
        if (r.model) model = r.model;
        const inp = Number(r.input_tokens) || 0;
        const cache = Number(r.cache_read_tokens) || 0;
        const out = Number(r.output_tokens) || 0;
        totalUncachedInput += inp;
        totalOutput += out;
        const pTotal = inp + cache;
        const total = pTotal + out;
        if (pTotal > 0) promptTokens = pTotal;
        if (total > 0) currentTokens = total;
      }
    }

    const meta = {
      id: convId,
      title,
      model,
      currentTokens,
      promptTokens,
      totalOutput,
      totalUncachedInput,
      turns,
      updatedAt: new Date(stat.mtimeMs).toISOString(),
      sizeBytes: stat.size,
      mtimeMs: stat.mtimeMs,
    };

    metaCache.set(convId, { mtimeMs: stat.mtimeMs, sizeBytes: stat.size, meta });
    return meta;
  }

  function discoverConversations(limit = 30) {
    if (!fs.existsSync(brainDir)) return [];
    const entries = fs.readdirSync(brainDir, { withFileTypes: true });
    const found = [];

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const convId = entry.name;
      const { transcriptPath } = getTranscriptPaths(convId);
      if (!fs.existsSync(transcriptPath)) continue;
      try {
        const stat = fs.statSync(transcriptPath);
        found.push({
          id: convId,
          transcriptPath,
          stat,
        });
      } catch {
        // Skip inaccessible directories
      }
    }

    found.sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs);
    return found.slice(0, limit).map((item) => {
      const meta = readConversationMeta(item.id, item.transcriptPath, item.stat);
      return {
        id: meta.id,
        title: meta.title,
        model: meta.model,
        currentTokens: meta.currentTokens,
        turns: meta.turns,
        updatedAt: meta.updatedAt,
        sizeBytes: meta.sizeBytes,
      };
    });
  }

  function resolveSubagents(subagentHints, selfConvId) {
    if (!subagentHints || subagentHints.size === 0) return [];
    const results = [];
    for (const [subId, hint] of subagentHints.entries()) {
      const { transcriptPath } = getTranscriptPaths(subId);
      if (!fs.existsSync(transcriptPath)) continue;
      try {
        const stat = fs.statSync(transcriptPath);
        const meta = readConversationMeta(subId, transcriptPath, stat);
        if (meta.id === selfConvId) continue;
        results.push({
          id: meta.id,
          role: hint.role || hint.typeName || 'Subagent',
          typeName: hint.typeName || 'subagent',
          title: meta.title,
          model: meta.model,
          currentTokens: meta.currentTokens,
          totalOutput: meta.totalOutput,
          totalUncachedInput: meta.totalUncachedInput,
          turns: meta.turns,
          updatedAt: meta.updatedAt,
          mtimeMs: stat.mtimeMs,
          sizeBytes: stat.size,
        });
      } catch {
        // Ignore unreadable subagent dir
      }
    }
    results.sort((a, b) => b.currentTokens - a.currentTokens);
    return results;
  }

  function parseConversationCore(selectedMeta, transcriptPath, stat, fullStat) {
    const rows = parseJsonlSafe(transcriptPath);

    let model = selectedMeta.model || 'unknown';
    let latestInput = 0;
    let latestCacheRead = 0;
    let latestOutput = 0;
    let latestTurnAt = null;
    let firstTurnInput = null;
    let firstUserEstTokens = 0;

    let totalUncachedInput = 0;
    let totalCacheRead = 0;
    let totalOutput = 0;
    let modelTurns = 0;
    let userTurns = 0;
    let toolCallCount = 0;
    let compactionCount = 0;

    const series = [];
    const fullWeights = createEmptyWeights();
    const fullHeavyCandidates = [];

    let activeWeights = createEmptyWeights();
    let activeHeavyCandidates = [];
    let activeStepCount = 0;
    let activeBaseOverhead = null;
    let awaitingPostCompactBase = false;

    let pendingToolCalls = [];
    let prevPromptTokens = 0;
    const subagentHints = new Map();

    for (const row of rows) {
      const type = row.type || 'UNKNOWN';
      const isExplicitCompaction = /COMPACT/i.test(type);

      if (isExplicitCompaction) {
        compactionCount++;
        activeWeights = createEmptyWeights();
        activeHeavyCandidates = [];
        activeStepCount = 0;
        activeBaseOverhead = null;
        awaitingPostCompactBase = true;
        prevPromptTokens = 0;
        continue;
      }

      if (type === 'USER_INPUT') {
        userTurns++;
        activeStepCount++;
        const text = typeof row.content === 'string' ? row.content : '';
        const est = estimateCharsToTokens(text);
        if (userTurns === 1) firstUserEstTokens = est;
        fullWeights.user += est;
        activeWeights.user += est;
        const item = {
          stepIndex: row.step_index ?? 0,
          category: 'User',
          label: 'User message',
          estTokens: est,
          preview: extractUserTitle(text),
          createdAt: row.created_at || null,
          filePath: null,
          fileUri: null,
        };
        fullHeavyCandidates.push(item);
        activeHeavyCandidates.push(item);
      } else if (type === 'PLANNER_RESPONSE') {
        modelTurns++;
        const rowModel = row.model || model;
        if (row.model) model = row.model;

        const inp = Number(row.input_tokens) || 0;
        const cache = Number(row.cache_read_tokens) || 0;
        const out = Number(row.output_tokens) || 0;
        const promptTotal = inp + cache;
        const postTotal = promptTotal + out;

        if (firstTurnInput === null && promptTotal > 0) {
          firstTurnInput = promptTotal;
        }

        // Accurate compaction detection based on prompt-to-prompt drop (excludes ephemeral thinking output)
        const compacted =
          prevPromptTokens >= 4000 &&
          promptTotal > 0 &&
          promptTotal < prevPromptTokens * 0.72;

        if (compacted) {
          compactionCount++;
          activeWeights = createEmptyWeights();
          activeHeavyCandidates = [];
          activeStepCount = 0;
          activeBaseOverhead = promptTotal;
          awaitingPostCompactBase = false;
        } else if (awaitingPostCompactBase && promptTotal > 0) {
          activeBaseOverhead = promptTotal;
          awaitingPostCompactBase = false;
        }

        activeStepCount++;

        if (promptTotal > 0) {
          prevPromptTokens = promptTotal;
        }

        totalUncachedInput += inp;
        totalCacheRead += cache;
        totalOutput += out;

        if (promptTotal > 0 || out > 0) {
          latestInput = inp;
          latestCacheRead = cache;
          latestOutput = out;
          latestTurnAt = row.created_at || null;
          series.push({
            turn: modelTurns,
            stepIndex: row.step_index ?? modelTurns,
            model: rowModel,
            promptTokens: promptTotal,
            cacheRead: cache,
            uncachedInput: inp,
            output: out,
            total: postTotal,
            cacheHitRate: promptTotal > 0 ? cache / promptTotal : 0,
            compacted,
            createdAt: row.created_at || null,
          });
        }

        const calls = Array.isArray(row.tool_calls) ? row.tool_calls : [];
        toolCallCount += calls.length;
        pendingToolCalls = calls.map((c) => describeToolCall(c));

        const replyText = [row.content || '', row.thinking || ''].join('\n');
        const est = out > 0 ? out : estimateCharsToTokens(replyText);
        fullWeights.assistant += est;
        activeWeights.assistant += est;
        if (est > 0) {
          const item = {
            stepIndex: row.step_index ?? 0,
            category: 'Agent',
            label: calls.length > 0 ? `Reply + ${calls.length} tool call(s)` : 'Agent reply',
            estTokens: est,
            preview: (row.content || row.thinking || calls.map((c) => c.name).join(', '))
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 96),
            createdAt: row.created_at || null,
            filePath: null,
            fileUri: null,
          };
          fullHeavyCandidates.push(item);
          activeHeavyCandidates.push(item);
        }
      } else if (type === 'SYSTEM_MESSAGE') {
        activeStepCount++;
        const text = typeof row.content === 'string' ? row.content : '';
        const est = estimateCharsToTokens(text);
        fullWeights.system += est;
        activeWeights.system += est;
      } else {
        activeStepCount++;
        const rawText = typeof row.content === 'string' ? row.content : '';
        const cleanText = stripToolPreamble(rawText);

        let truncatedExtra = 0;
        const truncMatch = rawText.match(/<truncated (\d+) bytes>/);
        if (truncMatch) {
          truncatedExtra = estimateTruncatedBytesToTokens(Number(truncMatch[1]), cleanText);
        }

        const est = estimateCharsToTokens(cleanText) + truncatedExtra;
        fullWeights.tool += est;
        activeWeights.tool += est;

        const toolDesc =
          pendingToolCalls.length > 0
            ? pendingToolCalls.shift()
            : { name: type, label: type, filePath: null, fileUri: null, role: null, typeName: null };

        if (toolDesc.name === 'invoke_subagent' || toolDesc.name === 'send_message') {
          const ids = extractSubagentIds(rawText, selectedMeta.id);
          for (const id of ids) {
            if (!subagentHints.has(id)) {
              subagentHints.set(id, {
                role: toolDesc.role,
                typeName: toolDesc.typeName,
              });
            }
          }
        }

        const preview = cleanText.replace(/\s+/g, ' ').trim().slice(0, 110);
        const item = {
          stepIndex: row.step_index ?? 0,
          category: 'Tool',
          toolName: toolDesc.name,
          label: toolDesc.label,
          estTokens: est,
          preview,
          createdAt: row.created_at || null,
          filePath: toolDesc.filePath,
          fileUri: toolDesc.fileUri,
          truncatedBytes: truncMatch ? Number(truncMatch[1]) : 0,
        };
        fullHeavyCandidates.push(item);
        activeHeavyCandidates.push(item);
      }
    }

    const latestPromptTokens = latestInput + latestCacheRead;
    const currentContextTokens = latestPromptTokens + latestOutput;
    const profile = getModelProfile(model);

    const fullBaseOverhead =
      firstTurnInput !== null
        ? Math.max(0, Math.min(currentContextTokens, firstTurnInput - firstUserEstTokens))
        : 0;
    const effectiveActiveBase =
      activeBaseOverhead !== null ? activeBaseOverhead : fullBaseOverhead;

    const activeBreakdown = buildBreakdown(
      currentContextTokens,
      effectiveActiveBase,
      activeWeights,
    );
    const fullBreakdown = buildBreakdown(currentContextTokens, fullBaseOverhead, fullWeights);

    const activeTopHeavy = sortTopHeavy(activeHeavyCandidates, 6);
    const fullTopHeavy = sortTopHeavy(fullHeavyCandidates, 6);

    const latestCacheHitRate =
      latestPromptTokens > 0 ? latestCacheRead / latestPromptTokens : 0;
    const sessionPromptTotal = totalUncachedInput + totalCacheRead;
    const sessionCacheHitRate =
      sessionPromptTotal > 0 ? totalCacheRead / sessionPromptTotal : 0;

    const cacheAlert = computeCacheAlert(series);
    const growth = computeGrowthRate(series);

    return {
      conversation: {
        id: selectedMeta.id,
        title: selectedMeta.title,
        model,
        defaultWindow: profile.hardWindow,
        recommendedBudget: profile.recommendedBudget,
        updatedAt: stat ? stat.mtime.toISOString() : selectedMeta.updatedAt,
        transcriptBytes: stat ? stat.size : 0,
        fullTranscriptBytes: fullStat ? fullStat.size : 0,
      },
      metrics: {
        currentContextTokens,
        latestPromptTokens,
        latestUncachedInput: latestInput,
        latestCacheRead,
        latestOutput,
        latestCacheHitRate,
        latestTurnAt,
        totalUncachedInput,
        totalCacheRead,
        totalOutput,
        sessionCacheHitRate,
        modelTurns,
        userTurns,
        toolCallCount,
        compactionCount,
        stepCount: rows.length,
        activeStepCount,
        avgGrowthPerTurn: growth.avgGrowthPerTurn,
        growthSampleTurns: growth.sampleTurns,
        cacheAlert,
      },
      breakdown: activeBreakdown,
      topHeavySteps: activeTopHeavy,
      scopes: {
        active: {
          breakdown: activeBreakdown,
          topHeavySteps: activeTopHeavy,
          stepCount: activeStepCount,
        },
        full: {
          breakdown: fullBreakdown,
          topHeavySteps: fullTopHeavy,
          stepCount: rows.length,
        },
      },
      series: series.slice(-40),
      subagentHints,
    };
  }

  function analyzeConversation(convId) {
    const conversations = discoverConversations(30);
    if (conversations.length === 0) {
      return {
        ok: false,
        error: `No transcripts found in ${brainDir}`,
        conversations: [],
        generatedAt: new Date().toISOString(),
        revision: 'empty',
      };
    }

    let selectedMeta =
      (convId && conversations.find((c) => c.id === convId)) || null;
    if (!selectedMeta && convId && !/[\\/]/.test(convId) && convId !== '.' && convId !== '..') {
      const explicitPaths = getTranscriptPaths(convId);
      if (fs.existsSync(explicitPaths.transcriptPath)) {
        try {
          const explicitStat = fs.statSync(explicitPaths.transcriptPath);
          const m = readConversationMeta(convId, explicitPaths.transcriptPath, explicitStat);
          selectedMeta = {
            id: m.id,
            title: m.title,
            model: m.model,
            currentTokens: m.currentTokens,
            turns: m.turns,
            updatedAt: m.updatedAt,
            sizeBytes: m.sizeBytes,
          };
        } catch {
          // Fall back to latest active conversation
        }
      }
    }
    if (!selectedMeta) {
      selectedMeta = conversations[0];
    }
    const { transcriptPath, fullPath } = getTranscriptPaths(selectedMeta.id);

    const stat = fs.existsSync(transcriptPath) ? fs.statSync(transcriptPath) : null;
    const fullStat = fs.existsSync(fullPath) ? fs.statSync(fullPath) : null;
    const mtimeMs = stat ? stat.mtimeMs : 0;
    const sizeBytes = stat ? stat.size : 0;
    const fullSizeBytes = fullStat ? fullStat.size : 0;

    let core;
    const cached = snapshotCache.get(selectedMeta.id);
    if (
      cached &&
      cached.mtimeMs === mtimeMs &&
      cached.sizeBytes === sizeBytes &&
      cached.fullSizeBytes === fullSizeBytes
    ) {
      stats.snapshotCacheHits++;
      core = cached.core;
    } else {
      stats.snapshotParses++;
      core = parseConversationCore(selectedMeta, transcriptPath, stat, fullStat);
      snapshotCache.set(selectedMeta.id, {
        mtimeMs,
        sizeBytes,
        fullSizeBytes,
        core,
      });
    }

    const subagentsRaw = resolveSubagents(core.subagentHints, selectedMeta.id);
    const subagentSig = subagentsRaw.map((s) => `${s.id}:${s.mtimeMs}:${s.sizeBytes}`).join(',');
    const subagents = subagentsRaw.map(({ mtimeMs: _m, sizeBytes: _s, ...rest }) => rest);
    const subagentTotalTokens = subagents.reduce((sum, s) => sum + (s.currentTokens || 0), 0);

    const convListSig = conversations
      .slice(0, 10)
      .map((c) => `${c.id.slice(0, 6)}:${c.sizeBytes}`)
      .join('|');
    const revision = `${selectedMeta.id}:${mtimeMs}:${sizeBytes}:${subagentSig}:${convListSig}`;

    return {
      ok: true,
      generatedAt: new Date().toISOString(),
      revision,
      conversation: core.conversation,
      metrics: {
        ...core.metrics,
        subagentCount: subagents.length,
        subagentTotalTokens,
      },
      breakdown: core.breakdown,
      topHeavySteps: core.topHeavySteps,
      scopes: core.scopes,
      series: core.series,
      subagents,
      conversations,
    };
  }

  function clearCache() {
    metaCache.clear();
    snapshotCache.clear();
  }

  return {
    brainDir,
    discoverConversations,
    analyzeConversation,
    clearCache,
    getCacheStats: () => ({ ...stats }),
  };
}
