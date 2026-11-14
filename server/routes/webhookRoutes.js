import express from 'express';
import { stripe } from '../utils/stripe.js';
import Order from '../models/Order.js';
import User from '../models/User.js';

const router = express.Router();

/**
 * Stripe webhook endpoint.
 * IMPORTANT: Must receive raw body -> mounted with express.raw() in server.js
 */
router.post(
  '/',
  async (req, res) => {
    const sig = req.headers['stripe-signature'];
    let event;

    try {
      event = stripe.webhooks.constructEvent(
        req.body,
        sig,
        process.env.STRIPE_WEBHOOK_SECRET
      );
    } catch (err) {
      console.error('⚠️  Webhook signature verification failed:', err.message);
      return res.status(400).send(`Webhook Error: ${err.message}`);
    }

    try {
      switch (event.type) {
        // ---------- One-time payment ----------
        case 'checkout.session.completed': {
          const session = event.data.object;

          if (session.mode === 'payment') {
            await Order.findOneAndUpdate(
              { stripeSessionId: session.id },
              {
                status: 'paid',
                stripePaymentIntentId: session.payment_intent,
              }
            );
            console.log(`✅ Payment completed: ${session.id}`);
          }

          if (session.mode === 'subscription') {
            const userId = session.metadata?.userId;
            if (userId) {
              await User.findByIdAndUpdate(userId, {
                subscriptionStatus: 'active',
                subscriptionId: session.subscription,
              });
            }
            console.log(`✅ Subscription started: ${session.subscription}`);
          }
          break;
        }

        // ---------- Subscriptions lifecycle ----------
        case 'invoice.payment_succeeded': {
          const invoice = event.data.object;
          const customerId = invoice.customer;
          await User.findOneAndUpdate(
            { stripeCustomerId: customerId },
            { subscriptionStatus: 'active' }
          );
          break;
        }

        case 'invoice.payment_failed': {
          const invoice = event.data.object;
          await User.findOneAndUpdate(
            { stripeCustomerId: invoice.customer },
            { subscriptionStatus: 'past_due' }
          );
          break;
        }

        case 'customer.subscription.deleted': {
          const sub = event.data.object;
          await User.findOneAndUpdate(
            { stripeCustomerId: sub.customer },
            { subscriptionStatus: 'canceled', subscriptionId: null }
          );
          break;
        }

        // ---------- Payment failures ----------
        case 'payment_intent.payment_failed': {
          const pi = event.data.object;
          await Order.findOneAndUpdate(
            { stripePaymentIntentId: pi.id },
            { status: 'failed' }
          );
          break;
        }

        default:
          console.log(`Unhandled event type: ${event.type}`);
      }

      res.json({ received: true });
    } catch (err) {
      console.error('Webhook handler error:', err);
      res.status(500).json({ error: 'Webhook handler failed' });
    }
  }
);

export default router;