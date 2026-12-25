import assert from 'node:assert/strict';
import test from 'node:test';
import type TonalClient from '@dlwiest/ts-tonal-client';
import type { TonalMovement, TonalMuscleReadiness } from '@dlwiest/ts-tonal-client';
import { searchMovements } from '../src/tools/movements.js';
import { getMuscleReadiness } from '../src/tools/muscle-readiness.js';
import type { MCPResponse } from '../src/types/index.js';

function fakeClient(methods: Record<string, unknown>): TonalClient {
  return methods as unknown as TonalClient;
}

function reportText(response: MCPResponse): string {
  const [content] = response.content;
  assert.ok(content && content.type === 'text', 'expected a text content block');
  return content.text;
}

const MOVEMENTS: TonalMovement[] = [
  {
    id: 'm-bench',
    createdAt: '',
    updatedAt: '',
    name: 'Bench Press',
    shortName: 'Bench',
    muscleGroups: ['Chest', 'Triceps'],
    bodyRegion: 'UpperBody',
    bodyRegionDisplay: 'Upper Body',
    baseOfSupport: 'Supine',
    pushPull: 'Push',
    family: 'BenchPress',
    familyDisplay: 'Bench Press',
    inFreeLift: true,
    onMachine: true,
    countReps: true,
    isTwoSided: false,
    isBilateral: true,
    isAlternating: false,
    offMachineAccessory: 'None',
    descriptionHow: '',
    descriptionWhy: '',
    sortOrder: 1,
    imageAssetId: '',
    skillLevel: 1,
    active: true,
    featureGroupIds: null,
    isGeneric: false,
    onMachineInfo: {
      accessory: 'Handles',
      resistanceType: 'Constant',
      spotterDisabled: false,
      eccentricDisabled: false,
      chainsDisabled: false,
      burnoutDisabled: false,
    },
  },
  {
    id: 'm-row',
    createdAt: '',
    updatedAt: '',
    name: 'Seated Lat Pulldown',
    shortName: 'Lat Pulldown',
    muscleGroups: ['Back', 'Biceps'],
    bodyRegion: 'UpperBody',
    bodyRegionDisplay: 'Upper Body',
    baseOfSupport: 'Seated',
    pushPull: 'Pull',
    family: 'Row',
    familyDisplay: 'Row',
    inFreeLift: true,
    onMachine: true,
    countReps: true,
    isTwoSided: false,
    isBilateral: true,
    isAlternating: false,
    offMachineAccessory: 'Bench',
    descriptionHow: '',
    descriptionWhy: '',
    sortOrder: 2,
    imageAssetId: '',
    skillLevel: 2,
    active: true,
    featureGroupIds: null,
    isGeneric: false,
    onMachineInfo: {
      accessory: 'StraightBar',
      resistanceType: 'Constant',
      spotterDisabled: false,
      eccentricDisabled: false,
      chainsDisabled: false,
      burnoutDisabled: false,
    },
  },
];

test('search_movements filters by query and shows on-machine accessories even when offMachineAccessory is None', async () => {
  const response = await searchMovements(
    fakeClient({ getMovements: async () => MOVEMENTS }),
    { query: 'bench' }
  );

  assert.equal(response.isError, undefined);
  const text = reportText(response);
  assert.match(text, /\*\*Bench Press\*\*/);
  assert.match(text, /Accessory: Handles/);
  assert.doesNotMatch(text, /Seated Lat Pulldown/);
});

test('search_movements matches the short name and combines query with other filters', async () => {
  const client = fakeClient({ getMovements: async () => MOVEMENTS });

  const byShortName = reportText(await searchMovements(client, { query: '  LAT PULL ' }));
  assert.match(byShortName, /Found 1 movements/);
  assert.match(byShortName, /\*\*Seated Lat Pulldown\*\*/);

  const combined = reportText(await searchMovements(client, { query: 'bench', pushPull: ['Pull'] }));
  assert.match(combined, /Found 0 movements/);
});

test('search_movements refuses a blank query instead of returning the whole catalog', async () => {
  const client = fakeClient({ getMovements: async () => MOVEMENTS });

  for (const query of ['', '   ', '\t\n']) {
    await assert.rejects(searchMovements(client, { query }), /query must not be blank/);
    await assert.rejects(searchMovements(client, { query, pushPull: ['Pull'] }), /query must not be blank/);
  }
  // Leaving query out still searches by the other filters.
  assert.match(reportText(await searchMovements(client, { pushPull: ['Pull'] })), /Found 1 movements/);
});

test('search_movements refuses a filter of the wrong type instead of returning nothing', async () => {
  const client = fakeClient({ getMovements: async () => MOVEMENTS });

  await assert.rejects(searchMovements(client, { skillLevel: '1' }), /skillLevel must be an array/);
  await assert.rejects(searchMovements(client, { skillLevel: ['1'] }), /skillLevel must be numbers/);
  await assert.rejects(searchMovements(client, { onMachine: 'true' }), /onMachine must be a boolean/);
  await assert.rejects(searchMovements(client, { query: 5 }), /query must be a string/);
  // The array filters used to ignore a value without a length, such as a number.
  await assert.rejects(searchMovements(client, { muscleGroups: 5 }), /muscleGroups must be an array/);
});

test('get_muscle_readiness ignores unexpected non-numeric keys when computing overall readiness', async () => {
  const readiness = {
    Chest: 100,
    Shoulders: 100,
    Back: 100,
    Triceps: 100,
    Biceps: 100,
    Abs: 100,
    Obliques: 100,
    Quads: 100,
    Glutes: 100,
    Hamstrings: 100,
    Calves: 100,
    updatedAt: '2026-11-29T00:00:00Z',
  } as unknown as TonalMuscleReadiness;

  const response = await getMuscleReadiness(fakeClient({ getMuscleReadiness: async () => readiness }));
  assert.equal(response.isError, undefined);
  const text = reportText(response);
  assert.match(text, /\*\*Overall Readiness: 100%\*\*/);
  assert.doesNotMatch(text, /NaN|updatedAt/);
});

test('get_muscle_readiness states what is below the threshold and gives no training verdict', async () => {
  const ready = Object.fromEntries(
    ['Chest', 'Shoulders', 'Back', 'Triceps', 'Biceps', 'Abs', 'Obliques', 'Quads', 'Glutes', 'Hamstrings', 'Calves']
      .map(muscle => [muscle, 60])
  ) as unknown as TonalMuscleReadiness;
  const report = async (readiness: TonalMuscleReadiness) =>
    reportText(await getMuscleReadiness(fakeClient({ getMuscleReadiness: async () => readiness })));

  const allReady = await report(ready);
  assert.match(allReady, /All muscle groups are at or above 60% readiness/);
  assert.doesNotMatch(allReady, /All Systems Go|good for a full workout/i);

  const tired = await report({ ...ready, Quads: 40 });
  assert.match(tired, /## Recovery Needed\nMuscle groups below 60% readiness:\n- Quads: 40%\n$/);
});
