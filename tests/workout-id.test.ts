import assert from 'node:assert/strict';
import test from 'node:test';
import type TonalClient from '@dlwiest/ts-tonal-client';
import type { TonalMovement, TonalWorkout, TonalWorkoutEstimateSet } from '@dlwiest/ts-tonal-client';
import { deleteCustomWorkout, getCustomWorkoutDetails } from '../src/tools/custom-workouts.js';
import { toolsRegistry } from '../src/tools/registry.js';
import { getWorkoutForEditing, updateWorkout } from '../src/tools/workout-editing.js';
import type { MCPResponse } from '../src/types/index.js';

const BENCH = { id: 'bench', name: 'Bench Press', countReps: true } as TonalMovement;
const EXERCISES = [{ movementName: 'Bench Press', sets: 1, reps: 5 }];

function workout(id: string, title: string, sets: unknown[] = []): TonalWorkout {
  return {
    id, title, sets, createdAt: '2026-01-01T00:00:00.000Z', duration: 600, description: '',
  } as unknown as TonalWorkout;
}

function storedSet(overrides: Partial<TonalWorkoutEstimateSet> = {}): TonalWorkoutEstimateSet {
  return {
    blockStart: true, movementId: 'bench', prescribedReps: 5, repetition: 1, repetitionTotal: 1,
    blockNumber: 1, burnout: false, spotter: false, eccentric: false, chains: false, flex: false,
    warmUp: false, weightPercentage: 0, setGroup: 1, round: 1, description: '', dropSet: false,
    ...overrides,
  };
}

/** A fake account that records every write. `cap` makes it return short pages, as Tonal can. */
function account(workouts: TonalWorkout[], cap = 100) {
  const writes: string[] = [];
  const updates: TonalWorkoutEstimateSet[][] = [];
  const client = {
    getUserWorkouts: async (offset: number, limit: number) =>
      workouts.slice(offset, offset + Math.min(limit, cap)),
    getWorkoutById: async (id: string) => workouts.find(candidate => candidate.id === id),
    getMovements: async () => [BENCH],
    deleteWorkout: async (id: string) => { writes.push(`delete ${id}`); },
    updateWorkout: async (payload: { id: string; title: string; sets: TonalWorkoutEstimateSet[] }) => {
      writes.push(`update ${payload.id}`);
      updates.push(payload.sets);
      return workout(payload.id, payload.title, payload.sets);
    },
  } as unknown as TonalClient;
  return { client, writes, updates };
}

function reportText(response: MCPResponse): string {
  const [content] = response.content;
  assert.ok(content && content.type === 'text', 'expected a text content block');
  return content.text;
}

test('the four name-addressed tools accept workoutId and require neither identifier', () => {
  for (const name of [
    'get_custom_workout_details', 'get_workout_for_editing', 'update_workout', 'delete_custom_workout',
  ]) {
    const schema = toolsRegistry.get(name)!.inputSchema;
    assert.equal(schema.properties.workoutId.type, 'string', name);
    assert.ok(!schema.required.includes('workoutName'), name);
    assert.ok(!schema.required.includes('workoutId'), name);
  }
});

test('two workouts sharing a title are ambiguous by name and reachable by workoutId', async () => {
  const twins = [workout('first', 'Twin'), workout('second', 'Twin')];
  const { client, writes } = account(twins);

  const byName = await deleteCustomWorkout(client, { workoutName: 'Twin', confirm: true });
  assert.equal(byName.isError, true);
  assert.match(reportText(byName), /workoutId: first.*workoutId: second.*Pass workoutId to choose one/s);
  assert.deepEqual(writes, []);

  assert.match(reportText(await getCustomWorkoutDetails(client, { workoutId: 'second' })), /`second`/);
  assert.match(reportText(await getWorkoutForEditing(client, { workoutId: 'second' })), /Workout ID:\*\* second/);
  assert.equal((await updateWorkout(client, { workoutId: 'second', exercises: EXERCISES })).isError, undefined);
  assert.equal(
    (await deleteCustomWorkout(client, { workoutId: ' second ', workoutName: 'twin', confirm: true })).isError,
    undefined
  );
  assert.deepEqual(writes, ['update second', 'delete second']);
});

test('workoutId is found past a short page', async () => {
  const many = Array.from({ length: 130 }, (_, index) => workout(`id-${index}`, `Workout ${index}`));
  const response = await getCustomWorkoutDetails(account(many, 40).client, { workoutId: 'id-120' });

  assert.equal(response.isError, undefined);
  assert.match(reportText(response), /^# Workout 120$/m);
});

test('a wrong, mismatched, blank or missing identifier is an error and writes nothing', async () => {
  const { client, writes } = account([workout('a', 'Alpha'), workout('b', 'Beta')]);
  const refused: Array<[Record<string, unknown>, RegExp]> = [
    [{ workoutId: 'nope' }, /No custom workout found with workoutId "nope"/],
    [{ workoutId: 'nope', workoutName: 'Alpha' }, /No custom workout found with workoutId "nope"/],
    [{ workoutId: 'b', workoutName: 'Alpha' }, /workoutId "b" is "Beta", not "Alpha"/],
    [{ workoutId: '  ', workoutName: 'Alpha' }, /workoutId is required and must be a non-empty string/],
    [{ workoutId: 7, workoutName: 'Alpha' }, /workoutId is required and must be a non-empty string/],
    [{}, /Pass workoutName or workoutId/],
  ];

  for (const [identifier, message] of refused) {
    const update = await updateWorkout(client, { ...identifier, exercises: EXERCISES });
    assert.equal(update.isError, true);
    assert.match(reportText(update), message);

    // Bad arguments throw and the server turns that into a tool error; a failed lookup returns one.
    const deletion = await deleteCustomWorkout(client, { ...identifier, confirm: true })
      .then(reportText, (error: Error) => error.message);
    assert.match(deletion, message);
  }
  assert.deepEqual(writes, []);
});

test('a workoutId alone never deletes without confirmation', async () => {
  const { client, writes } = account([workout('a', 'Alpha')]);

  assert.match(reportText(await deleteCustomWorkout(client, { workoutId: 'a', confirm: false })), /Deletion Preview/);
  assert.deepEqual(writes, []);
});

test('the workout view labels every training mode that is preset, and only those', async () => {
  const { client } = account([workout('modes', 'Modes', [
    storedSet({ spotter: true }), storedSet({ eccentric: true }), storedSet({ chains: true }),
    storedSet({ flex: true }), storedSet(),
  ])]);

  const text = reportText(await getCustomWorkoutDetails(client, { workoutId: 'modes' }));

  assert.deepEqual(text.match(/^   - Reps: 5.*$/gm), [
    '   - Reps: 5 (Spotter)',
    '   - Reps: 5 (Eccentric)',
    '   - Reps: 5 (Chains)',
    '   - Reps: 5 (Smart Flex)',
    '   - Reps: 5',
  ]);
});

test('an edit round trip keeps every preset mode and sets no weight', async () => {
  const original = [
    storedSet({ spotter: true, flex: true }),
    storedSet({ eccentric: true, repetition: 2 }),
    storedSet({ chains: true, repetition: 3 }),
  ];
  const { client, updates } = account([workout('modes', 'Modes', original)]);

  const json = reportText(await getWorkoutForEditing(client, { workoutId: 'modes' })).match(/```json\n(.*?)\n```/s);
  assert.ok(json, 'the editable structure must be a JSON block');
  const { exercises } = JSON.parse(json[1]) as { exercises: unknown[] };
  const response = await updateWorkout(client, { workoutId: 'modes', exercises });

  assert.equal(response.isError, undefined);
  const modes = ({ spotter, eccentric, chains, flex }: TonalWorkoutEstimateSet) => ({ spotter, eccentric, chains, flex });
  assert.deepEqual(updates[0].map(modes), original.map(modes));
  assert.ok(updates[0].every(set => !set.weightPercentage));
});
