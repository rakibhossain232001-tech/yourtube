import { Router } from 'express';
import { listDownloads, refreshDownloadUrl } from '../controllers/download.controller.js';

const router = Router();

router.get('/', listDownloads);
router.post('/:id/refresh', refreshDownloadUrl);

export default router;
