import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  createAnalyzer,
  describeToolCall,
  estimateCharsToTokens,
  estimateTruncatedBytesToTokens,
  extractUserTitle,
  getModelProfile,
  parseJsonlSafe,
  stripToolPreamble,
  unwrapToolArg,
} from '../src/analyzer.mjs';

function makeBrainFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-brain-'));
  return {
    dir,
    writeTranscript(convId, rows, extraRawTail = '') {
      const logsDir = path.join(dir, convId, '.system_generated', 'logs');
      fs.mkdirSync(logsDir, { recursive: true });
      const filePath = path.join(logsDir, 'transcript.jsonl');
      const body = rows.map((r) => JSON.stringify(r)).join('\n') + (extraRawTail ? `\n${extraRawTail}` : '\n');
      fs.writeFileSync(filePath, body, 'utf8');
      return filePath;
    },
    cleanup() {
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

describe('analyzer utilities', () => {
  it('unwraps JSON-quoted Antigravity tool args cleanly', () => {
    assert.equal(unwrapToolArg('"C:\\\\Users\\\\demo\\\\server.mjs"'), 'C:\\Users\\demo\\server.mjs');
    assert.equal(unwrapToolArg('"List workspace files"'), 'List workspace files');
    assert.equal(unwrapToolArg('plain-value'), 'plain-value');
    assert.equal(unwrapToolArg(null), '');
  });

  it('strips repeated Created At / Completed At tool preambles', () => {
    const raw = [
      'Created At: 2026-11-27T13:44:32+08:00',
      'Completed At: 2026-11-27T13:44:34+08:00',
      'Created At: 2026-11-27T13:44:32+08:00',
      'Completed At: 2026-11-27T13:44:34+08:00',
      'Showing lines 1-507 of 507',
      '1: import fs from "node:fs";',
    ].join('\n');
    const clean = stripToolPreamble(raw);
    assert.ok(clean.startsWith('Showing lines 1-507 of 507'));
    assert.ok(!clean.includes('Created At:'));
  });

  it('describes tool calls with filename / summary and safe file URI', () => {
    const readDesc = describeToolCall({
      name: 'read_file',
      args: { Path: '"f:\\\\TimWork\\\\demo\\\\server.mjs"' },
    });
    assert.equal(readDesc.label, 'read_file · server.mjs');
    assert.equal(readDesc.filePath, 'f:\\TimWork\\demo\\server.mjs');
    assert.ok(readDesc.fileUri?.startsWith('file:///'));

    const cmdDesc = describeToolCall({
      name: 'run_command',
      args: { toolSummary: '"Run unit tests"', CommandLine: '"npm test"' },
    });
    assert.equal(cmdDesc.label, 'run_command · Run unit tests');
    assert.equal(cmdDesc.fileUri, null);
  });

  it('returns differentiated hard window and recommended budget per model family', () => {
    assert.deepEqual(getModelProfile('gemini-4-neon-xhigh'), {
      hardWindow: 1_000_000,
      recommendedBudget: 200_000,
    });
    assert.deepEqual(getModelProfile('claude-4-sonnet'), {
      hardWindow: 200_000,
      recommendedBudget: 160_000,
    });
    assert.deepEqual(getModelProfile('gpt-5-codex'), {
      hardWindow: 400_000,
      recommendedBudget: 200_000,
    });
    assert.deepEqual(getModelProfile('deepseek-r1'), {
      hardWindow: 128_000,
      recommendedBudget: 100_000,
    });
  });

  it('estimates CJK truncated bytes higher per byte than pure ASCII', () => {
    const asciiEst = estimateTruncatedBytesToTokens(3800, 'const x = 1; // pure ascii text');
    const cjkEst = estimateTruncatedBytesToTokens(3800, '这是一段纯中文内容用于验证截断字节估算系数');
    assert.ok(cjkEst > asciiEst);
    assert.ok(estimateCharsToTokens('中文测试') >= 4);
    assert.equal(extractUserTitle('<USER_REQUEST>\nHello world\n</USER_REQUEST>'), 'Hello world');
  });

  it('tolerates streaming partial trailing lines in parseJsonlSafe', () => {
    const fx = makeBrainFixture();
    try {
      const fp = fx.writeTranscript(
        'conv-stream',
        [{ step_index: 0, type: 'USER_INPUT', content: '<USER_REQUEST>Hi</USER_REQUEST>' }],
        '{"step_index":1,"type":"PLANNER_RESPO',
      );
      const rows = parseJsonlSafe(fp);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].type, 'USER_INPUT');
    } finally {
      fx.cleanup();
    }
  });
});

describe('createAnalyzer end-to-end', () => {
  it('caches unchanged transcripts and invalidates when file updates', () => {
    const fx = makeBrainFixture();
    try {
      const convId = '11111111-1111-4111-8111-111111111111';
      const fp = fx.writeTranscript(convId, [
        { step_index: 0, type: 'USER_INPUT', content: '<USER_REQUEST>Test cache</USER_REQUEST>' },
        { step_index: 1, type: 'PLANNER_RESPONSE', model: 'gemini-4-neon', input_tokens: 15000, cache_read_tokens: 0, output_tokens: 300 },
      ]);

      const analyzer = createAnalyzer({ brainDir: fx.dir });
      const snap1 = analyzer.analyzeConversation();
      assert.equal(snap1.ok, true);
      assert.equal(analyzer.getCacheStats().snapshotParses, 1);
      assert.equal(analyzer.getCacheStats().snapshotCacheHits, 0);

      const snap2 = analyzer.analyzeConversation();
      assert.equal(snap2.revision, snap1.revision);
      assert.equal(analyzer.getCacheStats().snapshotParses, 1);
      assert.equal(analyzer.getCacheStats().snapshotCacheHits, 1);
      assert.ok(analyzer.getCacheStats().metaCacheHits >= 1);

      // Append a new turn -> file size changes -> cache must invalidate
      fs.appendFileSync(
        fp,
        `${JSON.stringify({ step_index: 2, type: 'PLANNER_RESPONSE', model: 'gemini-4-neon', input_tokens: 2000, cache_read_tokens: 15200, output_tokens: 400 })}\n`,
        'utf8',
      );
      const snap3 = analyzer.analyzeConversation();
      assert.notEqual(snap3.revision, snap1.revision);
      assert.equal(analyzer.getCacheStats().snapshotParses, 2);
      assert.equal(snap3.metrics.modelTurns, 2);
    } finally {
      fx.cleanup();
    }
  });

  it('separates active post-compaction scope from full history and avoids false compaction on large thinking output', () => {
    const fx = makeBrainFixture();
    try {
      const convId = '22222222-2222-4222-8222-222222222222';
      const bigFileOutput = `Created At: 2026-11-27T10:00:00Z\nCompleted At: 2026-11-27T10:00:01Z\n${'A'.repeat(24000)}`;
      const postCompactOutput = `Created At: 2026-11-27T10:05:00Z\nCompleted At: 2026-11-27T10:05:01Z\nShowing lines 1-20 of small.js\n${'B'.repeat(4000)}`;

      fx.writeTranscript(convId, [
        { step_index: 0, type: 'USER_INPUT', content: '<USER_REQUEST>Compaction test</USER_REQUEST>' },
        // Turn 1: prompt=20000, huge output=15000 (thinking) -> next turn prompt=22000 must NOT count as compaction!
        {
          step_index: 1,
          type: 'PLANNER_RESPONSE',
          model: 'gemini-4-neon',
          input_tokens: 20000,
          cache_read_tokens: 0,
          output_tokens: 15000,
          tool_calls: [{ name: 'read_file', args: { Path: '"f:\\\\repo\\\\huge-before-compact.log"' } }],
        },
        { step_index: 2, type: 'GENERIC', content: bigFileOutput },
        // Turn 2: prompt=60000 (grew, NOT compacted despite Turn 1 postTotal=35000)
        {
          step_index: 3,
          type: 'PLANNER_RESPONSE',
          model: 'gemini-4-neon',
          input_tokens: 40000,
          cache_read_tokens: 20000,
          output_tokens: 500,
        },
        // Turn 3: real compaction! prompt drops 60000 -> 18000 (< 72%)
        {
          step_index: 4,
          type: 'PLANNER_RESPONSE',
          model: 'gemini-4-neon',
          input_tokens: 18000,
          cache_read_tokens: 0,
          output_tokens: 400,
          tool_calls: [{ name: 'read_file', args: { Path: '"f:\\\\repo\\\\small.js"' } }],
        },
        { step_index: 5, type: 'GENERIC', content: postCompactOutput },
        {
          step_index: 6,
          type: 'PLANNER_RESPONSE',
          model: 'gemini-4-neon',
          input_tokens: 3000,
          cache_read_tokens: 18400,
          output_tokens: 300,
        },
      ]);

      const analyzer = createAnalyzer({ brainDir: fx.dir });
      const snap = analyzer.analyzeConversation(convId);
      assert.equal(snap.metrics.compactionCount, 1);

      // Active scope must NOT contain pre-compaction huge-before-compact.log
      const activeLabels = snap.scopes.active.topHeavySteps.map((s) => s.label);
      assert.ok(activeLabels.some((l) => l.includes('small.js')));
      assert.ok(!activeLabels.some((l) => l.includes('huge-before-compact.log')));

      // Full scope retains pre-compaction giant step
      const fullLabels = snap.scopes.full.topHeavySteps.map((s) => s.label);
      assert.ok(fullLabels.some((l) => l.includes('huge-before-compact.log')));

      // Preview must be stripped of Created At / Completed At
      const smallStep = snap.scopes.active.topHeavySteps.find((s) => s.label.includes('small.js'));
      assert.ok(smallStep.preview.startsWith('Showing lines 1-20 of small.js'));
      assert.ok(smallStep.fileUri?.startsWith('file:///'));
    } finally {
      fx.cleanup();
    }
  });

  it('detects sharp cache-hit drops, calculates growth rate, and correlates linked subagents', () => {
    const fx = makeBrainFixture();
    try {
      const parentId = '33333333-3333-4333-8333-333333333333';
      const subId = '44444444-4444-4444-8444-444444444444';

      fx.writeTranscript(subId, [
        { step_index: 0, type: 'USER_INPUT', content: '<USER_REQUEST>Investigate parser edge cases</USER_REQUEST>' },
        { step_index: 1, type: 'PLANNER_RESPONSE', model: 'gemini-4-flash', input_tokens: 8000, cache_read_tokens: 0, output_tokens: 600 },
      ]);

      fx.writeTranscript(parentId, [
        { step_index: 0, type: 'USER_INPUT', content: '<USER_REQUEST>Main workflow with subagent</USER_REQUEST>' },
        {
          step_index: 1,
          type: 'PLANNER_RESPONSE',
          model: 'gemini-4-neon',
          input_tokens: 10000,
          cache_read_tokens: 0,
          output_tokens: 300,
          tool_calls: [{ name: 'invoke_subagent', args: { Role: '"Code Researcher"', TypeName: '"research"' } }],
        },
        {
          step_index: 2,
          type: 'GENERIC',
          content: `Created At: 2026-11-27T11:00:00Z\nLaunched subagent conversationId: ${subId}`,
        },
        { step_index: 3, type: 'PLANNER_RESPONSE', model: 'gemini-4-neon', input_tokens: 2000, cache_read_tokens: 12000, output_tokens: 300 },
        { step_index: 4, type: 'PLANNER_RESPONSE', model: 'gemini-4-neon', input_tokens: 2000, cache_read_tokens: 16000, output_tokens: 300 },
        // Sharp cache drop: prompt=22000, cache=2000 (9% vs previous ~87%)
        { step_index: 5, type: 'PLANNER_RESPONSE', model: 'gemini-4-neon', input_tokens: 20000, cache_read_tokens: 2000, output_tokens: 400 },
      ]);

      const analyzer = createAnalyzer({ brainDir: fx.dir });
      const snap = analyzer.analyzeConversation(parentId);

      assert.equal(snap.metrics.cacheAlert.dropped, true);
      assert.ok(snap.metrics.cacheAlert.dropPoints >= 70);
      assert.ok(snap.metrics.avgGrowthPerTurn > 0);
      assert.ok(snap.metrics.sessionCacheHitRate > 0);

      assert.equal(snap.subagents.length, 1);
      assert.equal(snap.subagents[0].id, subId);
      assert.equal(snap.subagents[0].role, 'Code Researcher');
      assert.equal(snap.subagents[0].currentTokens, 8600);
      assert.equal(snap.metrics.subagentTotalTokens, 8600);
    } finally {
      fx.cleanup();
    }
  });
});
