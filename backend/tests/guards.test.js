// Run with: npm test (from the backend folder). Needs no database or API key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkShape, checkShapeEvent, createAiLimiter, withTimeout,
  checkPrompt, checkImagePayload, GuardError, SHAPE_TYPES, MAX_SHAPE_BYTES,
} from '../services/guards.js';

const rect = { id: 'shape_1', type: 'rect', x: 10, y: 20, width: 100, height: 50, text: 'Login', rotation: 0 };

test('a normal shape of every board type passes', () => {
  for (const type of SHAPE_TYPES) assert.equal(checkShape({ ...rect, type }), null, type);
  assert.equal(checkShape({ id: 'l', type: 'line', points: [0, 0, 5, 5] }), null);
});

test('broken shapes are refused', () => {
  assert.ok(checkShape(null));
  assert.ok(checkShape([rect]));
  assert.ok(checkShape({ ...rect, id: '' }));
  assert.ok(checkShape({ ...rect, id: 42 }));
  assert.ok(checkShape({ ...rect, type: 'script' }));
  assert.ok(checkShape({ ...rect, x: 'left' }));
  assert.ok(checkShape({ ...rect, width: Infinity }));
  assert.ok(checkShape({ ...rect, y: 1e12 }));
  assert.ok(checkShape({ ...rect, points: 'nope' }));
  assert.ok(checkShape({ ...rect, points: [1, 'two'] }));
  assert.ok(checkShape({ ...rect, text: { evil: true } }));
  assert.ok(checkShape({ ...rect, type: 'image', src: 'x'.repeat(MAX_SHAPE_BYTES) }));
});

test('a 300 KB picture still passes', () => {
  assert.equal(checkShape({ ...rect, type: 'image', src: 'x'.repeat(300 * 1024) }), null);
});

test('delete only needs a valid id', () => {
  assert.equal(checkShapeEvent('shape:delete', { id: 'shape_1' }), null);
  assert.ok(checkShapeEvent('shape:delete', {}));
  assert.ok(checkShapeEvent('shape:delete', 'shape_1'));
  assert.equal(checkShapeEvent('shape:update', rect), null);
  assert.ok(checkShapeEvent('shape:add', { id: 'x' }));
});

test('withTimeout returns the answer when it is quick', async () => {
  assert.equal(await withTimeout(Promise.resolve('done'), 50), 'done');
});

test('withTimeout stops a slow request with a friendly message', async () => {
  const slow = new Promise((resolve) => setTimeout(resolve, 200));
  await assert.rejects(withTimeout(slow, 20), (err) => err instanceof GuardError && /too long/.test(err.message));
});

test('the limiter allows a few requests per window, per user', async () => {
  let clock = 0;
  const run = createAiLimiter({ maxRequests: 2, windowMs: 1000, now: () => clock });
  assert.equal(await run('ana', async () => 1), 1);
  assert.equal(await run('ana', async () => 2), 2);
  await assert.rejects(run('ana', async () => 3), /Too many AI requests/);
  assert.equal(await run('ben', async () => 'ben ok'), 'ben ok'); // others aren't affected
  clock = 1001;
  assert.equal(await run('ana', async () => 4), 4); // window passed
});

test('the limiter allows one request at a time per user', async () => {
  const run = createAiLimiter({ maxRequests: 10 });
  let finish;
  const first = run('ana', () => new Promise((resolve) => { finish = resolve; }));
  await assert.rejects(run('ana', async () => 'second'), /wait for your last AI request/);
  finish('first');
  assert.equal(await first, 'first');
  assert.equal(await run('ana', async () => 'third'), 'third');
});

test('a failed AI request still frees the user for the next one', async () => {
  const run = createAiLimiter({ maxRequests: 10 });
  await assert.rejects(run('ana', async () => { throw new Error('Gemini down'); }), /Gemini down/);
  assert.equal(await run('ana', async () => 'ok'), 'ok');
});

test('prompts must be non-empty text of sensible length', () => {
  assert.equal(checkPrompt('  login flow  '), 'login flow');
  assert.throws(() => checkPrompt(''), GuardError);
  assert.throws(() => checkPrompt({ $gt: '' }), GuardError);
  assert.throws(() => checkPrompt('a'.repeat(1001)), GuardError);
});

test('image payloads must be a real picture of sensible size', () => {
  const good = { imageBase64: 'iVBOR', mimeType: 'image/png', width: 100, height: 100 };
  assert.equal(checkImagePayload(good), good);
  assert.throws(() => checkImagePayload(null), GuardError);
  assert.throws(() => checkImagePayload({ ...good, imageBase64: '' }), GuardError);
  assert.throws(() => checkImagePayload({ ...good, mimeType: 'text/html' }), GuardError);
  assert.throws(() => checkImagePayload({ ...good, imageBase64: 'a'.repeat(7 * 1024 * 1024) }), GuardError);
});
