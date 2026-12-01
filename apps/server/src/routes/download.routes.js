import { Router } from 'express';
import { listDownloads, refreshDownloadUrl } from '../controllers/download.controller.js';
import { downloadRefreshLimiter } from '../middleware/rateLimit.js';

const router = Router();

router.get('/', listDownloads);
router.post('/:id/refresh', downloadRefreshLimiter, refreshDownloadUrl);

export default router;
