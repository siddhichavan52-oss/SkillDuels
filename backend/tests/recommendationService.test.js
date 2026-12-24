import test from 'node:test';
import assert from 'node:assert/strict';
import { generateRecommendations } from '../src/services/recommendationService.js';

function category(id, name, {
  accuracy = null,
  scoredAnswers = 0,
  scoredMatches = 0,
  answeredQuestions = scoredAnswers,
  matches = scoredMatches,
} = {}) {
  return {
    id,
    name,
    accuracy: {
      value: accuracy,
      sampleSize: { answeredQuestions: scoredAnswers, matches: scoredMatches },
    },
    sampleSize: { answeredQuestions, matches },
  };
}

function profile(categories = [], strongestCategory = null) {
  return { categories, strongestCategory };
}

function playable(...items) {
  return items.map(({ id, name }) => ({ id, name, canPlay: true }));
}

test('new player receives deterministic exploration recommendations only for playable categories', () => {
  const recommendations = generateRecommendations({
    profile: profile(),
    categories: [
      { id: 'zeta', name: 'Zeta', canPlay: true },
      { id: 'logic', name: 'Logic', canPlay: true },
      { id: 'unplayable', name: 'Unplayable', canPlay: false },
      { id: 'math', name: 'Math', canPlay: true },
      { id: 'science', name: 'Science', canPlay: true },
      { id: 'history', name: 'History', canPlay: true },
    ],
  });

  assert.deepEqual(recommendations.map((item) => item.categoryName), ['History', 'Logic', 'Math', 'Science']);
  assert.ok(recommendations.every((item) => item.type === 'exploration' && item.reason));
  assert.equal(recommendations.length, 4);
});

test('practice eligibility uses exactly 10 scored answers, 2 matches, and accuracy below 60%', () => {
  const atThreshold = category('threshold', 'Threshold', {
    accuracy: 50, scoredAnswers: 10, scoredMatches: 2,
  });
  const atAccuracyBoundary = category('sixty', 'Sixty', {
    accuracy: 60, scoredAnswers: 10, scoredMatches: 2,
  });
  const tooFewAnswers = category('nine', 'Nine', {
    accuracy: 20, scoredAnswers: 9, scoredMatches: 2,
  });
  const tooFewMatches = category('one-match', 'One Match', {
    accuracy: 20, scoredAnswers: 10, scoredMatches: 1,
  });
  const recommendations = generateRecommendations({
    profile: profile([atThreshold, atAccuracyBoundary, tooFewAnswers, tooFewMatches]),
    categories: playable(atThreshold, atAccuracyBoundary, tooFewAnswers, tooFewMatches),
  });

  assert.equal(recommendations[0].categoryId, 'threshold');
  assert.equal(recommendations[0].type, 'practise_next');
  assert.ok(recommendations.every((item) => item.type !== 'practise_next' || item.categoryId === 'threshold'));
});

test('practice ties are name-sorted and a weak playable category is recommended only once', () => {
  const alpha = category('alpha', 'Alpha', { accuracy: 40, scoredAnswers: 10, scoredMatches: 2 });
  const beta = category('beta', 'Beta', { accuracy: 40, scoredAnswers: 10, scoredMatches: 2 });
  const unavailable = category('offline', 'Offline', { accuracy: 10, scoredAnswers: 12, scoredMatches: 3 });
  const recommendations = generateRecommendations({
    profile: profile([alpha, beta, unavailable]),
    categories: [
      ...playable(alpha, beta),
      { id: 'offline', name: 'Offline', canPlay: false },
    ],
  });

  assert.deepEqual(recommendations.slice(0, 2).map((item) => item.categoryId), ['alpha', 'beta']);
  assert.equal(recommendations.filter((item) => item.categoryId === 'alpha').length, 1);
  assert.ok(recommendations.every((item) => item.categoryId !== 'offline'));
});

test('keep-it-up follows practice recommendations and is omitted when strongest is not supported or playable', () => {
  const weak = category('weak', 'Weak', { accuracy: 40, scoredAnswers: 10, scoredMatches: 2 });
  const strong = category('strong', 'Strong', { accuracy: 90, scoredAnswers: 10, scoredMatches: 2 });
  const recommendations = generateRecommendations({
    profile: profile([weak, strong], strong),
    categories: playable(weak, strong),
  });

  assert.deepEqual(recommendations.slice(0, 2).map((item) => item.type), ['practise_next', 'keep_it_up']);
  assert.equal(recommendations[1].categoryId, 'strong');
  assert.ok(recommendations.every((item) => item.reason));

  const unsupportedStrongest = category('strong', 'Strong', {
    accuracy: 90, scoredAnswers: 9, scoredMatches: 2,
  });
  const withoutKeepItUp = generateRecommendations({
    profile: profile([weak, unsupportedStrongest], unsupportedStrongest),
    categories: playable(weak, unsupportedStrongest),
  });
  assert.ok(withoutKeepItUp.every((item) => item.type !== 'keep_it_up'));
});

test('exploration orders by fewest saved answers then category name', () => {
  const alpha = category('alpha', 'Alpha', { answeredQuestions: 2, matches: 1 });
  const beta = category('beta', 'Beta', { answeredQuestions: 2, matches: 1 });
  const least = category('least', 'Least', { answeredQuestions: 1, matches: 1 });
  const recommendations = generateRecommendations({
    profile: profile([alpha, beta, least]),
    categories: playable(alpha, beta, least),
  });

  assert.deepEqual(recommendations.map((item) => item.categoryId), ['least', 'alpha', 'beta']);
});
