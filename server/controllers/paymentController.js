import { stripe } from '../utils/stripe.js';
import User from '../models/User.js';
import Product from '../models/Product.js';
import Order from '../models/Order.js';

/**
 * Helper: create or reuse Stripe customer for user
 */
const getOrCreateCustomer = async (user) => {
  if (user.stripeCustomerId) return user.stripeCustomerId;

  const customer = await stripe.customers.create({
    email: user.email,
    name: user.name,
    metadata: { userId: user._id.toString() },
  });

  user.stripeCustomerId = customer.id;
  await user.save();
  return customer.id;
};

/**
 * POST /api/payment/create-checkout-session
 * One-time payment via Stripe Checkout
 */
export const createCheckoutSession = async (req, res) => {
  try {
    const { items } = req.body; // [{ productId, quantity }]
    if (!items?.length)
      return res.status(400).json({ message: 'No items provided' });

    // Load products from DB (never trust client prices)
    const productIds = items.map((i) => i.productId);
    const dbProducts = await Product.find({ _id: { $in: productIds } });

    const lineItems = items.map((item) => {
      const product = dbProducts.find(
        (p) => p._id.toString() === item.productId
      );
      if (!product) throw new Error(`Product not found: ${item.productId}`);

      return {
        price_data: {
          currency: product.currency,
          product_data: {
            name: product.name,
            description: product.description,
            images: product.image ? [product.image] : [],
          },
          unit_amount: product.price,
        },
        quantity: item.quantity || 1,
      };
    });

    const customerId = await getOrCreateCustomer(req.user);
    const totalAmount = lineItems.reduce(
      (sum, li) => sum + li.price_data.unit_amount * li.quantity,
      0
    );

    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: 'payment',
      payment_method_types: ['card'],
      line_items: lineItems,
      success_url: `${process.env.CLIENT_URL}/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${process.env.CLIENT_URL}/cancel`,
      metadata: {
        userId: req.user._id.toString(),
        type: 'one_time',
      },
    });

    // Save pending order
    await Order.create({
      user: req.user._id,
      items: dbProducts.map((p, i) => ({
        product: p._id,
        quantity: items[i]?.quantity || 1,
        price: p.price,
      })),
      totalAmount,
      stripeSessionId: session.id,
      status: 'pending',
    });

    res.json({ url: session.url, sessionId: session.id });
  } catch (err) {
    console.error('Checkout error:', err);
    res.status(500).json({ message: err.message });
  }
};

/**
 * POST /api/payment/create-subscription
 * Recurring subscription via Stripe Checkout
 */
export const createSubscriptionSession = async (req, res) => {
  try {
    const customerId = await getOrCreateCustomer(req.user);

    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: 'subscription',
      payment_method_types: ['card'],
      line_items: [
        {
          price: process.env.STRIPE_PRICE_ID_MONTHLY,
          quantity: 1,
        },
      ],
      success_url: `${process.env.CLIENT_URL}/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${process.env.CLIENT_URL}/cancel`,
      metadata: {
        userId: req.user._id.toString(),
        type: 'subscription',
      },
    });

    res.json({ url: session.url, sessionId: session.id });
  } catch (err) {
    console.error('Subscription error:', err);
    res.status(500).json({ message: err.message });
  }
};

/**
 * GET /api/payment/session/:sessionId
 * Verify session and return status (for success page)
 */
export const getSessionStatus = async (req, res) => {
  try {
    const session = await stripe.checkout.sessions.retrieve(req.params.sessionId);
    res.json({
      status: session.payment_status,
      customerEmail: session.customer_details?.email,
      amountTotal: session.amount_total,
      currency: session.currency,
      mode: session.mode,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * POST /api/payment/create-portal-session
 * Customer billing portal (manage subscription/cancel)
 */
export const createPortalSession = async (req, res) => {
  try {
    if (!req.user.stripeCustomerId)
      return res.status(400).json({ message: 'No Stripe customer found' });

    const session = await stripe.billingPortal.sessions.create({
      customer: req.user.stripeCustomerId,
      return_url: `${process.env.CLIENT_URL}/`,
    });

    res.json({ url: session.url });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};