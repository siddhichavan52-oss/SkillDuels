// A practice recommendation needs enough scored answers to make its accuracy useful.
export const MIN_ANSWERED_QUESTIONS = 10;

// Those scored answers must come from at least two separate completed duels.
export const MIN_MATCHES = 2;

// Accuracy below 60% is the rule for suggesting more practice in a category.
export const LOW_ACCURACY_THRESHOLD = 60;

// Keep the Home section focused by showing no more than four recommendations.
export const MAX_RECOMMENDATIONS = 4;

function hasEnoughData(category) {
  return category.accuracy.sampleSize.answeredQuestions >= MIN_ANSWERED_QUESTIONS
    && category.accuracy.sampleSize.matches >= MIN_MATCHES;
}

export function generateRecommendations({ profile, categories = [] }) {
  const playableCategories = categories.filter((category) => category.canPlay === true);
  const playableById = new Map(playableCategories.map((category) => [String(category.id), category]));
  const profileById = new Map(profile.categories.map((category) => [String(category.id), category]));
  const recommendations = [];
  const recommendedIds = new Set();

  const add = (recommendation) => {
    if (recommendations.length >= MAX_RECOMMENDATIONS || recommendedIds.has(recommendation.categoryId)) return;
    recommendations.push(recommendation);
    recommendedIds.add(recommendation.categoryId);
  };

  const practiceCandidates = profile.categories
    .filter((category) => playableById.has(String(category.id))
      && category.accuracy.value !== null
      && hasEnoughData(category)
      && category.accuracy.value < LOW_ACCURACY_THRESHOLD)
    .sort((a, b) => a.accuracy.value - b.accuracy.value || a.name.localeCompare(b.name));

  for (const category of practiceCandidates) {
    const sample = category.accuracy.sampleSize;
    add({
      type: 'practise_next',
      categoryId: String(category.id),
      categoryName: playableById.get(String(category.id)).name,
      reason: `${category.accuracy.value}% accuracy across ${sample.answeredQuestions} answers in ${sample.matches} duels. A little more practice in ${category.name} could help.`,
    });
  }

  const strongest = profile.strongestCategory;
  const strongestProfileCategory = strongest && profileById.get(String(strongest.id));
  if (strongest
    && playableById.has(String(strongest.id))
    && strongestProfileCategory
    && hasEnoughData(strongestProfileCategory)
    && strongest.accuracy.value !== null) {
    const sample = strongest.accuracy.sampleSize;
    add({
      type: 'keep_it_up',
      categoryId: String(strongest.id),
      categoryName: playableById.get(String(strongest.id)).name,
      reason: `${strongest.accuracy.value}% accuracy across ${sample.answeredQuestions} answers in ${sample.matches} duels makes ${strongest.name} your strongest supported category. Keep it up!`,
    });
  }

  const explorationCandidates = playableCategories
    .map((category) => ({
      category,
      answeredQuestions: profileById.get(String(category.id))?.sampleSize.answeredQuestions || 0,
    }))
    .filter(({ category }) => !recommendedIds.has(String(category.id)))
    .sort((a, b) => a.answeredQuestions - b.answeredQuestions
      || a.category.name.localeCompare(b.category.name));

  for (const { category, answeredQuestions } of explorationCandidates) {
    const reason = answeredQuestions === 0
      ? `No saved duels in ${category.name} yet. Try it to see how you do.`
      : `You've answered ${answeredQuestions} questions in ${category.name}, so there isn't enough data to judge it yet. This is an exploration suggestion, not a weakness.`;
    add({
      type: 'exploration',
      categoryId: String(category.id),
      categoryName: category.name,
      reason,
    });
  }

  return recommendations;
}
