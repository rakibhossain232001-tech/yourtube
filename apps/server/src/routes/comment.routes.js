import { Router } from 'express';
import { authenticate, optionalAuthenticate, requireRole } from '../middleware/auth.js';
import { requireTrustedContext } from '../middleware/trustedContext.js';
import { validate } from '../middleware/validate.js';
import { translationLimiterIfRequested } from '../middleware/rateLimit.js';
import {
  createCommentSchema,
  listCommentsSchema,
  moderateCommentSchema,
  reportCommentSchema,
} from '../validators/comment.validator.js';
import {
  createComment,
  dislikeComment,
  getReportedComments,
  likeComment,
  listComments,
  moderateComment,
  reportComment,
} from '../controllers/comment.controller.js';

const router = Router();

router.post('/videos/:videoId/comments', authenticate, requireTrustedContext, validate(createCommentSchema), createComment);
router.get(
  '/videos/:videoId/comments',
  optionalAuthenticate,
  validate(listCommentsSchema, 'query'),
  translationLimiterIfRequested,
  listComments,
);
router.post('/comments/:id/like', authenticate, requireTrustedContext, likeComment);
router.post('/comments/:id/dislike', authenticate, requireTrustedContext, dislikeComment);
router.post('/comments/:id/report', authenticate, requireTrustedContext, validate(reportCommentSchema), reportComment);
router.get('/comments/reported', authenticate, requireTrustedContext, requireRole('moderator', 'admin'), getReportedComments);
router.patch('/comments/:id/moderate', authenticate, requireTrustedContext, requireRole('moderator', 'admin'), validate(moderateCommentSchema), moderateComment);

export default router;
