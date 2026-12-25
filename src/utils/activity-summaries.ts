import type { TonalActivitySummary } from '@dlwiest/ts-tonal-client';

// Activities imported from other apps (activityType "External", such as an Apple Watch walk or
// a ride from a bike app) come back without a name, with an empty targetArea, no volume or
// reps, a timeUnderTension that usually just repeats duration, and a workoutActivityId that the
// activity-detail endpoint answers with 404. They describe themselves through `source` and
// `externalWorkoutType`.

export function isExternalActivity(activity: TonalActivitySummary): boolean {
  return activity.activityType === 'External';
}

/** The workout name, or for an imported activity what it was and which app recorded it. */
export function activityTitle(activity: TonalActivitySummary): string {
  if (isExternalActivity(activity)) {
    return `External activity: ${activity.externalWorkoutType ?? 'not reported'} (${activity.source ?? 'source not reported'})`;
  }
  return activity.name ?? 'not reported';
}
