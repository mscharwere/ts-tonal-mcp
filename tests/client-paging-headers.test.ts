import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';

// Tonal ignores x-paginate-* on /user-workouts; client 0.7.1 switched to pg-* headers.
// This reads the installed package instead of constructing a client, so it never logs in
// or touches the on-disk token cache.
test('the installed Tonal client pages /user-workouts with pg-* headers', () => {
  const entry = createRequire(import.meta.url).resolve('@dlwiest/ts-tonal-client');
  const source = readFileSync(path.join(path.dirname(entry), 'index.esm.js'), 'utf8');
  const start = source.indexOf('async getUserWorkouts(offset = 0');
  assert.notEqual(start, -1, 'workout service getUserWorkouts not found');
  const method = source.slice(start, start + 800);

  assert.match(method, /'pg-offset'/);
  assert.match(method, /'pg-limit'/);
  assert.doesNotMatch(method, /x-paginate/);
});
