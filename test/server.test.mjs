import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

function createStdioRpcClient(child) {
  let buf = '';
  const pending = new Map();

  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buf += chunk;
    const lines = buf.split(/\r?\n/);
    buf = lines.pop() || '';
    for (const line of lines) {
      if (!line.trim()) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        continue;
      }
      if (msg.id != null && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    }
  });

  let nextId = 1;
  return {
    request(method, params = {}) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`RPC timeout for ${method}`));
        }, 5000);
        pending.set(id, {
          resolve: (val) => {
            clearTimeout(timer);
            resolve(val);
          },
          reject: (err) => {
            clearTimeout(timer);
            reject(err);
          },
        });
        child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
      });
    },
    notify(method, params = {}) {
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
    },
  };
}

describe('MCP server stdio integration', () => {
  it('serves UI resource, tools, snapshots, and persists preferences via --data-dir', async () => {
    const tmpBrain = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-srv-brain-'));
    const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-srv-data-'));
    const convId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const logsDir = path.join(tmpBrain, convId, '.system_generated', 'logs');
    fs.mkdirSync(logsDir, { recursive: true });
    fs.writeFileSync(
      path.join(logsDir, 'transcript.jsonl'),
      [
        JSON.stringify({ step_index: 0, type: 'USER_INPUT', content: '<USER_REQUEST>Integration check</USER_REQUEST>' }),
        JSON.stringify({ step_index: 1, type: 'PLANNER_RESPONSE', model: 'gemini-4-neon', input_tokens: 12000, cache_read_tokens: 0, output_tokens: 250 }),
      ].join('\n') + '\n',
      'utf8',
    );

    const child = spawn(
      process.execPath,
      [path.join(ROOT_DIR, 'server.mjs'), `--data-dir=${tmpData}`],
      {
        env: { ...process.env, ANTIGRAVITY_BRAIN_DIR: tmpBrain },
        stdio: ['pipe', 'pipe', 'pipe'],
      },
    );

    try {
      const rpc = createStdioRpcClient(child);

      const initRes = await rpc.request('initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'test-client', version: '1.0.0' },
      });
      assert.equal(initRes.serverInfo.name, 'antigravity-context-monitor');
      rpc.notify('notifications/initialized');

      const toolsRes = await rpc.request('tools/list');
      const toolNames = toolsRes.tools.map((t) => t.name);
      assert.deepEqual(toolNames, ['open_context_monitor', 'get_context_snapshot', 'save_preferences']);

      const openTool = toolsRes.tools.find((t) => t.name === 'open_context_monitor');
      assert.equal(openTool._meta.ui.resourceUri, 'ui://context-monitor/app.html');
      assert.equal(openTool._meta['com.google.antigravity/ui'].entrypoints.length, 2);

      const saveTool = toolsRes.tools.find((t) => t.name === 'save_preferences');
      assert.deepEqual(saveTool._meta.ui.visibility, ['app']);

      const resList = await rpc.request('resources/list');
      assert.equal(resList.resources[0].uri, 'ui://context-monitor/app.html');
      assert.equal(resList.resources[0].mimeType, 'text/html;profile=mcp-app');

      const resRead = await rpc.request('resources/read', { uri: 'ui://context-monitor/app.html' });
      assert.ok(resRead.contents[0].text.includes('<!doctype html>'));

      // Persist preferences and verify snapshot returns them
      const saveRes = await rpc.request('tools/call', {
        name: 'save_preferences',
        arguments: { budgetLockedByUser: true, budgetTokens: 400_000, pollIntervalMs: 5000, scopeMode: 'full' },
      });
      assert.equal(saveRes.structuredContent.ok, true);
      assert.equal(saveRes.structuredContent.preferences.budgetTokens, 400_000);

      const snapRes = await rpc.request('tools/call', {
        name: 'get_context_snapshot',
        arguments: {},
      });
      assert.equal(snapRes.structuredContent.ok, true);
      assert.equal(snapRes.structuredContent.conversation.id, convId);
      assert.equal(snapRes.structuredContent.preferences.pollIntervalMs, 5000);
      assert.equal(snapRes.structuredContent.preferences.scopeMode, 'full');
    } finally {
      child.kill();
      fs.rmSync(tmpBrain, { recursive: true, force: true });
      fs.rmSync(tmpData, { recursive: true, force: true });
    }
  });
});
