import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const ALLOWED_POLL_INTERVALS = [2000, 3000, 5000, 10000];
export const ALLOWED_SCOPES = ['active', 'full'];

export const DEFAULT_PREFS = Object.freeze({
  budgetTokens: null,
  budgetLockedByUser: false,
  autoRefresh: true,
  pollIntervalMs: 3000,
  scopeMode: 'active',
});

export function resolveDataDir(cliDataDir) {
  if (typeof cliDataDir === 'string' && cliDataDir.trim()) {
    return path.resolve(cliDataDir.trim());
  }
  if (process.env.CONTEXT_MONITOR_DATA_DIR && process.env.CONTEXT_MONITOR_DATA_DIR.trim()) {
    return path.resolve(process.env.CONTEXT_MONITOR_DATA_DIR.trim());
  }
  return path.join(os.homedir(), '.gemini', 'antigravity', 'context-monitor-data');
}

export function sanitizePreferences(raw, base = DEFAULT_PREFS) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const next = { ...base };

  if ('budgetTokens' in input) {
    if (input.budgetTokens === null) {
      next.budgetTokens = null;
    } else {
      const num = Number(input.budgetTokens);
      if (Number.isFinite(num) && num >= 16_000 && num <= 10_000_000) {
        next.budgetTokens = Math.round(num);
      }
    }
  }

  if (typeof input.budgetLockedByUser === 'boolean') {
    next.budgetLockedByUser = input.budgetLockedByUser;
    if (!next.budgetLockedByUser) {
      next.budgetTokens = null;
    }
  }

  if (typeof input.autoRefresh === 'boolean') {
    next.autoRefresh = input.autoRefresh;
  }

  if ('pollIntervalMs' in input) {
    const ms = Number(input.pollIntervalMs);
    if (ALLOWED_POLL_INTERVALS.includes(ms)) {
      next.pollIntervalMs = ms;
    }
  }

  if (typeof input.scopeMode === 'string' && ALLOWED_SCOPES.includes(input.scopeMode)) {
    next.scopeMode = input.scopeMode;
  }

  return next;
}

export function loadPreferences(dataDir) {
  const dir = resolveDataDir(dataDir);
  const filePath = path.join(dir, 'preferences.json');
  try {
    if (!fs.existsSync(filePath)) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return sanitizePreferences(parsed, DEFAULT_PREFS);
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePreferences(dataDir, patch) {
  const dir = resolveDataDir(dataDir);
  const current = loadPreferences(dir);
  const merged = sanitizePreferences(patch, current);
  const filePath = path.join(dir, 'preferences.json');
  try {
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
    fs.renameSync(tmpPath, filePath);
    return { ok: true, preferences: merged };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || String(err),
      preferences: merged,
    };
  }
}
