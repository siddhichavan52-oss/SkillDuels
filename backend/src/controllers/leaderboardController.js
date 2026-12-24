import { User } from '../models/User.js';
import { tierFor, weekKey } from '../services/xpService.js';

function xpForWeek(currentWeek) {
  return {
    $cond: [
      { $eq: ['$weekly.key', currentWeek] },
      { $ifNull: ['$weekly.xp', 0] },
      0,
    ],
  };
}

async function rankFor(user, kind, currentWeek = weekKey()) {
  const xpExpression = kind === 'weekly' ? xpForWeek(currentWeek) : '$xp';
  const xp = kind === 'weekly' && user.weekly?.key !== currentWeek ? 0 : (kind === 'weekly' ? user.weekly?.xp || 0 : user.xp || 0);
  const [result] = await User.aggregate([
    { $match: { role: { $ne: 'admin' } } },
    { $project: { _id: 1, name: 1, xp: xpExpression } },
    {
      $match: {
        $or: [
          { xp: { $gt: xp } },
          { xp, name: { $lt: user.name } },
          { xp, name: user.name, _id: { $lt: user._id } },
        ],
      },
    },
    { $count: 'count' },
  ]);
  return (result?.count || 0) + 1;
}

export async function getGlobalLeaderboard(req, res, next) {
  try {
    const page = Math.max(1, parseInt(req.query.page || '1', 10));
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || '20', 10)));
    const skip = (page - 1) * limit;
    const search = (req.query.q || '').trim();

    const matchStage = {
      role: { $ne: 'admin' },
      ...(search ? { name: { $regex: search, $options: 'i' } } : {}),
    };

    // High performance aggregation pipeline with ranking and pagination (NFR-01)
    const pipeline = [
      { $match: matchStage },
      {
        $project: {
          id: { $toString: '$_id' },
          name: 1,
          avatarColor: 1,
          xp: 1,
          matches: 1,
          wins: 1,
          losses: 1,
          draws: 1,
          winRate: {
            $cond: [
              { $gt: ['$matches', 0] },
              { $round: [{ $multiply: [{ $divide: ['$wins', '$matches'] }, 100] }, 0] },
              0,
            ],
          },
        },
      },
      { $sort: { xp: -1, name: 1, _id: 1 } },
      {
        $facet: {
          metadata: [{ $count: 'total' }],
          data: [{ $skip: skip }, { $limit: limit }],
        },
      },
    ];

    const [result] = await User.aggregate(pipeline);
    const total = result.metadata[0]?.total || 0;
    const users = (result.data || []).map((u, index) => ({
      ...u,
      rank: skip + index + 1,
      tier: tierFor(u.xp),
    }));

    // Find requesting user's global rank if authenticated
    let userRank = null;
    if (req.user && req.user.role !== 'admin') {
      userRank = await rankFor(req.user, 'global');
    }

    res.json({
      ok: true,
      kind: 'global',
      total,
      page,
      limit,
      userRank,
      leaderboard: users,
    });
  } catch (err) {
    next(err);
  }
}

export async function getWeeklyLeaderboard(req, res, next) {
  try {
    const page = Math.max(1, parseInt(req.query.page || '1', 10));
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || '20', 10)));
    const skip = (page - 1) * limit;
    const search = (req.query.q || '').trim();
    const currentWeek = weekKey();

    const matchStage = {
      role: { $ne: 'admin' },
      ...(search ? { name: { $regex: search, $options: 'i' } } : {}),
    };

    const pipeline = [
      { $match: matchStage },
      {
        $project: {
          id: { $toString: '$_id' },
          name: 1,
          avatarColor: 1,
          xp: {
            $cond: [
              { $eq: ['$weekly.key', currentWeek] },
              { $ifNull: ['$weekly.xp', 0] },
              0,
            ],
          },
          matches: {
            $cond: [
              { $eq: ['$weekly.key', currentWeek] },
              { $ifNull: ['$weekly.matches', 0] },
              0,
            ],
          },
          wins: { $ifNull: ['$wins', 0] },
          allTimeMatches: { $ifNull: ['$matches', 0] },
          winRate: {
            $cond: [
              { $gt: [{ $ifNull: ['$matches', 0] }, 0] },
              {
                $round: [{
                  $multiply: [
                    { $divide: [{ $ifNull: ['$wins', 0] }, { $ifNull: ['$matches', 0] }] },
                    100,
                  ],
                }, 0],
              },
              0,
            ],
          },
          allTimeXp: '$xp',
        },
      },
      { $sort: { xp: -1, name: 1, _id: 1 } },
      {
        $facet: {
          metadata: [{ $count: 'total' }],
          data: [{ $skip: skip }, { $limit: limit }],
        },
      },
    ];

    const [result] = await User.aggregate(pipeline);
    const total = result.metadata[0]?.total || 0;
    const users = (result.data || []).map((u, index) => ({
      ...u,
      rank: skip + index + 1,
      tier: tierFor(u.allTimeXp),
    }));

    let userWeeklyRank = null;
    if (req.user && req.user.role !== 'admin') {
      userWeeklyRank = await rankFor(req.user, 'weekly', currentWeek);
    }

    res.json({
      ok: true,
      kind: 'weekly',
      weekKey: currentWeek,
      total,
      page,
      limit,
      userRank: userWeeklyRank,
      leaderboard: users,
    });
  } catch (err) {
    next(err);
  }
}

export async function getMyRanks(req, res, next) {
  try {
    const user = req.user;
    if (user.role === 'admin') {
      return res.json({ ok: true, admin: true, message: 'Admins are excluded from rankings.' });
    }

    const currentWeek = weekKey();
    const myWeeklyXp = user.weekly?.key === currentWeek ? user.weekly.xp : 0;

    const [globalRank, weeklyRank] = await Promise.all([
      rankFor(user, 'global', currentWeek),
      rankFor(user, 'weekly', currentWeek),
    ]);

    res.json({
      ok: true,
      globalRank,
      weeklyRank,
      xp: user.xp,
      weeklyXp: myWeeklyXp,
      tier: tierFor(user.xp),
    });
  } catch (err) {
    next(err);
  }
}
