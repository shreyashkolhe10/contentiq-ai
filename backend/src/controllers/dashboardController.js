import Summary from '../models/Summary.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/** Dashboard numbers for the logged-in user only. */
export const getStats = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const ready = { userId, status: 'ready' }; // placeholders still being processed don't count
  const [total, byType, recent] = await Promise.all([
    Summary.countDocuments(ready),
    Summary.aggregate([{ $match: ready }, { $group: { _id: '$sourceType', count: { $sum: 1 } } }]),
    Summary.find(ready).sort({ createdAt: -1 }).limit(5).select('title sourceType sourceUrl createdAt'),
  ]);

  const counts = Object.fromEntries(byType.map((t) => [t._id, t.count]));
  res.json({
    success: true,
    stats: { total, youtube: counts.youtube || 0, website: counts.website || 0, recent },
  });
});
