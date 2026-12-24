export const LEARNING_PROFILE_THRESHOLDS = Object.freeze({
  categoryMinimumAnsweredQuestions: 10,
  categoryMinimumMatches: 2,
  matchMinimumAnsweredQuestions: 3,
  consistencyMinimumMatches: 5,
  improvementMinimumMatches: 6,
  improvementWindowMatches: 3,
});

function round(value, places = 1) {
  // Turn the requested decimal places into a scale used by the rounding calculation.
  const factor = 10 ** places;
  // Rounding keeps displayed profile numbers readable without changing the underlying counts.
  return Math.round(value * factor) / factor;
}

function answered(answer) {
  // Prefer the saved answered flag; older records can infer it from a non-null choice.
  return typeof answer.answered === 'boolean' ? answer.answered : answer.choice !== null && answer.choice !== undefined;
}

function matchTime(match) {
  // Match chronology uses completion time when present and creation time for older records without it.
  const completed = new Date(match.completedAt || 0).getTime();
  const created = new Date(match.createdAt || 0).getTime();
  const value = Number.isFinite(completed) && completed > 0 ? completed : created;
  return Number.isFinite(value) ? value : 0;
}

function percentage(correct, total) {
  if (total === 0) return null;
  // Accuracy is the share of answered questions marked correct in the saved answer records.
  return round((correct / total) * 100);
}

function countDistinctMatches(items) {
  // Counting unique match IDs tells us how many separate duels contributed to a metric.
  return new Set(items.map((item) => item.matchId)).size;
}

function metric(value, items) {
  // The metric sample is the number of contributing answers and distinct contributing matches.
  return {
    value,
    sampleSize: {
      answeredQuestions: items.length,
      matches: countDistinctMatches(items),
    },
  };
}

function categoryResponseTime(items) {
  const timed = items.filter((item) => Number.isFinite(item.answer.time) && item.answer.time >= 0);
  // Category response time is the mean of that category's answered questions with valid saved times.
  const average = timed.length
    ? round(timed.reduce((sum, item) => sum + item.answer.time, 0) / timed.length, 2)
    : null;
  return metric(average, timed);
}

export function calculateLearningProfile({ matches = [], categories = [], userId }) {
  const categoryNames = new Map(categories.map((category) => [String(category.id), category.name]));
  const usableMatches = matches
    .filter((match) => match.status === 'completed')
    .map((match) => {
      const player = (match.players || []).find((entry) => String(entry.userId) === String(userId));
      // A duel is excluded if either participant forfeited, even if its final status is completed.
      if (!player || (match.players || []).some((entry) => entry.forfeited) || !Array.isArray(player.answers) || player.answers.length === 0) return null;
      return {
        matchId: String(match.matchId || match._id || `${match.categoryId}-${matchTime(match)}`),
        categoryId: String(match.categoryId || ''),
        completedAt: matchTime(match),
        answers: player.answers.filter(answered),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.completedAt - b.completedAt);

  const answerItems = usableMatches.flatMap((match) => match.answers.map((answer) => ({
    matchId: match.matchId,
    categoryId: match.categoryId,
    answer,
  })));
  // Accuracy ignores legacy answered records that do not contain a saved correct/incorrect value.
  const scoredItems = answerItems.filter((item) => typeof item.answer.correct === 'boolean');
  const timedItems = answerItems.filter((item) => Number.isFinite(item.answer.time) && item.answer.time >= 0);
  // The correct answer count is the number of scored answer records marked correct.
  const correctCount = scoredItems.filter((item) => item.answer.correct).length;

  // Average response time uses only answered answers that have a finite saved time.
  const averageResponseTime = timedItems.length
    ? round(timedItems.reduce((sum, item) => sum + item.answer.time, 0) / timedItems.length, 2)
    : null;

  // Match accuracy is calculated separately so consistency and trend compare duel-level results.
  const matchSamples = usableMatches.map((match) => {
    const answers = match.answers.filter((answer) => typeof answer.correct === 'boolean');
    // A match accuracy sample is correct answers divided by scored answers in that match.
    return {
      matchId: match.matchId,
      answers,
      accuracy: answers.length >= LEARNING_PROFILE_THRESHOLDS.matchMinimumAnsweredQuestions
        ? (answers.filter((answer) => answer.correct).length / answers.length) * 100
        : null,
    };
  }).filter((match) => match.accuracy !== null);

  let consistencyVariation = null;
  const consistencySamples = matchSamples.map((match) => match.accuracy);
  if (consistencySamples.length >= LEARNING_PROFILE_THRESHOLDS.consistencyMinimumMatches) {
    // The mean is the average accuracy across all matches that meet the per-match sample threshold.
    const mean = consistencySamples.reduce((sum, value) => sum + value, 0) / consistencySamples.length;
    // Sample standard deviation measures how much match accuracy typically varies around the player's mean.
    const variance = consistencySamples.reduce((sum, value) => sum + ((value - mean) ** 2), 0) / (consistencySamples.length - 1);
    consistencyVariation = round(Math.sqrt(variance), 1);
  }

  let improvement = null;
  let improvementSampleMatches = [...matchSamples];
  const windowSize = LEARNING_PROFILE_THRESHOLDS.improvementWindowMatches;
  if (matchSamples.length >= LEARNING_PROFILE_THRESHOLDS.improvementMinimumMatches) {
    const firstWindow = matchSamples.slice(0, windowSize);
    const latestWindow = matchSamples.slice(-windowSize);
    // Each window's accuracy is the arithmetic mean of its eligible match accuracies.
    const average = (items) => items.reduce((sum, item) => sum + item.accuracy, 0) / items.length;
    // Improvement is the latest three-match average accuracy minus the first three-match average.
    improvement = round(average(latestWindow) - average(firstWindow), 1);
    improvementSampleMatches = [...firstWindow, ...latestWindow];
  }

  // Group each answered record under the category stored on its parent Match.
  const perCategory = new Map();
  for (const item of answerItems) {
    if (!perCategory.has(item.categoryId)) perCategory.set(item.categoryId, []);
    perCategory.get(item.categoryId).push(item);
  }

  const categoriesWithMetrics = [...perCategory.entries()].map(([categoryId, items]) => {
    // Only category answers with a saved correct/incorrect value contribute to category accuracy.
    const accuracyItems = items.filter((item) => typeof item.answer.correct === 'boolean');
    // Category correct count is the number of those saved answers marked correct.
    const correct = accuracyItems.filter((item) => item.answer.correct).length;
    const matchCount = countDistinctMatches(items);
    // A category qualifies only after enough answered questions across multiple duels.
    const eligibleForStrength = items.length >= LEARNING_PROFILE_THRESHOLDS.categoryMinimumAnsweredQuestions
      && matchCount >= LEARNING_PROFILE_THRESHOLDS.categoryMinimumMatches
      && accuracyItems.length > 0;
    return {
      id: categoryId,
      name: categoryNames.get(categoryId) || 'Removed category',
      answeredQuestions: items.length,
      matches: matchCount,
      accuracy: metric(percentage(correct, accuracyItems.length), accuracyItems),
      averageResponseTimeSeconds: categoryResponseTime(items),
      sampleSize: { answeredQuestions: items.length, matches: matchCount },
      eligibleForStrength,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));

  const eligibleCategories = categoriesWithMetrics.filter((category) => category.eligibleForStrength);
  let strongestCategory = null;
  let weakestCategory = null;
  let strongestTied = false;
  let weakestTied = false;
  if (eligibleCategories.length >= 2) {
    const values = eligibleCategories.map((category) => category.accuracy.value);
    // The maximum and minimum identify the best and weakest eligible category accuracies.
    const max = Math.max(...values);
    const min = Math.min(...values);
    const strongest = eligibleCategories.filter((category) => Math.abs(category.accuracy.value - max) < 1e-9);
    const weakest = eligibleCategories.filter((category) => Math.abs(category.accuracy.value - min) < 1e-9);
    // More than one category at an extreme means the profile cannot name one unique category.
    strongestTied = strongest.length > 1;
    weakestTied = weakest.length > 1;
    // A category is named only when it is the unique highest or lowest; ties stay unlabeled.
    if (strongest.length === 1 && max !== min) strongestCategory = strongest[0];
    if (weakest.length === 1 && max !== min) weakestCategory = weakest[0];
  }

  // These sample counts describe the saved, completed, non-forfeited matches included above.
  const completedAnswerMatches = usableMatches.length;
  const matchesUsedForConsistency = matchSamples.flatMap((match) => match.answers.map((answer) => ({
    matchId: match.matchId,
  })));
  const improvementAnswers = improvementSampleMatches.flatMap((match) => match.answers.map(() => ({ matchId: match.matchId })));

  return {
    thresholds: LEARNING_PROFILE_THRESHOLDS,
    metrics: {
      answeredQuestions: {
        value: answerItems.length,
        sampleSize: { answeredQuestions: answerItems.length, matches: completedAnswerMatches },
      },
      matches: {
        value: completedAnswerMatches,
        sampleSize: { answeredQuestions: answerItems.length, matches: completedAnswerMatches },
      },
      accuracy: metric(percentage(correctCount, scoredItems.length), scoredItems),
      averageResponseTimeSeconds: metric(averageResponseTime, timedItems),
      consistencyVariationPercentagePoints: {
        value: consistencyVariation,
        sampleSize: {
          answeredQuestions: matchesUsedForConsistency.length,
          matches: consistencySamples.length,
        },
        requiredMatches: LEARNING_PROFILE_THRESHOLDS.consistencyMinimumMatches,
        answeredQuestionsPerMatch: LEARNING_PROFILE_THRESHOLDS.matchMinimumAnsweredQuestions,
      },
      improvementPercentagePoints: {
        value: improvement,
        sampleSize: {
          answeredQuestions: improvementAnswers.length,
          matches: improvementSampleMatches.length,
        },
        eligibleMatches: matchSamples.length,
        requiredMatches: LEARNING_PROFILE_THRESHOLDS.improvementMinimumMatches,
        matchesPerWindow: windowSize,
      },
    },
    categories: categoriesWithMetrics,
    // These flags explain to the UI why a unique strongest or weakest label may be absent.
    categoryComparison: {
      eligibleCategories: eligibleCategories.length,
      strongestTied,
      weakestTied,
    },
    strongestCategory,
    weakestCategory,
  };
}
