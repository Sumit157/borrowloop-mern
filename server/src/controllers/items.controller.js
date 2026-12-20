import Item from '../models/Item.js';
import Community from '../models/Community.js';
import Membership from '../models/Membership.js';
import * as imageStore from '../utils/imageStore.js';
import { canViewItem, viewerMembershipIds, visibilityConditions } from '../utils/itemVisibility.js';

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const OWNER_FIELDS = { path: 'owner', select: 'name' };
const DETAIL_POPULATE = [OWNER_FIELDS, { path: 'community', select: 'name type city area' }];

const SORTS = {
  newest: { createdAt: -1 },
  oldest: { createdAt: 1 },
  price_asc: { 'pricing.amount': 1, createdAt: -1 },
  price_desc: { 'pricing.amount': -1, createdAt: -1 },
};

function isOwner(item, userId) {
  return String(item.owner?._id ?? item.owner) === String(userId);
}

function notFound(res) {
  // 404 for both "does not exist" and "not visible": existence is never leaked.
  return res.status(404).json({ success: false, message: 'Item not found' });
}

// Shared by detail and image delivery so visibility can never diverge between them.
// Sends the 404 itself when not visible; returns false in that case.
async function assertVisible(item, userId, res) {
  if (isOwner(item, userId)) return true;
  if (item.status === 'archived') {
    notFound(res);
    return false;
  }
  const myIds = await viewerMembershipIds(userId);
  if (!canViewItem(item, myIds)) {
    notFound(res);
    return false;
  }
  return true;
}

function priceBlock(pricing, amount, unit) {
  return {
    type: pricing,
    amount: pricing === 'paid' ? amount : 0,
    unit: pricing === 'paid' ? unit : null,
  };
}

export async function listItems(req, res, next) {
  try {
    const { search, category, community, city, area, pricing, availableNow, sort, page, limit } = req.query;
    const myIds = await viewerMembershipIds(req.user._id);

    // $and keeps the visibility $or separate from the search $or.
    const and = [{ $or: visibilityConditions(myIds) }];
    if (search) {
      const pattern = new RegExp(escapeRegex(search), 'i');
      and.push({ $or: [{ title: pattern }, { description: pattern }] });
    }

    const filter = { status: 'available', $and: and };
    if (community) filter.community = community;
    if (category) filter.category = category;
    if (city) filter.city = new RegExp(escapeRegex(city), 'i');
    if (area) filter.area = new RegExp(escapeRegex(area), 'i');
    if (pricing) filter['pricing.type'] = pricing;
    if (availableNow) {
      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);
      filter['availability.startDate'] = { $lte: new Date() };
      filter['availability.endDate'] = { $gte: startOfToday };
    }

    const [total, items] = await Promise.all([
      Item.countDocuments(filter),
      Item.find(filter)
        .sort(SORTS[sort])
        .skip((page - 1) * limit)
        .limit(limit)
        .populate(OWNER_FIELDS)
        .lean(),
    ]);

    return res.status(200).json({
      success: true,
      data: { items, page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    return next(error);
  }
}

export async function listMyListings(req, res, next) {
  try {
    const { status, sort, page, limit } = req.query;
    const filter = { owner: req.user._id };
    if (status) filter.status = status;

    const [total, items] = await Promise.all([
      Item.countDocuments(filter),
      Item.find(filter)
        .sort(SORTS[sort])
        .skip((page - 1) * limit)
        .limit(limit)
        .populate(OWNER_FIELDS)
        .lean(),
    ]);

    return res.status(200).json({
      success: true,
      data: { items, page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    return next(error);
  }
}

export async function getItem(req, res, next) {
  try {
    const item = await Item.findById(req.params.id).populate(DETAIL_POPULATE).lean();
    if (!item) return notFound(res);
    if (!(await assertVisible(item, req.user._id, res))) return res;

    return res.status(200).json({ success: true, data: { item } });
  } catch (error) {
    return next(error);
  }
}

export async function createItem(req, res, next) {
  try {
    const { title, description, category, community, condition, city, area, pricing, amount, unit, visibility, startDate, endDate, borrowingRules, status } =
      req.body;

    const communityDoc = await Community.findOne({ _id: community, isActive: true }).lean();
    if (!communityDoc) {
      return res.status(404).json({ success: false, message: 'Community not found' });
    }
    const membership = await Membership.findOne({ user: req.user._id, community, status: 'active' }).lean();
    if (!membership) {
      return res.status(403).json({ success: false, message: 'You are not a member of this community' });
    }

    const files = req.files || [];
    const images = files.map((file) => ({ id: file.imageId, ext: file.imageExt }));

    const item = await Item.create({
      title,
      description,
      category,
      community,
      condition,
      city,
      area,
      pricing: priceBlock(pricing, amount, unit),
      visibility,
      availability: { startDate, endDate },
      borrowingRules,
      status,
      owner: req.user._id,
      images,
    });

    // Files are written after the document exists so paths have a real item id;
    // a failed write rolls the listing back instead of leaving a broken record.
    const written = [];
    try {
      for (const [index, file] of files.entries()) {
        await imageStore.saveImage(item._id, images[index], file.buffer);
        written.push(images[index]);
      }
    } catch (writeError) {
      await Promise.allSettled(written.map((image) => imageStore.removeImage(item._id, image)));
      await Item.deleteOne({ _id: item._id });
      throw writeError;
    }

    await item.populate(DETAIL_POPULATE);
    return res.status(201).json({ success: true, data: { item } });
  } catch (error) {
    return next(error);
  }
}

export async function updateItem(req, res, next) {
  try {
    const item = await Item.findById(req.params.id);
    if (!item) return notFound(res);
    if (!isOwner(item, req.user._id)) {
      return res.status(403).json({ success: false, message: 'Only the owner can update this listing' });
    }
    if (item.status === 'archived') {
      return res.status(409).json({ success: false, message: 'Archived listings cannot be updated' });
    }

    // req.body was replaced by validate() with schema keys only: owner and
    // community are absent here by construction, status excludes `archived`.
    const { startDate, endDate, pricing, amount, unit, removeImages, ...fields } = req.body;
    Object.assign(item, fields);
    if (pricing !== undefined) item.pricing = priceBlock(pricing, amount, unit);
    if (startDate !== undefined) item.availability = { startDate, endDate };

    const removed = item.images.filter((image) => removeImages?.includes(image.id));
    if (removed.length > 0) {
      item.images = item.images.filter((image) => !removeImages.includes(image.id));
      await Promise.allSettled(removed.map((image) => imageStore.removeImage(item._id, image)));
    }

    const files = req.files || [];
    if (item.images.length + files.length > 5) {
      return res.status(400).json({ success: false, message: 'A listing can have at most 5 images' });
    }
    const added = files.map((file) => ({ id: file.imageId, ext: file.imageExt }));
    item.images.push(...added);

    // Save first so a validation failure never leaves orphan files on disk.
    try {
      await item.save();
      for (const [index, file] of files.entries()) {
        await imageStore.saveImage(item._id, added[index], file.buffer);
      }
    } catch (saveError) {
      await Promise.allSettled(added.map((image) => imageStore.removeImage(item._id, image)));
      throw saveError;
    }

    await item.populate(DETAIL_POPULATE);
    return res.status(200).json({ success: true, data: { item } });
  } catch (error) {
    return next(error);
  }
}

export async function archiveItem(req, res, next) {
  try {
    const item = await Item.findById(req.params.id);
    if (!item) return notFound(res);
    if (!isOwner(item, req.user._id)) {
      return res.status(403).json({ success: false, message: 'Only the owner can archive this listing' });
    }
    if (item.status === 'archived') {
      return res.status(409).json({ success: false, message: 'Listing is already archived' });
    }

    // Archive, never hard delete; image files stay on disk (no restore in MVP).
    item.status = 'archived';
    await item.save();
    return res.status(200).json({ success: true, message: 'Listing archived' });
  } catch (error) {
    return next(error);
  }
}

export async function getItemImage(req, res, next) {
  try {
    const item = await Item.findById(req.params.id).lean();
    if (!item) return notFound(res);

    const image = item.images.find((entry) => entry.id === req.params.imageId);
    if (!image) return notFound(res);
    if (!(await assertVisible(item, req.user._id, res))) return res;

    if (!(await imageStore.imageExists(item._id, image))) return notFound(res);

    return res.type(imageStore.imageMime(image.ext)).sendFile(imageStore.imagePath(item._id, image));
  } catch (error) {
    return next(error);
  }
}
