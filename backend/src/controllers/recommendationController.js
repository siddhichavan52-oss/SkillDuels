import { Category } from '../models/Category.js';
import { Match } from '../models/Match.js';
import { Question } from '../models/Question.js';
import { calculateLearningProfile } from '../services/learningProfileService.js';
import { generateRecommendations } from '../services/recommendationService.js';

export async function getRecommendations(req, res, next) {
  try {
    const userId = req.user._id.toString();
    const matches = await Match.find({
      status: 'completed',
      players: { $elemMatch: { userId } },
    })
      .select('matchId categoryId status players.userId players.forfeited players.answers completedAt createdAt')
      .lean();

    const [categories, questionCounts] = await Promise.all([
      Category.find().select('id name').lean(),
      Question.aggregate([
        { $match: { status: 'published' } },
        { $group: { _id: '$categoryId', count: { $sum: 1 } } },
      ]),
    ]);
    const countByCategory = new Map(questionCounts.map((item) => [item._id, item.count]));
    const categoryOptions = categories.map((category) => ({
      id: category.id,
      name: category.name,
      canPlay: (countByCategory.get(category.id) || 0) >= 3,
    }));

    const profile = calculateLearningProfile({ matches, categories, userId });
    const recommendations = generateRecommendations({ profile, categories: categoryOptions });
    res.json({ ok: true, recommendations });
  } catch (err) {
    next(err);
  }
}
