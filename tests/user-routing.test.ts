import assert from 'node:assert/strict';
import test from 'node:test';
import TonalClient from '@dlwiest/ts-tonal-client';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Server } from '@modelcontextprotocol/sdk/server/index.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { TonalMCPServer } from '../src/server.js';
import { toolsRegistry } from '../src/tools/registry.js';

// One server holds several people's accounts, and a missing `user` silently means the default
// account. These tests drive the real MCP handlers, so a tool that hides `user` from agents, or
// a server that stops reading it, cannot pass.

// Fake credentials only, set unconditionally so real ones in the environment are never used.
// TonalClient.create is always stubbed, so no test ever reaches Tonal.
for (const user of ['CARLOS', 'DANIEL']) {
  process.env[`TONAL_USERNAME_${user}`] = `${user.toLowerCase()}@example.invalid`;
  process.env[`TONAL_PASSWORD_${user}`] = 'fake';
}

async function connect(t: { after: (fn: () => Promise<void>) => void }): Promise<Client> {
  const original = TonalClient.create;
  TonalClient.create = (async ({ username }: { username: string }) => ({
    // Each stub client answers with its own account name.
    getUserWorkouts: async (offset: number) =>
      offset === 0
        ? [{ id: `id-${username}`, title: `Owned by ${username}`, createdAt: '2026-01-01T00:00:00Z', duration: 600 }]
        : [],
  })) as unknown as typeof TonalClient.create;

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const { server } = new TonalMCPServer() as unknown as { server: Server };
  await server.connect(serverTransport);
  const client = new Client({ name: 'test', version: '0.0.0' });
  await client.connect(clientTransport);
  t.after(async () => {
    TonalClient.create = original;
    await client.close();
  });
  return client;
}

function resultText(result: unknown): string {
  const [content] = (result as CallToolResult).content;
  assert.ok(content && content.type === 'text');
  return content.text;
}

test('every tool offers an optional user selector over tools/list', async (t) => {
  const { tools } = await (await connect(t)).listTools();

  assert.equal(tools.length, toolsRegistry.size);
  for (const { name, inputSchema } of tools) {
    const user = inputSchema.properties?.user as { type?: string; description?: string } | undefined;
    assert.equal(user?.type, 'string', `${name} must accept user`);
    assert.match(user?.description ?? '', /Defaults to 'carlos'/, `${name} must state the default account`);
    assert.ok(!inputSchema.required?.includes('user'), `${name} must keep user optional`);
  }
});

test('the tool names agents are configured with are unchanged', async (t) => {
  const { tools } = await (await connect(t)).listTools();

  assert.deepEqual(tools.map(({ name }) => name).sort(), [
    'create_workout',
    'delete_custom_workout',
    'estimate_workout_duration',
    'get_current_strength_scores',
    'get_custom_workout_details',
    'get_goal_metrics',
    'get_movements',
    'get_muscle_readiness',
    'get_recent_progress',
    'get_recent_workouts',
    'get_strength_score_history',
    'get_tonal_achievements',
    'get_user_stats',
    'get_workout_activity_details',
    'get_workout_for_editing',
    'get_workout_summary',
    'list_custom_workouts',
    'list_workout_activities',
    'search_movements',
    'update_workout',
  ]);
});

test("a call reaches the named user's account, and the default account without one", async (t) => {
  const client = await connect(t);
  const list = async (args: Record<string, unknown>) =>
    resultText(await client.callTool({ name: 'list_custom_workouts', arguments: args }));

  const daniel = await list({ user: 'daniel' });
  assert.match(daniel, /Owned by daniel@/);
  assert.doesNotMatch(daniel, /carlos@/);

  const fallback = await list({});
  assert.match(fallback, /Owned by carlos@/);
  assert.doesNotMatch(fallback, /daniel@/);
});

test("one account's workoutId is refused on another account", async (t) => {
  const client = await connect(t);

  const result = await client.callTool({
    name: 'delete_custom_workout',
    arguments: { user: 'daniel', workoutId: 'id-carlos@example.invalid', confirm: true },
  });

  assert.equal(result.isError, true);
  assert.match(resultText(result), /No custom workout found with workoutId/);
});
