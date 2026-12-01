import crypto from 'node:crypto';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { success } from '../utils/apiResponse.js';
import { hmac, safeHexEqual } from '../utils/privacy.js';
import { formatIstDateTime } from '../utils/time.js';
import { logger } from '../utils/logger.js';
import { env } from '../config/env.js';
import { createRazorpayClient } from '../config/razorpay.js';
import { PLANS, publicPlans } from '../services/plan.service.js';
import { invoiceEmail, sendBrevoEmail } from '../services/email.service.js';
import Payment from '../models/Payment.js';
import User from '../models/User.js';

const PLAN_VALIDITY_DAYS = 30;

export const getPlans = asyncHandler(async (_req, res) => {
  return success(res, { plans: publicPlans, currency: 'INR' }, 'Plans loaded');
});

export const createOrder = asyncHandler(async (req, res) => {
  const { planId } = req.body;
  const plan = PLANS[planId];
  if (!plan || plan.priceINR <= 0) throw ApiError.badRequest('Invalid paid plan');

  const razorpay = createRazorpayClient();
  const amount = plan.priceINR * 100; // Razorpay expects paise.
  const receipt = `rcp_${req.user._id.toString()}_${Date.now()}`;

  const order = await razorpay.orders.create({
    amount,
    currency: 'INR',
    receipt,
    notes: { userId: req.user._id.toString(), planId, email: req.user.email },
  });

  await Payment.create({
    userId: req.user._id,
    orderId: order.id,
    plan: planId,
    amount: plan.priceINR,
    currency: 'INR',
    receipt,
    status: 'created',
    raw: order,
  });

  return success(
    res,
    {
      orderId: order.id,
      amount: order.amount / 100,
      currency: order.currency,
      keyId: env.RAZORPAY_KEY_ID,
      plan: planId,
    },
    'Razorpay order created',
    undefined,
    201,
  );
});

async function fulfillPayment({
  orderId,
  paymentId,
  signature,
  userId,
  raw,
  expectedAmountPaise,
  expectedCurrency,
}) {
  if (!orderId) throw ApiError.badRequest('Missing Razorpay order id');

  // Load and authorize before any state mutation: a validly signed foreign
  // order must never be flipped to captured by the requester.
  const payment = await Payment.findOne({ orderId });
  if (!payment) throw ApiError.notFound('No pending payment found for this order');

  if (userId && payment.userId.toString() !== userId.toString()) {
    throw ApiError.forbidden('This payment order belongs to another account', 'PAYMENT_OWNER_MISMATCH');
  }

  if (
    expectedAmountPaise != null &&
    Number.isFinite(Number(expectedAmountPaise)) &&
    Number(expectedAmountPaise) !== payment.amount * 100
  ) {
    throw ApiError.badRequest('Payment amount does not match this order');
  }
  if (
    expectedCurrency &&
    String(expectedCurrency).toUpperCase() !== String(payment.currency).toUpperCase()
  ) {
    throw ApiError.badRequest('Payment currency does not match this order');
  }

  const alreadyCaptured = payment.status === 'captured';
  const invoiceNumber = payment.invoiceNumber || `YT-${new Date().getFullYear()}-${String(orderId).slice(-12).toUpperCase()}`;
  const update = { $set: { status: 'captured', invoiceNumber } };

  if (signature && !payment.signature) update.$set.signature = signature;
  if (paymentId && !payment.paymentId) update.$set.paymentId = paymentId;
  if (raw && !payment.raw?.event) update.$set.raw = raw;

  let planExpiresAt = payment.planExpiresAt || null;
  if (!alreadyCaptured) {
    planExpiresAt = new Date(Date.now() + PLAN_VALIDITY_DAYS * 24 * 60 * 60 * 1000);
    update.$set.planExpiresAt = planExpiresAt;
    update.$set.fulfilledAt = new Date();
  }

  if (!alreadyCaptured) {
    try {
      await Payment.updateOne(
        { _id: payment._id, status: { $ne: 'captured' } },
        update,
      );
    } catch (error) {
      if (error?.code !== 11000) throw error;
    }
  }

  payment.status = 'captured';
  payment.invoiceNumber = invoiceNumber;
  if (signature && !payment.signature) payment.signature = signature;
  if (paymentId && !payment.paymentId) payment.paymentId = paymentId;
  if (raw && !payment.raw?.event) payment.raw = raw;
  if (!alreadyCaptured) {
    payment.planExpiresAt = planExpiresAt;
    payment.fulfilledAt = update.$set.fulfilledAt;
  }

  if (!alreadyCaptured) {
    await User.updateOne(
      { _id: payment.userId },
      { $set: { plan: payment.plan, planExpiresAt } },
    );
  } else if (!payment.planExpiresAt) {
    // Backfill from the user only for legacy rows; never extend an old order.
    const existing = await User.findById(payment.userId).lean();
    if (existing?.planExpiresAt) {
      payment.planExpiresAt = existing.planExpiresAt;
      await payment.save();
      planExpiresAt = existing.planExpiresAt;
    }
  }

  if (!payment.emailSent) {
    const user = await User.findById(payment.userId).lean();
    const template = invoiceEmail({
      name: user?.displayName,
      plan: PLANS[payment.plan],
      amountINR: payment.amount,
      invoiceNumber: payment.invoiceNumber,
      orderId: payment.orderId,
      paymentId: payment.paymentId || 'captured-via-webhook',
      date: formatIstDateTime(new Date()),
    });

    try {
      const delivery = await sendBrevoEmail({ to: user?.email, ...template });
      if (delivery.delivered !== false) {
        payment.emailSent = true;
        await payment.save();
      }
    } catch (error) {
      logger.error('Invoice email failed', { orderId, error: error.message });
    }
  }

  return {
    plan: payment.plan,
    invoiceNumber: payment.invoiceNumber,
    amountINR: payment.amount,
    paymentId: payment.paymentId,
    planExpiresAt,
    alreadyFulfilled: alreadyCaptured,
  };
}

export const verifyPayment = asyncHandler(async (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
  if (!env.RAZORPAY_KEY_SECRET) throw ApiError.badRequest('Razorpay secret is not configured');

  const body = `${razorpay_order_id}|${razorpay_payment_id}`;
  const expected = crypto
    .createHmac('sha256', env.RAZORPAY_KEY_SECRET)
    .update(body)
    .digest('hex');

  if (!safeHexEqual(expected, razorpay_signature)) {
    throw ApiError.badRequest('Payment signature verification failed', null);
  }

  // The HMAC already proves ownership of the checkout response; fetching the
  // payment additionally blocks replay of an order that was never captured.
  let remotePayment = null;
  try {
    remotePayment = await createRazorpayClient().payments.fetch(razorpay_payment_id);
  } catch (error) {
    logger.warn('Razorpay payment fetch failed', { orderId: razorpay_order_id, error: error.message });
  }
  if (remotePayment && remotePayment.status !== 'captured') {
    throw ApiError.badRequest('Payment has not been captured');
  }

  const result = await fulfillPayment({
    orderId: razorpay_order_id,
    paymentId: razorpay_payment_id,
    signature: razorpay_signature,
    userId: req.user._id,
    expectedAmountPaise: remotePayment?.amount,
    expectedCurrency: remotePayment?.currency,
  });

  const user = await User.findById(req.user._id);
  return success(res, { ...result, plan: user.plan }, 'Payment verified and plan activated');
});

export const razorpayWebhook = asyncHandler(async (req, res) => {
  const receivedSignature = req.headers['x-razorpay-signature'];
  if (!env.RAZORPAY_WEBHOOK_SECRET) {
    // Webhook is optional; client-side /payments/verify is the primary path.
    return success(res, { received: false, reason: 'WEBHOOK_NOT_CONFIGURED' }, 'Webhook ignored');
  }
  if (!receivedSignature) {
    throw ApiError.unauthorized('Missing webhook signature');
  }

  const expected = hmac(req.rawBody || '', env.RAZORPAY_WEBHOOK_SECRET);
  if (!safeHexEqual(expected, receivedSignature)) {
    throw ApiError.unauthorized('Invalid webhook signature');
  }

  const event = req.body;
  const paymentEntity = event?.payload?.payment?.entity || null;
  const orderEntity = event?.payload?.order?.entity || null;
  const orderId = paymentEntity?.order_id || orderEntity?.id;
  const paymentId = paymentEntity?.id || null;
  const amountPaise = paymentEntity?.amount ?? orderEntity?.amount_paid ?? orderEntity?.amount;
  const currency = paymentEntity?.currency || orderEntity?.currency;

  if (!orderId) {
    return success(res, { received: false, reason: 'NO_ORDER_ID' }, 'Webhook ignored');
  }

  if (event.event === 'payment.captured' || event.event === 'order.paid') {
    const captured = paymentEntity
      ? paymentEntity.status === 'captured'
      : orderEntity?.status === 'paid';
    if (!captured) {
      return success(res, { received: false, reason: 'NOT_CAPTURED' }, 'Webhook ignored');
    }

    await fulfillPayment({
      orderId,
      paymentId,
      raw: event,
      expectedAmountPaise: amountPaise,
      expectedCurrency: currency,
    });
  } else if (event.event === 'payment.failed') {
    if (paymentEntity && paymentEntity.status !== 'failed') {
      return success(res, { received: false, reason: 'NOT_FAILED' }, 'Webhook ignored');
    }
    // Never let a late failure event overwrite a fulfilled order.
    await Payment.updateOne(
      { orderId, status: { $ne: 'captured' } },
      { $set: { status: 'failed', raw: event } },
    );
  }

  return success(res, { received: true }, 'Webhook processed');
});
