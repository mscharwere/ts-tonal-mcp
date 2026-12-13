import assert from 'node:assert/strict';
import test from 'node:test';
import type TonalClient from '@dlwiest/ts-tonal-client';
import type {
  TonalMovement,
  TonalWorkout,
  TonalWorkoutEstimateSet,
} from '@dlwiest/ts-tonal-client';
import {
  deleteCustomWorkout,
  findWorkoutByName,
  getCustomWorkoutDetails,
  listCustomWorkouts,
} from '../src/tools/custom-workouts.js';
import { updateWorkout } from '../src/tools/workout-editing.js';

function workout(
  id: string,
  title: string,
  overrides: Partial<TonalWorkout> = {}
): TonalWorkout {
  return {
    id,
    title,
    createdAt: '2026-01-01T00:00:00.000Z',
    shortDescription: '',
    description: '',
    assetId: 'asset-id',
    coachId: 'coach-id',
    sets: [],
    duration: 600,
    level: 'Intermediate',
    ...overrides,
  } as TonalWorkout;
}

function tonalClient(methods: Record<string, unknown>): TonalClient {
  return methods as unknown as TonalClient;
}

const BENCH_MOVEMENT = {
  id: 'bench',
  name: 'Bench Press',
  countReps: true,
} as TonalMovement;

test('name lookup preserves complete pagination and caps an always-full response', async () => {
  const exactlyOnePage = Array.from({ length: 100 }, (_, index) =>
    workout(`exact-${index}`, `Workout ${index}`)
  );
  const exactOffsets: number[] = [];
  const exactClient = tonalClient({
    getUserWorkouts: async (offset: number, limit: number) => {
      exactOffsets.push(offset);
      return exactlyOnePage.slice(offset, offset + limit);
    },
  });
  assert.deepEqual(await findWorkoutByName(exactClient, 'missing'), []);
  assert.deepEqual(exactOffsets, [0, 100]);

  const manyWorkouts = Array.from({ length: 250 }, (_, index) =>
    workout(
      `many-${index}`,
      index === 20 || index === 220 ? 'Duplicate' : `Workout ${index}`
    )
  );
  const manyOffsets: number[] = [];
  const manyClient = tonalClient({
    getUserWorkouts: async (offset: number, limit: number) => {
      manyOffsets.push(offset);
      return manyWorkouts.slice(offset, offset + limit);
    },
  });
  assert.deepEqual(
    (await findWorkoutByName(manyClient, 'duplicate')).map(({ id }) => id),
    ['many-20', 'many-220']
  );
  assert.deepEqual(manyOffsets, [0, 100, 200, 250]);

  let emptyCalls = 0;
  const emptyClient = tonalClient({
    getUserWorkouts: async () => {
      emptyCalls++;
      return [];
    },
  });
  assert.deepEqual(await findWorkoutByName(emptyClient, 'missing'), []);
  assert.equal(emptyCalls, 1);

  const repeatedPage = Array.from({ length: 100 }, (_, index) =>
    workout(`repeat-${index}`, `Repeat ${index}`)
  );
  let repeatCalls = 0;
  const repeatClient = tonalClient({
    getUserWorkouts: async () => {
      repeatCalls++;
      return repeatedPage;
    },
  });
  await assert.rejects(
    () => findWorkoutByName(repeatClient, 'missing'),
    /Workout pagination did not advance/
  );
  assert.equal(repeatCalls, 2);

  // A server that never runs out still stops at the page cap.
  let endlessCalls = 0;
  const endlessClient = tonalClient({
    getUserWorkouts: async () => {
      endlessCalls++;
      if (endlessCalls > 50) {
        throw new Error('Synthetic request budget exceeded');
      }
      return [workout(`endless-${endlessCalls}`, 'Endless')];
    },
  });
  await assert.rejects(
    () => findWorkoutByName(endlessClient, 'missing'),
    /Workout pagination exceeded the limit of 50 pages/
  );
  assert.equal(endlessCalls, 50);
});

/** A client whose server returns at most `cap` workouts per request, whatever is asked. */
function cappedClient(workouts: TonalWorkout[], cap: number, offsets: number[] = []) {
  return tonalClient({
    getUserWorkouts: async (offset: number, limit: number) => {
      offsets.push(offset);
      return workouts.slice(offset, offset + Math.min(limit, cap));
    },
  });
}

test('name lookup reaches every workout when the server caps a page below the request', async () => {
  const workouts = Array.from({ length: 130 }, (_, index) =>
    workout(`capped-${index}`, index === 120 ? 'Past The Cap' : `Workout ${index}`)
  );
  const offsets: number[] = [];

  const matches = await findWorkoutByName(cappedClient(workouts, 40, offsets), 'past the cap');

  assert.deepEqual(matches.map(({ id }) => id), ['capped-120']);
  assert.deepEqual(offsets, [0, 40, 80, 120, 130]);
});

test('a server that ignores the offset still returns a short collection without failing', async () => {
  const workouts = Array.from({ length: 40 }, (_, index) =>
    workout(`same-${index}`, `Same ${index}`)
  );
  let calls = 0;
  const client = tonalClient({
    getUserWorkouts: async () => {
      calls++;
      return workouts;
    },
  });

  assert.match(reportText(await listCustomWorkouts(client)), /Found 40 custom workouts\n/);
  assert.equal(calls, 2);
});

test('a short last page repeated past the end finishes the scan', async () => {
  const workouts = Array.from({ length: 130 }, (_, index) =>
    workout(`clamped-${index}`, `Clamped ${index}`)
  );
  const client = tonalClient({
    getUserWorkouts: async (offset: number) =>
      workouts.slice(Math.min(offset, 120), Math.min(offset, 120) + 40),
  });

  assert.match(reportText(await listCustomWorkouts(client)), /Found 130 custom workouts /);
});

function reportText(response: Awaited<ReturnType<typeof listCustomWorkouts>>): string {
  const content = response.content[0];
  assert.ok(content && content.type === 'text');
  return content.text;
}

test('the workout list shows the newest 100 across capped pages with the exact total', async () => {
  // Oldest first, so the newest workouts arrive on the last page.
  const workouts = Array.from({ length: 130 }, (_, index) =>
    workout(`listed-${index}`, `Listed ${index}`, {
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
    })
  );

  const text = reportText(await listCustomWorkouts(cappedClient(workouts, 40)));

  assert.match(text, /Found 130 custom workouts \(showing the 100 most recent\)/);
  assert.match(text, /^## 1\. Listed 129$/m);
  assert.match(text, /^## 100\. Listed 30$/m);
  assert.doesNotMatch(text, /^## 101\./m);
});

test('the workout list prints no set count, because list entries carry no sets', async () => {
  const listed = workout('no-sets', 'No Sets In List', { sets: null });

  const text = reportText(await listCustomWorkouts(cappedClient([listed], 100)));

  assert.match(text, /Found 1 custom workouts\n/);
  assert.doesNotMatch(text, /\*\*Sets\*\*/);
  assert.match(text, /Set counts are in get_custom_workout_details/);
});

test('the deletion preview counts sets from the full workout, not the list entry', async () => {
  const listed = workout('counted-id', 'Count Me', { sets: null });
  const detailed = workout('counted-id', 'Count Me', {
    sets: Array.from({ length: 15 }, () => ({})) as unknown as TonalWorkout['sets'],
  });
  const fetchedIds: string[] = [];
  let deleteCalls = 0;
  const client = tonalClient({
    getUserWorkouts: async (offset: number) => (offset === 0 ? [listed] : []),
    getWorkoutById: async (id: string) => {
      fetchedIds.push(id);
      return detailed;
    },
    deleteWorkout: async () => {
      deleteCalls++;
    },
  });

  const preview = await deleteCustomWorkout(client, { workoutName: 'Count Me', confirm: false });

  assert.match(reportText(preview), /\*\*Sets\*\*: 15/);
  assert.deepEqual(fetchedIds, ['counted-id']);
  assert.equal(deleteCalls, 0);
});

test('update_workout forwards the fetched short description', async () => {
  const existingWorkout = workout('workout-id', 'Existing Workout', {
    shortDescription: 'Keep this app-created summary',
    description: 'Long description',
  });
  let submittedPayload: Record<string, unknown> | undefined;
  const client = tonalClient({
    getUserWorkouts: async (offset: number) => (offset === 0 ? [existingWorkout] : []),
    getWorkoutById: async () => existingWorkout,
    getMovements: async () => [BENCH_MOVEMENT],
    updateWorkout: async (payload: Record<string, unknown>) => {
      submittedPayload = payload;
      return workout('workout-id', String(payload.title), {
        shortDescription: existingWorkout.shortDescription,
        description: String(payload.description),
        sets: payload.sets as TonalWorkoutEstimateSet[] as TonalWorkout['sets'],
      });
    },
  });

  const response = await updateWorkout(client, {
    workoutName: 'Existing Workout',
    exercises: [{ movementName: 'Bench Press', sets: 1, reps: 5 }],
  });

  assert.equal(response.isError, undefined);
  assert.equal(
    submittedPayload?.shortDescription,
    'Keep this app-created summary'
  );
});

test('an existing workout deletion preview succeeds without deleting', async () => {
  const existingWorkout = workout('preview-id', 'Preview Me');
  let deleteCalls = 0;
  const client = tonalClient({
    getUserWorkouts: async (offset: number) => (offset === 0 ? [existingWorkout] : []),
    getWorkoutById: async () => existingWorkout,
    deleteWorkout: async () => {
      deleteCalls++;
    },
  });

  const preview = await deleteCustomWorkout(client, {
    workoutName: 'Preview Me',
    confirm: false,
  });
  assert.equal(preview.isError, undefined);
  assert.equal(deleteCalls, 0);

  const missing = await deleteCustomWorkout(
    tonalClient({ getUserWorkouts: async () => [] }),
    { workoutName: 'Does Not Exist', confirm: false }
  );
  assert.equal(missing.isError, true);
});

test('custom workout details render stored 1-based block headings unchanged', async () => {
  const storedSets: TonalWorkoutEstimateSet[] = [1, 2].map((blockNumber) => ({
    blockStart: true,
    movementId: 'bench',
    prescribedReps: 5,
    repetition: 1,
    repetitionTotal: 1,
    blockNumber,
    burnout: false,
    spotter: false,
    eccentric: false,
    chains: false,
    flex: false,
    warmUp: false,
    weightPercentage: 50,
    setGroup: 1,
    round: 1,
    description: '',
    dropSet: false,
  }));
  const detailedWorkout = workout('stored-blocks', 'Stored Blocks', {
    sets: storedSets as TonalWorkout['sets'],
  });
  const client = tonalClient({
    getUserWorkouts: async (offset: number) => (offset === 0 ? [detailedWorkout] : []),
    getWorkoutById: async () => detailedWorkout,
    getMovements: async () => [BENCH_MOVEMENT],
  });

  const response = await getCustomWorkoutDetails(client, {
    workoutName: 'Stored Blocks',
  });

  assert.equal(response.isError, undefined);
  const content = response.content[0];
  assert.ok(content && content.type === 'text');
  assert.deepEqual(content.text.match(/^### Block \d+$/gm), [
    '### Block 1',
    '### Block 2',
  ]);
});
