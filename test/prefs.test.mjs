import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  DEFAULT_PREFS,
  loadPreferences,
  sanitizePreferences,
  savePreferences,
} from '../src/prefs.mjs';

describe('preferences persistence', () => {
  it('returns defaults when data dir does not exist', () => {
    const dir = path.join(os.tmpdir(), `cm-prefs-missing-${Date.now()}`);
    assert.deepEqual(loadPreferences(dir), DEFAULT_PREFS);
  });

  it('sanitizes invalid inputs and persists valid patches across reloads', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-prefs-'));
    try {
      const res1 = savePreferences(dir, {
        budgetLockedByUser: true,
        budgetTokens: 400_000,
        pollIntervalMs: 5000,
        scopeMode: 'full',
        autoRefresh: false,
      });
      assert.equal(res1.ok, true);
      assert.deepEqual(res1.preferences, {
        budgetTokens: 400_000,
        budgetLockedByUser: true,
        autoRefresh: false,
        pollIntervalMs: 5000,
        scopeMode: 'full',
      });

      const reloaded = loadPreferences(dir);
      assert.deepEqual(reloaded, res1.preferences);

      // Invalid values should be ignored without corrupting stored prefs
      const sanitized = sanitizePreferences(
        { pollIntervalMs: 123, scopeMode: 'bogus', budgetTokens: -500 },
        reloaded,
      );
      assert.deepEqual(sanitized, reloaded);

      // Unlocking budget clears budgetTokens back to null
      const res2 = savePreferences(dir, { budgetLockedByUser: false });
      assert.equal(res2.preferences.budgetLockedByUser, false);
      assert.equal(res2.preferences.budgetTokens, null);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
