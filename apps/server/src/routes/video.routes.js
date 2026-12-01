import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { downloadLimiter } from '../middleware/rateLimit.js';
import { listVideosSchema, saveVideoSchema, uploadSignatureSchema } from '../validators/video.validator.js';
import {
  createUploadSignature,
  getVideo,
  listVideos,
  recordView,
  saveVideo,
} from '../controllers/video.controller.js';
import { downloadVideo } from '../controllers/download.controller.js';

const router = Router();

router.post('/upload-signature', validate(uploadSignatureSchema), createUploadSignature);
router.get('/', validate(listVideosSchema, 'query'), listVideos);
router.get('/:id', getVideo);
router.post('/:id/view', recordView);
router.post('/:id/download', downloadLimiter, downloadVideo);
router.post('/', validate(saveVideoSchema), saveVideo);

export default router;
