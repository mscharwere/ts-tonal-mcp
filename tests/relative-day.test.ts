import assert from 'node:assert/strict';
import test from 'node:test';
import { newestFirst, relativeDayLabel } from '../src/utils/relative-day.js';

const ZONE = 'America/Los_Angeles';

test('counts calendar days, not elapsed 24-hour periods, and prints the local date', () => {
  // Wednesday 6 PM read Thursday 7 AM: 13 elapsed hours, one calendar day.
  assert.equal(
    relativeDayLabel('2026-01-15T02:00:00Z', ZONE, new Date('2026-01-15T15:00:00Z')),
    'Yesterday, Wed 2026-01-14'
  );
  // Friday 4 PM read Monday 7 AM: 2.6 elapsed days, three calendar days.
  assert.equal(
    relativeDayLabel('2026-01-17T00:00:00Z', ZONE, new Date('2026-01-19T15:00:00Z')),
    '3 days ago, Fri 2026-01-16'
  );
  // Saturday 5 PM read Thursday 7 AM: 4.6 elapsed days, five calendar days.
  assert.equal(
    relativeDayLabel('2026-01-18T01:00:00Z', ZONE, new Date('2026-01-22T15:00:00Z')),
    '5 days ago, Sat 2026-01-17'
  );
  assert.equal(
    relativeDayLabel('2026-01-15T15:00:00Z', ZONE, new Date('2026-01-16T07:59:00Z')),
    'Today, Thu 2026-01-15'
  );
});

test("the activity's time zone sets both the day boundary and the printed date", () => {
  const timestamp = '2026-01-21T03:30:00Z';
  const now = new Date('2026-01-21T18:00:00Z');
  assert.equal(relativeDayLabel(timestamp, ZONE, now), 'Yesterday, Tue 2026-01-20');
  assert.equal(relativeDayLabel(timestamp, 'UTC', now), 'Today, Wed 2026-01-21');
});

test('a daylight-saving change does not shift the day count', () => {
  // Clocks move forward on Sunday 2026-03-08, so that day has 23 hours.
  assert.equal(
    relativeDayLabel('2026-03-08T07:30:00Z', ZONE, new Date('2026-03-09T07:30:00Z')),
    '2 days ago, Sat 2026-03-07'
  );
});

test('a date after today is never labelled Today', () => {
  const now = new Date('2026-01-15T20:00:00Z'); // Thursday noon Pacific
  assert.equal(relativeDayLabel('2026-01-16T20:00:00Z', ZONE, now), 'Future date, Fri 2026-01-16');
  // One minute past local midnight is already tomorrow's date.
  assert.equal(relativeDayLabel('2026-01-16T08:01:00Z', ZONE, now), 'Future date, Fri 2026-01-16');
  // Later today still carries today's date, so the label and the date agree.
  assert.equal(relativeDayLabel('2026-01-16T07:59:00Z', ZONE, now), 'Today, Thu 2026-01-15');
});

test('an unknown time zone falls back and an unreadable timestamp is reported, without throwing', () => {
  assert.match(relativeDayLabel('2026-01-20T18:00:00Z', 'Not/AZone'), /\d{4}-\d{2}-\d{2}$/);
  assert.equal(relativeDayLabel('not a date', ZONE), 'date not reported');
});

test('newestFirst sorts a copy and puts unreadable timestamps last', () => {
  const input = [
    { timestamp: 'garbage' },
    { timestamp: '2026-01-01T00:00:00Z' },
    { timestamp: '2026-01-03T00:00:00Z' },
  ];
  assert.deepEqual(newestFirst(input).map(({ timestamp }) => timestamp), [
    '2026-01-03T00:00:00Z',
    '2026-01-01T00:00:00Z',
    'garbage',
  ]);
  assert.equal(input[0].timestamp, 'garbage');
});
