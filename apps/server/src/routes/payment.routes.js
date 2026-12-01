import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { createOrderSchema, verifyPaymentSchema } from '../validators/payment.validator.js';
import { createOrder, getPlans, verifyPayment } from '../controllers/payment.controller.js';

const router = Router();

router.get('/plans', getPlans);
router.post('/orders', validate(createOrderSchema), createOrder);
router.post('/verify', validate(verifyPaymentSchema), verifyPayment);

export default router;
