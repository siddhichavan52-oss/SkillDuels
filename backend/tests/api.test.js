import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { runSeed } from '../src/seeds/seedRunner.js';
import { User } from '../src/models/User.js';
import { dayKey, weekKey } from '../src/services/xpService.js';

let mongoServer;
let adminToken;
let playerToken;
let playerId;

before(async () => {
  process.env.NODE_ENV = 'test';
  mongoServer = await MongoMemoryServer.create({
    instance: { launchTimeout: 120000 },
  });
  const uri = mongoServer.getUri();
  await connectDB(uri);

  // Seed the test database (categories & questions only, no demo accounts)
  await runSeed();

  // 1. Authenticate as admin (admin@gmail.com / pass123)
  const adminRes = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@gmail.com', password: 'pass123' });
  adminToken = adminRes.body.token;

  // 2. Create test player via register -> assigned player role
  const playerRes = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Ava Sharma', email: 'ava@skillduels.dev', password: 'Player@123' });
  playerToken = playerRes.body.token;
  playerId = playerRes.body.user.id;

  // Set initial XP/stats on test player for leaderboard & tier testing
  await User.findByIdAndUpdate(playerId, {
    xp: 2650,
    weekly: { key: weekKey(), xp: 410, matches: 2 },
    matches: 12,
    wins: 7,
    losses: 4,
    draws: 1,
    winStreak: 1,
    streak: 2,
    lastPlayed: dayKey(-1),
    categoriesPlayed: ['technical', 'aptitude', 'logic'],
    badges: ['first_win', 'polymath', 'veteran'],
  });

  // Create additional test players for leaderboard aggregation tests
  await User.create([
    {
      name: 'Rohan Mehta',
      email: 'rohan.mehta@test.dev',
      password: 'Password1',
      role: 'player',
      xp: 21400,
      weekly: { key: weekKey(), xp: 1350, matches: 4 },
      matches: 96,
      wins: 71,
      losses: 25,
      streak: 1,
      lastPlayed: dayKey(),
    },
    {
      name: 'Priya Nair',
      email: 'priya.nair@test.dev',
      password: 'Password1',
      role: 'player',
      xp: 17850,
      weekly: { key: weekKey(), xp: 2300, matches: 6 },
      matches: 88,
      wins: 60,
      losses: 28,
      streak: 1,
      lastPlayed: dayKey(),
    },
  ]);

  await User.create([
    {
      _id: new mongoose.Types.ObjectId('000000000000000000000001'),
      name: 'Ava Sharma',
      email: 'tie.ava.one@test.dev',
      password: 'Password1',
      role: 'player',
      xp: 2650,
      weekly: { key: weekKey(), xp: 410, matches: 2 },
      matches: 4,
      wins: 2,
    },
    {
      _id: new mongoose.Types.ObjectId('000000000000000000000002'),
      name: 'Aaron Same XP',
      email: 'tie.aaron@test.dev',
      password: 'Password1',
      role: 'player',
      xp: 2650,
      weekly: { key: weekKey(), xp: 410, matches: 2 },
      matches: 4,
      wins: 2,
    },
    {
      _id: new mongoose.Types.ObjectId('000000000000000000000003'),
      name: 'Ava Sharma',
      email: 'tie.ava.two@test.dev',
      password: 'Password1',
      role: 'player',
      xp: 2650,
      weekly: { key: weekKey(), xp: 410, matches: 2 },
      matches: 6,
      wins: 3,
    },
  ]);
});

after(async () => {
  await disconnectDB();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

// Health check & security headers
test('GET /api/health should return 200 with status healthy and security headers', async () => {
  const res = await request(app).get('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'healthy');
  // Check Helmet security headers (NFR-02)
  assert.ok(res.headers['x-content-type-options']);
});

// Phase 1: Auth & Validation tests
test('Auth: Register new player with valid credentials', async () => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({
      name: 'Test Cadet',
      email: 'cadet@skillduels.dev',
      password: 'CadetPassword1',
    });

  assert.equal(res.status, 201);
  assert.ok(res.body.token);
  assert.equal(res.body.user.name, 'Test Cadet');
  assert.equal(res.body.user.role, 'player');
});

test('Auth: Reject duplicate email registration', async () => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({
      name: 'Another Ava',
      email: 'ava@skillduels.dev',
      password: 'Password123',
    });

  assert.equal(res.status, 409);
  assert.ok(res.body.errors.email);
});

test('Auth: Reject weak password during registration', async () => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({
      name: 'Weak Pass',
      email: 'weak@skillduels.dev',
      password: '123',
    });

  assert.equal(res.status, 400);
  assert.ok(res.body.errors.password);
});

test('Auth: Authenticate /api/auth/me returns user profile and tier progress', async () => {
  const res = await request(app)
    .get('/api/auth/me')
    .set('Authorization', `Bearer ${playerToken}`);

  assert.equal(res.status, 200);
  assert.equal(res.body.user.email, 'ava@skillduels.dev');
  assert.ok(res.body.tierProgress);
  assert.equal(res.body.tierProgress.current.name, 'Challenger');
});

test('Recommendations: authenticated endpoint returns only playable categories with reasons', async () => {
  const anonymous = await request(app).get('/api/recommendations');
  assert.equal(anonymous.status, 401);

  const [res, categoryRes] = await Promise.all([
    request(app)
      .get('/api/recommendations')
      .set('Authorization', `Bearer ${playerToken}`),
    request(app).get('/api/categories'),
  ]);
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.body.recommendations));
  assert.ok(res.body.recommendations.length <= 4);
  assert.ok(res.body.recommendations.every((item) => typeof item.reason === 'string' && item.reason.length > 0));
  const playableIds = new Set(categoryRes.body.categories.filter((item) => item.canPlay).map((item) => item.id));
  assert.ok(res.body.recommendations.every((item) => playableIds.has(item.categoryId)));
});

// RBAC tests (NFR-03)
test('RBAC: Non-admin player forbidden from creating categories', async () => {
  const res = await request(app)
    .post('/api/categories')
    .set('Authorization', `Bearer ${playerToken}`)
    .send({
      name: 'Hacking 101',
      description: 'Unauthorized category creation attempt.',
    });

  assert.equal(res.status, 403);
});

test('RBAC: Admin can create and retrieve a new category', async () => {
  const res = await request(app)
    .post('/api/categories')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      name: 'Cloud Computing',
      description: 'AWS, GCP, serverless and distributed infrastructure basics.',
      icon: 'globe',
      color: '#3DD9A8',
    });

  assert.equal(res.status, 201);
  assert.equal(res.body.category.name, 'Cloud Computing');
});

// Phase 2: Match Creation & Disconnect Persistence
test('Match: Create match with shuffled questions and answers', async () => {
  const res = await request(app)
    .post('/api/matches/create')
    .set('Authorization', `Bearer ${playerToken}`)
    .send({
      categoryId: 'technical',
      mode: 'live',
    });

  assert.equal(res.status, 201);
  assert.ok(res.body.matchId);
  assert.equal(res.body.questions.length, 6);
  assert.ok(res.body.questions[0].options.length === 4);
});

test('Disconnect Persistence (NFR-04): Save draft and recover interrupted duel', async () => {
  // 1. Save mid-duel draft
  const draftPayload = {
    categoryId: 'technical',
    mode: 'live',
    oppName: 'Rohan Mehta',
    myScore: 420,
    oppScore: 350,
    correct: 3,
    total: 6,
    quick: 2,
  };

  const saveRes = await request(app)
    .post('/api/matches/draft')
    .set('Authorization', `Bearer ${playerToken}`)
    .send(draftPayload);

  assert.equal(saveRes.status, 200);
  assert.equal(saveRes.body.draft.myScore, 420);

  // 2. Fetch draft
  const getRes = await request(app)
    .get('/api/matches/draft')
    .set('Authorization', `Bearer ${playerToken}`);

  assert.equal(getRes.status, 200);
  assert.equal(getRes.body.draft.myScore, 420);

  // 3. Recover interrupted draft
  const recoverRes = await request(app)
    .post('/api/matches/recover')
    .set('Authorization', `Bearer ${playerToken}`);

  assert.equal(recoverRes.status, 200);
  assert.equal(recoverRes.body.recovered, true);
  assert.ok(recoverRes.body.summary.xpGained >= 420);

  // 4. Verify draft is cleared after recovery
  const emptyRes = await request(app)
    .get('/api/matches/draft')
    .set('Authorization', `Bearer ${playerToken}`);
  assert.equal(emptyRes.body.draft, null);
});

// Phase 3: Match completion, XP/streak calculation, and Leaderboard
test('Match: Record match completion and calculate streak & XP', async () => {
  const opponentRes = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Match Opponent', email: 'match.opponent@skillduels.dev', password: 'Opponent@123' });
  assert.equal(opponentRes.status, 201);

  const created = await request(app)
    .post('/api/matches/create')
    .set('Authorization', `Bearer ${playerToken}`)
    .send({ categoryId: 'technical', mode: 'live', opponent: { id: opponentRes.body.user.id } });
  assert.equal(created.status, 201);
  const answers = created.body.questions.map((question) => ({ questionId: question.id, choice: question.answer, time: 0 }));
  const opponentAnswers = created.body.questions.map((question) => ({ questionId: question.id, choice: (question.answer + 1) % 4, time: 0 }));

  const firstSubmit = await request(app)
    .post('/api/matches/record')
    .set('Authorization', `Bearer ${playerToken}`)
    .send({ matchId: created.body.matchId, answers, myScore: 0, xp: 999999 });
  assert.equal(firstSubmit.status, 200);
  assert.equal(firstSubmit.body.pending, true);

  const opponentSubmit = await request(app)
    .post('/api/matches/record')
    .set('Authorization', `Bearer ${opponentRes.body.token}`)
    .send({ matchId: created.body.matchId, answers: opponentAnswers });
  assert.equal(opponentSubmit.status, 200);

  const res = await request(app)
    .post('/api/matches/record')
    .set('Authorization', `Bearer ${playerToken}`)
    .send({ matchId: created.body.matchId, answers, myScore: 0, xp: 999999 });

  assert.equal(res.status, 200);
  assert.equal(res.body.result, 'win');
  assert.equal(res.body.breakdown.result, 100); // 100 bonus for win
  assert.ok(res.body.xpGained >= answers.length * 150 + 100);
});

test('Leaderboard: Global leaderboard returns ranked players excluding admins', async () => {
  const res = await request(app)
    .get('/api/leaderboard/global?limit=5')
    .set('Authorization', `Bearer ${playerToken}`);

  assert.equal(res.status, 200);
  assert.ok(res.body.leaderboard.length <= 5);
  assert.equal(res.body.leaderboard[0].rank, 1);
  assert.ok(res.body.userRank >= 1);
  // Verify no admin in leaderboard
  const hasAdmin = res.body.leaderboard.some((u) => u.name === 'Admin');
  assert.equal(hasAdmin, false);
});

test('Leaderboard: Weekly leaderboard computes current week XP', async () => {
  const res = await request(app)
    .get('/api/leaderboard/weekly')
    .set('Authorization', `Bearer ${playerToken}`);

  assert.equal(res.status, 200);
  assert.equal(res.body.kind, 'weekly');
  assert.ok(res.body.leaderboard.length > 0);
  assert.ok(res.body.weekKey);
});

test('Leaderboard: Get calling user rank profile', async () => {
  const res = await request(app)
    .get('/api/leaderboard/me')
    .set('Authorization', `Bearer ${playerToken}`);

  assert.equal(res.status, 200);
  assert.ok(res.body.globalRank >= 1);
  assert.ok(res.body.weeklyRank >= 1);
  assert.ok(res.body.tier);
});

test('Leaderboard: XP ties use name and id ordering, and /me ranks match list positions', async () => {
  const [globalRes, weeklyRes, ranksRes] = await Promise.all([
    request(app)
      .get('/api/leaderboard/global?limit=100')
      .set('Authorization', `Bearer ${playerToken}`),
    request(app)
      .get('/api/leaderboard/weekly?limit=100')
      .set('Authorization', `Bearer ${playerToken}`),
    request(app)
      .get('/api/leaderboard/me')
      .set('Authorization', `Bearer ${playerToken}`),
  ]);

  assert.equal(globalRes.status, 200);
  assert.equal(weeklyRes.status, 200);
  assert.equal(ranksRes.status, 200);

  const tiedGlobal = globalRes.body.leaderboard.filter((item) => item.xp === 2650);
  assert.deepEqual(tiedGlobal.map((item) => item.name), [
    'Aaron Same XP',
    'Ava Sharma',
    'Ava Sharma',
  ]);
  const sameNameIds = tiedGlobal.filter((item) => item.name === 'Ava Sharma').map((item) => item.id);
  assert.deepEqual(sameNameIds, [...sameNameIds].sort());

  const playerGlobalRow = globalRes.body.leaderboard.find((item) => item.id === playerId);
  const playerWeeklyRow = weeklyRes.body.leaderboard.find((item) => item.id === playerId);
  assert.equal(ranksRes.body.globalRank, playerGlobalRow.rank);
  assert.equal(ranksRes.body.weeklyRank, playerWeeklyRow.rank);
});

test('Leaderboard: zero-week players remain ranked and weekly rows include all-time win rate', async () => {
  const registered = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Zero Week Player', email: 'zero.week@test.dev', password: 'ZeroWeek@123' });
  assert.equal(registered.status, 201);

  await User.findByIdAndUpdate(registered.body.user.id, {
    xp: 300,
    matches: 8,
    wins: 4,
    weekly: { key: '2000-W01', xp: 900, matches: 7 },
  });

  const [weeklyRes, ranksRes] = await Promise.all([
    request(app).get('/api/leaderboard/weekly?limit=100'),
    request(app)
      .get('/api/leaderboard/me')
      .set('Authorization', `Bearer ${registered.body.token}`),
  ]);
  assert.equal(weeklyRes.status, 200);
  assert.equal(ranksRes.status, 200);

  const row = weeklyRes.body.leaderboard.find((item) => item.id === registered.body.user.id);
  assert.ok(row);
  assert.equal(row.xp, 0);
  assert.equal(row.matches, 0);
  assert.equal(row.winRate, 50);
  assert.equal(ranksRes.body.weeklyRank, row.rank);
});
