import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateLearningProfile } from '../src/services/learningProfileService.js';

const userId = 'profile-player';
let nextQuestionId = 0;

function answer(correct, time = 2, answered = true) {
  nextQuestionId += 1;
  return { questionId: `fixture-question-${nextQuestionId}`, answered, choice: answered ? 0 : null, correct, time: answered ? time : null };
}

function match({ matchId, categoryId = 'logic', answers, day = 1, completedAt, createdAt, status = 'completed', forfeited = false }) {
  return {
    matchId,
    categoryId,
    status,
    completedAt: completedAt === undefined ? new Date(`2026-01-${String(day).padStart(2, '0')}T12:00:00Z`) : completedAt,
    createdAt: createdAt ?? new Date(`2026-01-${String(day).padStart(2, '0')}T10:00:00Z`),
    players: [{ userId, forfeited, answers }],
  };
}

test('counts only completed, non-forfeited matches that contain saved answers', () => {
  const profile = calculateLearningProfile({
    userId,
    categories: [{ id: 'logic', name: 'Logic' }],
    matches: [
      match({ matchId: 'valid', answers: [answer(true, 1), answer(false, 5), answer(false, null, false)] }),
      match({ matchId: 'empty', answers: [] }),
      match({ matchId: 'unfinished', answers: [answer(true)], status: 'in_progress' }),
      match({ matchId: 'forfeited-player', answers: [answer(true)], forfeited: true }),
      match({ matchId: 'forfeited-match', answers: [answer(true)], status: 'forfeited' }),
      { ...match({ matchId: 'opponent-forfeited', answers: [answer(true)] }), players: [
        { userId, forfeited: false, answers: [answer(true)] },
        { userId: 'other-player', forfeited: true, answers: [answer(false)] },
      ] },
    ],
  });

  assert.equal(profile.metrics.matches.value, 1);
  assert.equal(profile.metrics.answeredQuestions.value, 2);
  assert.equal(profile.metrics.accuracy.value, 50);
  assert.deepEqual(profile.metrics.accuracy.sampleSize, { answeredQuestions: 2, matches: 1 });
  assert.equal(profile.metrics.averageResponseTimeSeconds.value, 3);
  assert.deepEqual(profile.metrics.averageResponseTimeSeconds.sampleSize, { answeredQuestions: 2, matches: 1 });
});

test('calculates consistency and improvement from eligible matches in completion order', () => {
  const correctCounts = [0, 0, 0, 3, 3, 3];
  const completedDays = [1, 2, null, 4, 6, 7];
  const matches = correctCounts.map((count, index) => match({
    matchId: `trend-${index}`,
    day: index + 1,
    // This match sorts by createdAt when completedAt is absent.
    completedAt: completedDays[index] === null ? null : new Date(`2026-01-${String(completedDays[index]).padStart(2, '0')}T12:00:00Z`),
    createdAt: new Date(`2026-01-${String(completedDays[index] ?? 5).padStart(2, '0')}T10:00:00Z`),
    answers: [0, 1, 2].map((answerIndex) => answer(answerIndex < count, answerIndex + 1)),
  }));
  const profile = calculateLearningProfile({ matches, userId });

  assert.equal(profile.metrics.consistencyVariationPercentagePoints.value !== null, true);
  assert.deepEqual(profile.metrics.consistencyVariationPercentagePoints.sampleSize, { answeredQuestions: 18, matches: 6 });
  assert.equal(profile.metrics.improvementPercentagePoints.value, 33.3);
  assert.deepEqual(profile.metrics.improvementPercentagePoints.sampleSize, { answeredQuestions: 18, matches: 6 });
  assert.equal(profile.thresholds.consistencyMinimumMatches, 5);
  assert.equal(profile.thresholds.improvementWindowMatches, 3);
});

test('category thresholds use answer and match counts; tied extrema are unlabeled', () => {
  const matches = [
    ...[0, 1].map((index) => match({ matchId: `logic-${index}`, categoryId: 'logic', answers: Array.from({ length: 5 }, () => answer(true)) })),
    ...[0, 1].map((index) => match({ matchId: `tech-${index}`, categoryId: 'technical', answers: Array.from({ length: 5 }, () => answer(true)) })),
    match({ matchId: 'one-lucky-match', categoryId: 'aptitude', answers: [answer(true)] }),
  ];
  const profile = calculateLearningProfile({
    matches,
    categories: [
      { id: 'logic', name: 'Logic' },
      { id: 'technical', name: 'Technical' },
      { id: 'aptitude', name: 'Aptitude' },
    ],
    userId,
  });

  assert.equal(profile.categories.find((category) => category.id === 'aptitude').eligibleForStrength, false);
  assert.deepEqual(profile.categories.find((category) => category.id === 'logic').sampleSize, { answeredQuestions: 10, matches: 2 });
  assert.equal(profile.strongestCategory, null);
  assert.equal(profile.weakestCategory, null);

  const oneUniqueLow = calculateLearningProfile({
    userId,
    categories: [{ id: 'logic', name: 'Logic' }, { id: 'technical', name: 'Technical' }, { id: 'aptitude', name: 'Aptitude' }],
    matches: [
      ...matches.filter((item) => item.categoryId !== 'aptitude'),
      ...[0, 1].map((index) => match({ matchId: `low-${index}`, categoryId: 'aptitude', answers: Array.from({ length: 5 }, () => answer(false)) })),
    ],
  });
  assert.equal(oneUniqueLow.strongestCategory, null);
  assert.equal(oneUniqueLow.weakestCategory.id, 'aptitude');
  assert.equal(oneUniqueLow.categoryComparison.strongestTied, true);
  assert.equal(oneUniqueLow.categoryComparison.weakestTied, false);
});

test('metrics without enough data return null and category separation remains possible', () => {
  const profile = calculateLearningProfile({
    userId,
    matches: [match({ matchId: 'single', categoryId: 'aptitude', answers: [answer(false)] })],
  });

  assert.equal(profile.metrics.consistencyVariationPercentagePoints.value, null);
  assert.equal(profile.metrics.improvementPercentagePoints.value, null);
  assert.equal(profile.strongestCategory, null);
  assert.equal(profile.weakestCategory, null);
  assert.equal(profile.categories[0].id, 'aptitude');
  assert.deepEqual(profile.categories[0].sampleSize, { answeredQuestions: 1, matches: 1 });

  const empty = calculateLearningProfile({ userId });
  assert.equal(empty.metrics.accuracy.value, null);
  assert.equal(empty.metrics.averageResponseTimeSeconds.value, null);
  assert.equal(empty.metrics.consistencyVariationPercentagePoints.value, null);
  assert.equal(empty.metrics.improvementPercentagePoints.value, null);
});
