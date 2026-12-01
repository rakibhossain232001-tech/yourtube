import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { privacySchema, themeSchema } from '../validators/user.validator.js';
import { getProfile, updatePrivacy, updateTheme } from '../controllers/user.controller.js';

const router = Router();

router.get('/me', getProfile);
router.patch('/theme', validate(themeSchema), updateTheme);
router.patch('/privacy', validate(privacySchema), updatePrivacy);

export default router;
