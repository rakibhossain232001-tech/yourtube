import { Router } from 'express';
import { authenticate, optionalAuthenticate } from '../middleware/auth.js';
import { requireTrustedContext } from '../middleware/trustedContext.js';
import { validate } from '../middleware/validate.js';
import { downloadLimiter } from '../middleware/rateLimit.js';
import {
  listVideosSchema,
  saveVideoSchema,
  updateVideoSchema,
  uploadSignatureSchema,
} from '../validators/video.validator.js';
import {
  createUploadSignature,
  deleteVideo,
  getLikedVideos,
  getVideo,
  getWatchHistory,
  listVideos,
  recordView,
  saveVideo,
  toggleLikeVideo,
  updateVideo,
} from '../controllers/video.controller.js';
import { downloadVideo } from '../controllers/download.controller.js';

const router = Router();

router.get('/', optionalAuthenticate, validate(listVideosSchema, 'query'), listVideos);
router.get('/liked', authenticate, requireTrustedContext, getLikedVideos);
router.get('/history', authenticate, requireTrustedContext, getWatchHistory);
router.post('/upload-signature', authenticate, requireTrustedContext, validate(uploadSignatureSchema), createUploadSignature);
router.post('/', authenticate, requireTrustedContext, validate(saveVideoSchema), saveVideo);
router.get('/:id', optionalAuthenticate, getVideo);
router.post('/:id/view', optionalAuthenticate, recordView);
router.post('/:id/like', authenticate, requireTrustedContext, toggleLikeVideo);
router.post('/:id/download', authenticate, requireTrustedContext, downloadLimiter, downloadVideo);
router.patch('/:id', authenticate, requireTrustedContext, validate(updateVideoSchema), updateVideo);
router.delete('/:id', authenticate, requireTrustedContext, deleteVideo);

export default router;
