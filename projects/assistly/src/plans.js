// Single source of truth for plans and pricing.
// Prices are monthly, in EGP, and INCLUDE Egyptian VAT (14%).
const VAT_RATE = 0.14;

const PLANS = {
  starter: {
    id: 'starter',
    name: 'Starter',
    price: 999,
    listPrice: 1500,
    callLimit: 300,
    languages: ['arabic'],
    features: ['booking', 'messages'],
  },
  business: {
    id: 'business',
    name: 'Business',
    price: 2499,
    callLimit: 1000,
    languages: ['arabic', 'english'],
    features: ['booking', 'messages', 'reminders', 'transfer', 'whatsapp'],
  },
  enterprise: {
    id: 'enterprise',
    name: 'Enterprise',
    price: 5999,
    callLimit: null, // unlimited (fair use)
    languages: ['arabic', 'english', 'french'],
    features: ['booking', 'messages', 'reminders', 'transfer', 'whatsapp', 'account_manager'],
  },
};

// Split a VAT-inclusive amount into net + VAT (rounded to piastres).
function splitVat(gross) {
  const net = Math.round((gross / (1 + VAT_RATE)) * 100) / 100;
  return { gross, net, vat: Math.round((gross - net) * 100) / 100 };
}

module.exports = { PLANS, VAT_RATE, splitVat };
