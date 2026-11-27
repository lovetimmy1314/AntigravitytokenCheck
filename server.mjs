import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { createAnalyzer } from './src/analyzer.mjs';
import {
  ALLOWED_POLL_INTERVALS,
  ALLOWED_SCOPES,
  loadPreferences,
  resolveDataDir,
  savePreferences,
} from './src/prefs.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_URI = 'ui://context-monitor/app.html';
const APP_HTML_PATH =
  process.env.CONTEXT_MONITOR_HTML || path.join(__dirname, 'dist', 'app.html');
const BRAIN_DIR =
  process.env.ANTIGRAVITY_BRAIN_DIR ||
  path.join(os.homedir(), '.gemini', 'antigravity', 'brain');

function parseCliDataDir(argv) {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--data-dir=')) {
      return arg.slice('--data-dir='.length);
    }
    if (arg === '--data-dir' && argv[i + 1]) {
      return argv[i + 1];
    }
  }
  return undefined;
}

const DATA_DIR = resolveDataDir(parseCliDataDir(process.argv.slice(2)));
const analyzer = createAnalyzer({ brainDir: BRAIN_DIR });

const server = new Server(
  {
    name: 'antigravity-context-monitor',
    version: '1.1.0',
  },
  {
    capabilities: {
      resources: {},
      tools: {},
    },
  },
);

server.setRequestHandler(ListResourcesRequestSchema, async () => ({
  resources: [
    {
      uri: APP_URI,
      name: 'Antigravity Context Monitor UI',
      description: 'Real-time context window and token usage monitor for Antigravity desktop.',
      mimeType: 'text/html;profile=mcp-app',
      _meta: {
        ui: {
          prefersBorder: false,
        },
      },
    },
  ],
}));

server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
  if (request.params.uri !== APP_URI) {
    throw new Error(`Unknown resource: ${request.params.uri}`);
  }
  const html = fs.readFileSync(APP_HTML_PATH, 'utf8');
  return {
    contents: [
      {
        uri: APP_URI,
        mimeType: 'text/html;profile=mcp-app',
        text: html,
      },
    ],
  };
});

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: 'open_context_monitor',
      title: 'Context Monitor',
      description:
        'Open the real-time Context Monitor panel showing exact model context window usage, cache hit rate, per-turn growth, subagents, and heaviest steps.',
      inputSchema: {
        type: 'object',
        properties: {
          conversationId: {
            type: 'string',
            description:
              'Optional conversation UUID. Omit to track the most recently active conversation.',
          },
        },
      },
      _meta: {
        ui: {
          resourceUri: APP_URI,
        },
        'com.google.antigravity/ui': {
          entrypoints: [
            { type: 'aux_pane', title: 'Context Monitor' },
            { type: 'global', title: 'Context Monitor' },
          ],
        },
      },
    },
    {
      name: 'get_context_snapshot',
      title: 'Get Context Snapshot',
      description: 'App-only polling endpoint returning live context window metrics and user preferences.',
      inputSchema: {
        type: 'object',
        properties: {
          conversationId: {
            type: 'string',
            description: 'Optional conversation UUID; omit for latest active conversation.',
          },
        },
      },
      _meta: {
        ui: {
          visibility: ['app'],
        },
      },
    },
    {
      name: 'save_preferences',
      title: 'Save Monitor Preferences',
      description: 'App-only endpoint persisting panel preferences into plugin data storage.',
      inputSchema: {
        type: 'object',
        properties: {
          budgetTokens: {
            type: ['number', 'null'],
            description: 'Reference threshold tokens (or null to auto-follow recommended budget).',
          },
          budgetLockedByUser: {
            type: 'boolean',
            description: 'Whether the user manually pinned a reference threshold.',
          },
          autoRefresh: {
            type: 'boolean',
            description: 'Whether live polling is enabled.',
          },
          pollIntervalMs: {
            type: 'number',
            enum: ALLOWED_POLL_INTERVALS,
            description: 'Polling interval in milliseconds.',
          },
          scopeMode: {
            type: 'string',
            enum: ALLOWED_SCOPES,
            description: 'Breakdown and heavy-steps scope: active (post-compaction) or full.',
          },
        },
      },
      _meta: {
        ui: {
          visibility: ['app'],
        },
      },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args = {} } = request.params;

  if (name === 'save_preferences') {
    const result = savePreferences(DATA_DIR, args);
    return {
      content: [{ type: 'text', text: JSON.stringify(result) }],
      structuredContent: result,
    };
  }

  if (name !== 'open_context_monitor' && name !== 'get_context_snapshot') {
    throw new Error(`Unknown tool: ${name}`);
  }

  const convId =
    typeof args.conversationId === 'string' && args.conversationId.trim()
      ? args.conversationId.trim()
      : undefined;
  const preferences = loadPreferences(DATA_DIR);
  const snapshot = {
    ...analyzer.analyzeConversation(convId),
    preferences,
  };

  if (name === 'get_context_snapshot') {
    return {
      content: [{ type: 'text', text: JSON.stringify(snapshot) }],
      structuredContent: snapshot,
    };
  }

  let summaryText;
  if (snapshot.ok) {
    const m = snapshot.metrics;
    const c = snapshot.conversation;
    const alertNote = m.cacheAlert?.dropped
      ? ` [Cache hit dropped ${m.cacheAlert.dropPoints}pp]`
      : '';
    summaryText = `Context Monitor (${c.model}, max ${c.defaultWindow.toLocaleString()}): ${m.currentContextTokens.toLocaleString()} tokens active (${Math.round(m.latestCacheHitRate * 100)}% latest cache hit, ${Math.round(m.sessionCacheHitRate * 100)}% session avg, ${m.modelTurns} turns, ${m.toolCallCount} tool calls, ${m.compactionCount} compactions)${alertNote}.`;
  } else {
    summaryText = `Context Monitor error: ${snapshot.error}`;
  }

  return {
    content: [{ type: 'text', text: summaryText }],
    structuredContent: snapshot,
  };
});

const transport = new StdioServerTransport();
await server.connect(transport);
