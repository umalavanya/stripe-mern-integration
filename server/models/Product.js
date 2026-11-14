import mongoose from 'mongoose';

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    description: { type: String, required: true },
    price: { type: Number, required: true }, // in cents
    currency: { type: String, default: 'usd' },
    image: { type: String, default: '' },
    stripePriceId: { type: String, default: null },
  },
  { timestamps: true }
);

export default mongoose.model('Product', productSchema);