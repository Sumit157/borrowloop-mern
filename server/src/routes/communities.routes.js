import { Router } from 'express';
import validate from '../middleware/validate.js';
import requireAuth from '../middleware/requireAuth.js';
import {
  communityIdParamSchema,
  createCommunitySchema,
  listCommunitiesSchema,
  membersQuerySchema,
} from '../validators/communities.validators.js';
import {
  createCommunity,
  getCommunity,
  joinCommunity,
  leaveCommunity,
  listCommunities,
  listMembers,
} from '../controllers/communities.controller.js';

const router = Router();

router.use(requireAuth);

router.get('/', validate(listCommunitiesSchema, 'query'), listCommunities);
router.post('/', validate(createCommunitySchema), createCommunity);
router.get('/:id', validate(communityIdParamSchema, 'params'), getCommunity);
router.post('/:id/join', validate(communityIdParamSchema, 'params'), joinCommunity);
router.delete('/:id/leave', validate(communityIdParamSchema, 'params'), leaveCommunity);
router.get(
  '/:id/members',
  validate(communityIdParamSchema, 'params'),
  validate(membersQuerySchema, 'query'),
  listMembers
);

export default router;
