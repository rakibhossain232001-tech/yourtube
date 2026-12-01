import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { createPartySchema } from '../validators/party.validator.js';
import { createParty, getParty, getRtcConfig } from '../controllers/party.controller.js';

const router = Router();

router.get('/rtc-config', getRtcConfig);
router.post('/', validate(createPartySchema), createParty);
router.get('/:id', getParty);

export default router;
