import Membership from '../models/Membership.js';

// Active community ids of the caller — one query, reused for every visibility check.
export async function viewerMembershipIds(userId) {
  const rows = await Membership.find({ user: userId, status: 'active' }).select('community -_id').lean();
  return rows.map((row) => String(row.community));
}

// Approved D1 rule, used identically by list, detail and image access:
// - community-only listings: only members of the listing's community;
// - wider listings: any authenticated user with at least one active membership;
// - users with zero active memberships see neither.
// Returns the $or conditions for discovery; an empty myIds yields a condition
// that matches nothing, which is exactly the zero-membership behaviour.
export function visibilityConditions(myIds) {
  const conditions = [{ visibility: 'community', community: { $in: myIds } }];
  if (myIds.length > 0) conditions.push({ visibility: 'wider' });
  return conditions;
}

export function canViewItem(item, myIds) {
  const communityId = String(item.community?._id ?? item.community);
  if (item.visibility === 'community') return myIds.includes(communityId);
  return myIds.length > 0;
}
