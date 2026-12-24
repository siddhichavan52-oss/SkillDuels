import { Category } from '../models/Category.js';
import { Match } from '../models/Match.js';
import { calculateLearningProfile } from '../services/learningProfileService.js';

export async function getLearningProfile(req, res, next) {
  try {
    const userId = req.user._id.toString();
    const matches = await Match.find({
      status: 'completed',
      players: { $elemMatch: { userId } },
    })
      .select('matchId categoryId status players.userId players.forfeited players.answers completedAt createdAt')
      .lean();

    const categoryIds = [...new Set(matches.map((match) => match.categoryId).filter(Boolean))];
    const categories = await Category.find({ id: { $in: categoryIds } }).select('id name').lean();
    const profile = calculateLearningProfile({ matches, categories, userId });

    res.json({ ok: true, profile });
  } catch (err) {
    next(err);
  }
}
