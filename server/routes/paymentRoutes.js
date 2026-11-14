import express from 'express';
import {
  createCheckoutSession,
  createSubscriptionSession,
  getSessionStatus,
  createPortalSession,
} from '../controllers/paymentController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.post('/create-checkout-session', protect, createCheckoutSession);
router.post('/create-subscription', protect, createSubscriptionSession);
router.get('/session/:sessionId', getSessionStatus);
router.post('/create-portal-session', protect, createPortalSession);

export default router;