import assert from 'node:assert/strict';
import test from 'node:test';
import type TonalClient from '@dlwiest/ts-tonal-client';
import type { TonalMovement, TonalWorkoutActivity, TonalWorkoutSetActivity } from '@dlwiest/ts-tonal-client';
import { getWorkoutActivityDetails } from '../src/tools/workout-activity-details.js';
import { toolsRegistry } from '../src/tools/registry.js';
import type { MCPResponse } from '../src/types/index.js';

function tonalClient(methods: Record<string, unknown>): TonalClient {
  return methods as unknown as TonalClient;
}

function reportText(response: MCPResponse): string {
  const [content] = response.content;
  assert.ok(content && content.type === 'text', 'expected a text content block');
  return (content as { type: 'text'; text: string }).text;
}

const BENCH_MOVEMENT = {
  id: 'movement-bench',
  name: 'Bench Press',
  countReps: true,
} as TonalMovement;

function setActivity(overrides: Partial<TonalWorkoutSetActivity> = {}): TonalWorkoutSetActivity {
  return {
    movementId: 'movement-bench',
    setGroup: 1,
    blockNumber: 1,
    repCount: 10,
    avgWeight: 40,
    maxWeight: 45,
    weightPercentage: 60,
    totalOnMachineVolume: 800,
    oneRepMax: 60,
    romLengthIn: 18,
    avgVelocity: 1.2,
    repsInReserve: 2,
    warmUp: false,
    dropSet: false,
    burnout: false,
    spotter: false,
    spotterMode: undefined,
    eccentric: false,
    chains: false,
    ...overrides,
  };
}

function activityDetail(
  overrides: Partial<TonalWorkoutActivity> = {}
): TonalWorkoutActivity {
  return {
    id: 'activity-1',
    userId: 'user-1',
    workoutId: 'workout-1',
    beginTime: '2026-09-01T12:00:00Z',
    endTime: '2026-09-01T12:30:00Z',
    totalDuration: 1800,
    activeDuration: 900,
    totalSets: 1,
    totalReps: 10,
    totalVolume: 800,
    completed: true,
    workoutSetActivity: [setActivity()],
    ...overrides,
  };
}

test('registers get_workout_activity_details with read-only annotations', () => {
  const tool = toolsRegistry.get('get_workout_activity_details');
  assert.ok(tool);
  assert.equal(tool.annotations?.readOnlyHint, true);
  assert.equal(tool.annotations?.destructiveHint, false);
});

test('requires an activityId', async () => {
  const client = tonalClient({
    getWorkoutActivityById: async () => activityDetail(),
    getMovements: async () => [BENCH_MOVEMENT],
  });

  const response = await getWorkoutActivityDetails(client, {});

  assert.equal(response.isError, true);
  assert.match(reportText(response), /activityId is required/);
});

// This is the entire point of PR-A: upstream's get_workout_activity_details drops the
// mode-flag fields that make custom-mode training (chains/spotter/eccentric/burnout)
// visible. Assert the extended report actually surfaces them, not just that the tool runs.
test('surfaces every mode-flag and performance field upstream drops', async () => {
  const client = tonalClient({
    getWorkoutActivityById: async (activityId: string) => {
      assert.equal(activityId, 'activity-1');
      return activityDetail({
        workoutSetActivity: [
          setActivity({
            chains: true,
            spotter: true,
            spotterMode: 'Assist',
            eccentric: true,
            burnout: true,
            warmUp: true,
            dropSet: true,
            repsInReserve: 3,
            avgVelocity: 0.9,
            weightPercentage: 75,
            avgWeight: 50,
            maxWeight: 55,
          }),
        ],
      });
    },
    getMovements: async () => [BENCH_MOVEMENT],
  });

  const response = await getWorkoutActivityDetails(client, { activityId: 'activity-1' });
  const text = reportText(response);

  assert.match(text, /Chains mode engaged \(chains\): yes/);
  assert.match(text, /Spotter mode engaged \(spotter\): yes/);
  assert.match(text, /Spotter mode \(spotterMode\): Assist/);
  assert.match(text, /Eccentric mode engaged \(eccentric\): yes/);
  assert.match(text, /Burnout mode engaged \(burnout\): yes/);
  assert.match(text, /Warm-up \(warmUp\): yes/);
  assert.match(text, /Drop set \(dropSet\): yes/);
  assert.match(text, /Reps in reserve \(repsInReserve\): 3/);
  assert.match(text, /Average velocity \(avgVelocity\): 0\.9/);
  assert.match(text, /Weight percentage \(weightPercentage\): 75 %/);
});

test('reports weights as per-cable with a derived total-load-per-rep figure alongside', async () => {
  const client = tonalClient({
    getWorkoutActivityById: async () => activityDetail({
      workoutSetActivity: [
        setActivity({ avgWeight: 40, maxWeight: 45, totalOnMachineVolume: 800, repCount: 10 }),
      ],
    }),
    getMovements: async () => [BENCH_MOVEMENT],
  });

  const response = await getWorkoutActivityDetails(client, { activityId: 'activity-1' });
  const text = reportText(response);

  assert.match(text, /per-cable/i);
  assert.match(text, /Average weight, per cable \(avgWeight\): 40 lb/);
  assert.match(text, /Maximum weight, per cable \(maxWeight\): 45 lb/);
  // totalOnMachineVolume (800) / repCount (10) = 80 lb total load per rep, both cables.
  assert.match(text, /Derived total load per rep \(totalOnMachineVolume \/ repCount, both cables\): 80 lb/);
});

test('omits the derived total-load figure rather than dividing by zero when repCount is missing', async () => {
  const client = tonalClient({
    getWorkoutActivityById: async () => activityDetail({
      workoutSetActivity: [
        setActivity({ repCount: undefined, totalOnMachineVolume: 800 }),
      ],
    }),
    getMovements: async () => [BENCH_MOVEMENT],
  });

  const response = await getWorkoutActivityDetails(client, { activityId: 'activity-1' });
  const text = reportText(response);

  assert.match(text, /Derived total load per rep \(totalOnMachineVolume \/ repCount, both cables\): not reported/);
});

test('resolves movement names from the catalog and falls back gracefully when unresolved', async () => {
  const client = tonalClient({
    getWorkoutActivityById: async () => activityDetail({
      workoutSetActivity: [setActivity({ movementId: 'movement-unknown' })],
    }),
    getMovements: async () => [BENCH_MOVEMENT],
  });

  const response = await getWorkoutActivityDetails(client, { activityId: 'activity-1' });
  const text = reportText(response);

  assert.match(text, /Unknown movement \(catalog entry unavailable\)/);
});

test('still reports set details when the movement catalog fetch fails', async () => {
  const client = tonalClient({
    getWorkoutActivityById: async () => activityDetail(),
    getMovements: async () => {
      throw new Error('catalog unavailable');
    },
  });

  const response = await getWorkoutActivityDetails(client, { activityId: 'activity-1' });

  assert.equal(response.isError, undefined);
  assert.match(reportText(response), /Unknown movement \(catalog entry unavailable\)/);
});

test('handles an activity with no performed sets', async () => {
  const client = tonalClient({
    getWorkoutActivityById: async () => activityDetail({ workoutSetActivity: [] }),
    getMovements: async () => [BENCH_MOVEMENT],
  });

  const response = await getWorkoutActivityDetails(client, { activityId: 'activity-1' });
  const text = reportText(response);

  assert.match(text, /No performed sets were returned/);
});

test('surfaces a client failure as a tool error, not a throw', async () => {
  const client = tonalClient({
    getWorkoutActivityById: async () => {
      throw new Error('activity not found');
    },
    getMovements: async () => [BENCH_MOVEMENT],
  });

  const response = await getWorkoutActivityDetails(client, { activityId: 'missing' });

  assert.equal(response.isError, true);
  assert.match(reportText(response), /activity not found/);
});

const REST_MOVEMENT_ID = '00000000-0000-0000-0000-000000000005';
const BENCH_ON_MACHINE = { ...BENCH_MOVEMENT, onMachine: true };
const PLANK = { id: 'movement-plank', name: 'Plank', onMachine: false } as TonalMovement;
const PULLDOWN = { id: 'movement-pulldown', name: 'Lat Pulldown', onMachine: true } as TonalMovement;
const REST = { id: REST_MOVEMENT_ID, name: 'Rest', onMachine: false } as TonalMovement;

async function setSections(
  sets: Array<Partial<TonalWorkoutSetActivity>>,
  movements: () => Promise<TonalMovement[]> = async () => [BENCH_ON_MACHINE, PLANK, PULLDOWN, REST]
): Promise<string[]> {
  const text = reportText(await getWorkoutActivityDetails(tonalClient({
    getWorkoutActivityById: async () => activityDetail({
      workoutSetActivity: sets.map(set => setActivity(set)),
    }),
    getMovements: movements,
  }), { activityId: 'activity-1' }));
  return text.split('\n### ').slice(1);
}

test('keeps every per-set line this report printed before the upstream merge', async () => {
  const [section] = await setSections([{ duration: 40, baseWeight: 40, prescribedReps: 10 }]);

  for (const field of [
    'setGroup', 'blockNumber', 'repCount', 'repsInReserve', 'avgWeight', 'maxWeight',
    'weightPercentage', 'totalOnMachineVolume / repCount, both cables', 'oneRepMax',
    'totalOnMachineVolume', 'avgVelocity', 'romLengthIn', 'warmUp', 'dropSet', 'burnout',
    'spotter', 'spotterMode', 'eccentric', 'chains',
  ]) {
    assert.ok(section.includes(`(${field}): `), `${field} must still be printed`);
  }
});

test('adds the prescription, added load, flex, records and set duration when reported', async () => {
  const [eccentric, chains] = await setSections([
    {
      duration: 40, prescribedReps: 8, prescribedDuration: 30, baseWeight: 50,
      eccentric: true, eccentricWeight: 12.5, chains: false, chainsWeight: 6,
      flex: true, prs: ['Strength', 'Power'],
    },
    { duration: 20, baseWeight: 40, eccentric: false, eccentricWeight: 10, chains: true, chainsWeight: 15 },
  ]);

  assert.match(eccentric, /^- Prescribed reps \(prescribedReps\): 8$/m);
  assert.match(eccentric, /^- Prescribed duration \(prescribedDuration\): 30 seconds$/m);
  assert.match(eccentric, /^- Base weight, per cable \(baseWeight\): 50 lb$/m);
  assert.match(eccentric, /^- Added eccentric load, per cable \(eccentricWeight\): 12\.5 lb$/m);
  assert.match(eccentric, /^- Smart Flex engaged \(flex\): yes$/m);
  assert.match(eccentric, /^- Personal records \(prs\): Strength, Power$/m);
  assert.match(eccentric, /^- Set duration \(duration\): 40 seconds$/m);
  // A load is only added when its mode was on.
  assert.doesNotMatch(eccentric, /chainsWeight/);
  assert.match(chains, /^- Added chains load, per cable \(chainsWeight\): 15 lb$/m);
  assert.doesNotMatch(chains, /eccentricWeight/);
});

test('leaves out values Tonal did not report, and zero prescriptions', async () => {
  const [section] = await setSections([{ prescribedReps: 0, prescribedDuration: 0 }]);

  assert.doesNotMatch(section, /Prescribed|Base weight|Added|Personal records|Set duration|Rest before/);
});

test('never prints the placeholder base weight of an off-machine, rest or skipped set', async () => {
  const [plank, rest, skipped] = await setSections([
    { movementId: PLANK.id, duration: 30, baseWeight: 5, avgWeight: 0 },
    { movementId: REST_MOVEMENT_ID, duration: 30, baseWeight: 5, avgWeight: 0 },
    { movementId: PULLDOWN.id, duration: 0, baseWeight: 40, avgWeight: 0 },
  ]);

  for (const section of [plank, rest, skipped]) {
    assert.doesNotMatch(section, /Base weight/);
  }

  const [moved, still] = await setSections(
    [{ duration: 30, baseWeight: 50, avgWeight: 51 }, { duration: 30, baseWeight: 5, avgWeight: 0 }],
    async () => { throw new Error('catalog unavailable'); }
  );
  assert.match(moved, /Base weight/, 'without a catalog, a set that moved weight counts as on-machine');
  assert.doesNotMatch(still, /Base weight/);
});

test('derives rest from the last working set, across skipped sets and Rest blocks', async () => {
  const [first, skipped, rest, plank, overlapping, last] = await setSections([
    { beginTime: '2026-09-01T12:00:00Z', endTime: '2026-09-01T12:00:40Z', duration: 40 },
    { movementId: PULLDOWN.id, beginTime: '2026-09-01T11:00:00Z', endTime: '2026-09-01T11:00:00Z', duration: 0 },
    { movementId: REST_MOVEMENT_ID, beginTime: '2026-09-01T12:00:40Z', endTime: '2026-09-01T12:01:10Z', duration: 30 },
    { movementId: PLANK.id, beginTime: '2026-09-01T12:01:25Z', endTime: '2026-09-01T12:01:55Z', duration: 30 },
    { beginTime: '2026-09-01T12:01:45Z', endTime: '2026-09-01T12:02:05Z', duration: 20 },
    { beginTime: '2026-09-01T12:03:00Z', endTime: '2026-09-01T12:03:30Z', duration: 30 },
  ]);

  for (const section of [first, skipped, rest, overlapping]) {
    assert.doesNotMatch(section, /Rest before set/);
  }
  assert.match(plank, /^- Rest before set \(derived\): 45 seconds$/m);
  assert.match(last, /^- Rest before set \(derived\): 55 seconds$/m);
});

test('rounds sensor noise in weights but keeps the precision of a velocity', async () => {
  const [section] = await setSections([{ avgWeight: 24.497495835495503, avgVelocity: 0.8734 }]);

  assert.match(section, /\(avgWeight\): 24\.5 lb$/m);
  assert.match(section, /\(avgVelocity\): 0\.873$/m);
});
