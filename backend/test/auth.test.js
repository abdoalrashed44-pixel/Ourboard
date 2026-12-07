// Integration tests for the register / login routes in routes/auth.js.
// The real Express router runs on a random local port and is called over HTTP. MongoDB is
// replaced by a small in-memory list of users, so no database is needed to run these.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import authRoutes from '../routes/auth.js';
import { readToken } from '../services/tokens.js';

let server;
let baseUrl;
let users; // the fake database: username → user document
let queries; // every filter the routes passed to the database, to check what they look up

before(async () => {
  process.env.JWT_SECRET = 'test-secret';

  // Stand-ins for the three User model calls the routes make
  User.exists = async (filter) => {
    queries.push(filter);
    return users.has(filter.username) ? { _id: users.get(filter.username)._id } : null;
  };
  User.findOne = async (filter) => {
    queries.push(filter);
    return typeof filter.username === 'string' ? users.get(filter.username) ?? null : null;
  };
  User.create = async ({ username, passwordHash }) => {
    const user = { _id: new mongoose.Types.ObjectId(), username, passwordHash };
    users.set(username, user);
    return user;
  };

  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/api/auth`;
});

after(() => server.close());

beforeEach(() => {
  users = new Map();
  queries = [];
});

async function post(path, body) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

// --- Register --------------------------------------------------------------------------

test('register creates an account and signs the user in', async () => {
  const { status, body } = await post('/register', { username: 'Ali_99', password: 'secret1' });
  assert.equal(status, 200);
  assert.equal(body.username, 'ali_99', 'usernames are stored in lower case');
  assert.deepEqual(readToken(body.token), { id: body.userId, username: 'ali_99' });
});

test('register stores only a bcrypt hash of the password, never the password itself', async () => {
  await post('/register', { username: 'ali', password: 'secret1' });
  const stored = users.get('ali');
  assert.notEqual(stored.passwordHash, 'secret1');
  assert.match(stored.passwordHash, /^\$2[aby]\$10\$/);
  assert.ok(await bcrypt.compare('secret1', stored.passwordHash));
});

test('register rejects usernames that are too short, too long or have other characters', async () => {
  for (const username of ['ab', 'a'.repeat(21), 'ali smith', 'ali!', '']) {
    const { status, body } = await post('/register', { username, password: 'secret1' });
    assert.equal(status, 400, `"${username}" should be refused`);
    assert.match(body.error, /Username/);
  }
  assert.equal(users.size, 0);
});

test('register rejects passwords shorter than 6 characters', async () => {
  const { status, body } = await post('/register', { username: 'ali', password: '12345' });
  assert.equal(status, 400);
  assert.match(body.error, /at least 6/);
  assert.equal(users.size, 0);
});

test('register refuses a username that is taken, ignoring upper/lower case', async () => {
  await post('/register', { username: 'ali', password: 'secret1' });
  const { status, body } = await post('/register', { username: 'ALI', password: 'other-password' });
  assert.equal(status, 409);
  assert.equal(body.error, 'That username is taken');
});

test('register treats a duplicate-key error from MongoDB (two sign-ups at once) as "taken"', async (t) => {
  t.mock.method(User, 'create', async () => {
    throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
  });
  const { status } = await post('/register', { username: 'ali', password: 'secret1' });
  assert.equal(status, 409);
});

test('register answers 500 with a plain message when the database fails', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(User, 'create', async () => {
    throw new Error('connection lost');
  });
  const { status, body } = await post('/register', { username: 'ali', password: 'secret1' });
  assert.equal(status, 500);
  assert.equal(body.error, 'Could not create the account');
});

// --- Login -----------------------------------------------------------------------------

test('login with the right password signs the user in', async () => {
  const registered = (await post('/register', { username: 'ali', password: 'secret1' })).body;
  const { status, body } = await post('/login', { username: '  Ali ', password: 'secret1' });
  assert.equal(status, 200);
  assert.equal(body.userId, registered.userId);
  assert.deepEqual(readToken(body.token), { id: registered.userId, username: 'ali' });
});

test('login gives the same answer for a wrong password and an unknown username', async () => {
  await post('/register', { username: 'ali', password: 'secret1' });
  const wrongPassword = await post('/login', { username: 'ali', password: 'wrong-pass' });
  const unknownUser = await post('/login', { username: 'nobody', password: 'secret1' });
  assert.equal(wrongPassword.status, 401);
  assert.equal(unknownUser.status, 401);
  assert.equal(wrongPassword.body.error, 'Wrong username or password');
  assert.deepEqual(unknownUser.body, wrongPassword.body);
});

test('login is not fooled by a NoSQL-injection object in place of the username', async () => {
  await post('/register', { username: 'ali', password: 'secret1' });
  queries = [];
  const { status } = await post('/login', { username: { $ne: null }, password: 'secret1' });
  assert.equal(status, 401);
  // The object was turned into plain text before it reached the database query
  assert.equal(typeof queries[0].username, 'string');
});

test('login answers 500 with a plain message when the database fails', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(User, 'findOne', async () => {
    throw new Error('connection lost');
  });
  const { status, body } = await post('/login', { username: 'ali', password: 'secret1' });
  assert.equal(status, 500);
  assert.equal(body.error, 'Could not sign in');
});
