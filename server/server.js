import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { connectDB } from './config/db.js';
import authRoutes from './routes/authRoutes.js';
import paymentRoutes from './routes/paymentRoutes.js';
import webhookRoutes from './routes/webhookRoutes.js';
import Product from './models/Product.js';

dotenv.config();
await connectDB();

const app = express();

app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));

// ⚠️ Webhook route MUST be registered BEFORE express.json()
// because Stripe requires the raw request body for signature verification.
app.use('/api/webhook', express.raw({ type: 'application/json' }), webhookRoutes);

// JSON parser for all other routes
app.use(express.json());

app.use('/api/auth', authRoutes);
app.use('/api/payment', paymentRoutes);

// Seed demo products for quick testing
app.get('/api/products', async (_req, res) => {
  let products = await Product.find();
  if (products.length === 0) {
    products = await Product.insertMany([
      {
        name: 'Pro Plan',
        description: 'Everything you need to scale',
        price: 2999,
        image: 'https://via.placeholder.com/300',
      },
      {
        name: 'Basic Plan',
        description: 'Perfect for getting started',
        price: 999,
        image: 'https://via.placeholder.com/300',
      },
    ]);
  }
  res.json(products);
});

// Health check
app.get('/health', (_req, res) => res.json({ status: 'ok' }));

// Global error handler
app.use((err, _req, res, _next) => {
  console.error(err.stack);
  res.status(500).json({ message: 'Server error' });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));