// Unit tests for the sign-in "ticket" (JWT) helpers in services/tokens.js.
// Run with: npm test  (from the backend folder)
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { makeToken, readToken } from '../services/tokens.js';

before(() => {
  process.env.JWT_SECRET = 'test-secret';
});

const fakeUser = () => ({ _id: new mongoose.Types.ObjectId(), username: 'ali' });

test('a token made for a user reads back as that same user', () => {
  const user = fakeUser();
  const token = makeToken(user);
  assert.deepEqual(readToken(token), { id: user._id.toString(), username: 'ali' });
});

test('tokens expire after 7 days', () => {
  const { iat, exp } = jwt.decode(makeToken(fakeUser()));
  assert.equal(exp - iat, 7 * 24 * 60 * 60);
});

test('an edited token is rejected', () => {
  const [header, , signature] = makeToken(fakeUser()).split('.');
  const forgedBody = Buffer.from(JSON.stringify({ userId: 'someone-else', username: 'admin' })).toString('base64url');
  assert.throws(() => readToken(`${header}.${forgedBody}.${signature}`), /invalid signature/);
});

test('a token signed with a different secret is rejected', () => {
  const token = jwt.sign({ userId: 'x', username: 'x' }, 'not-our-secret');
  assert.throws(() => readToken(token), /invalid signature/);
});

test('an expired token is rejected', () => {
  const token = jwt.sign({ userId: 'x', username: 'x' }, process.env.JWT_SECRET, { expiresIn: -10 });
  assert.throws(() => readToken(token), /jwt expired/);
});

test('a missing or made-up token is rejected', () => {
  assert.throws(() => readToken(undefined));
  assert.throws(() => readToken(''));
  assert.throws(() => readToken('not-a-token'));
});
