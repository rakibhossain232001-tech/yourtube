import { Router } from 'express';
import { requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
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

router.post('/videos/:videoId/comments', validate(createCommentSchema), createComment);
router.get('/videos/:videoId/comments', validate(listCommentsSchema, 'query'), listComments);
router.post('/comments/:id/like', likeComment);
router.post('/comments/:id/dislike', dislikeComment);
router.post('/comments/:id/report', validate(reportCommentSchema), reportComment);
router.get('/comments/reported', requireRole('moderator', 'admin'), getReportedComments);
router.patch('/comments/:id/moderate', requireRole('moderator', 'admin'), validate(moderateCommentSchema), moderateComment);

export default router;
