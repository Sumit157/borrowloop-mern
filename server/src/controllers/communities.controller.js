import Community from '../models/Community.js';
import Membership from '../models/Membership.js';

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// memberCount (active only) + the caller's own status, in two batched queries.
async function decorate(communityIds, userId) {
  const [counts, mine] = await Promise.all([
    Membership.aggregate([
      { $match: { community: { $in: communityIds }, status: 'active' } },
      { $group: { _id: '$community', count: { $sum: 1 } } },
    ]),
    Membership.find({ user: userId, community: { $in: communityIds } })
      .select('community status')
      .lean(),
  ]);

  const countBy = new Map(counts.map((row) => [String(row._id), row.count]));
  const statusBy = new Map(mine.map((row) => [String(row.community), row.status]));

  return (id) => ({
    memberCount: countBy.get(String(id)) || 0,
    myStatus: statusBy.get(String(id)) || 'none',
  });
}

export async function listCommunities(req, res, next) {
  try {
    const { search, type, city, page, limit } = req.query;
    const filter = { isActive: true };

    if (type) filter.type = type;
    if (city) filter.city = new RegExp(escapeRegex(city), 'i');
    if (search) {
      const pattern = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ name: pattern }, { description: pattern }];
    }

    const [total, items] = await Promise.all([
      Community.countDocuments(filter),
      Community.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    const getDecorations = await decorate(items.map((item) => item._id), req.user._id);
    const decorated = items.map((item) => ({ ...item, ...getDecorations(item._id) }));

    return res.status(200).json({
      success: true,
      data: { items: decorated, page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    return next(error);
  }
}

export async function getCommunity(req, res, next) {
  try {
    const community = await Community.findOne({ _id: req.params.id, isActive: true }).lean();
    if (!community) {
      return res.status(404).json({ success: false, message: 'Community not found' });
    }

    const getDecorations = await decorate([community._id], req.user._id);
    return res.status(200).json({ success: true, data: { community: { ...community, ...getDecorations(community._id) } } });
  } catch (error) {
    return next(error);
  }
}

export async function createCommunity(req, res, next) {
  try {
    const { name, type, description, city, area } = req.body;

    const community = await Community.create({
      name,
      type,
      description,
      city,
      area,
      createdBy: req.user._id,
    });

    try {
      await Membership.create({ user: req.user._id, community: community._id, status: 'active' });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }

    return res.status(201).json({
      success: true,
      data: { community: { ...community.toObject(), memberCount: 1, myStatus: 'active' } },
    });
  } catch (error) {
    return next(error);
  }
}

export async function joinCommunity(req, res, next) {
  try {
    const community = await Community.findOne({ _id: req.params.id, isActive: true });
    if (!community) {
      return res.status(404).json({ success: false, message: 'Community not found' });
    }

    const existing = await Membership.findOne({ user: req.user._id, community: community._id });

    if (existing) {
      if (existing.status === 'blocked') {
        return res.status(403).json({ success: false, message: 'You are blocked from this community' });
      }
      if (existing.status === 'active') {
        return res.status(409).json({ success: false, message: 'You are already a member of this community' });
      }
      existing.status = 'active';
      existing.joinedAt = new Date();
      await existing.save();
      return res.status(200).json({ success: true, message: 'Joined community successfully' });
    }

    try {
      await Membership.create({ user: req.user._id, community: community._id, status: 'active' });
    } catch (error) {
      // Concurrent join lost the unique-index race -> the other request won.
      if (error.code === 11000) {
        return res.status(409).json({ success: false, message: 'You are already a member of this community' });
      }
      throw error;
    }

    return res.status(201).json({ success: true, message: 'Joined community successfully' });
  } catch (error) {
    return next(error);
  }
}

export async function leaveCommunity(req, res, next) {
  try {
    const community = await Community.findOne({ _id: req.params.id, isActive: true });
    if (!community) {
      return res.status(404).json({ success: false, message: 'Community not found' });
    }

    const removed = await Membership.findOneAndDelete({
      user: req.user._id,
      community: community._id,
    });

    if (!removed) {
      return res.status(409).json({ success: false, message: 'You are not a member of this community' });
    }

    return res.status(200).json({ success: true, message: 'Left community' });
  } catch (error) {
    return next(error);
  }
}

export async function listMembers(req, res, next) {
  try {
    const { page, limit } = req.query;
    const communityId = req.params.id;

    const community = await Community.findOne({ _id: communityId, isActive: true });
    if (!community) {
      return res.status(404).json({ success: false, message: 'Community not found' });
    }

    // Restricted data: membership is checked server-side, not just hidden in the UI.
    const own = await Membership.findOne({ user: req.user._id, community: communityId });
    if (!own || own.status !== 'active') {
      return res.status(403).json({ success: false, message: 'Members only' });
    }

    const [total, rows] = await Promise.all([
      Membership.countDocuments({ community: communityId }),
      Membership.find({ community: communityId })
        .sort({ joinedAt: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('user', 'name avatar')
        .lean(),
    ]);

    const items = rows
      .filter((row) => row.user)
      .map((row) => ({
        status: row.status,
        joinedAt: row.joinedAt,
        user: { _id: row.user._id, name: row.user.name, avatar: row.user.avatar || null },
      }));

    return res.status(200).json({
      success: true,
      data: { items, page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    return next(error);
  }
}
