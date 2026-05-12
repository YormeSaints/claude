const express = require('express');
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const { getUserByStripeCustomerId, updateUser } = require('./store');

const router = express.Router();

// Stripe sends raw bodies — must parse before express.json() runs
router.post('/stripe', express.raw({ type: 'application/json' }), async (req, res) => {
  const sig = req.headers['stripe-signature'];
  let event;

  try {
    event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error('Webhook signature verification failed:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  const handlers = {
    'customer.subscription.updated': handleSubscriptionUpdated,
    'customer.subscription.deleted': handleSubscriptionDeleted,
    'invoice.payment_failed': handlePaymentFailed,
    'invoice.payment_succeeded': handlePaymentSucceeded,
  };

  const handler = handlers[event.type];
  if (handler) {
    try {
      await handler(event.data.object);
    } catch (err) {
      console.error(`Error handling ${event.type}:`, err);
      return res.status(500).json({ error: 'Handler failed' });
    }
  }

  res.json({ received: true });
});

async function handleSubscriptionUpdated(subscription) {
  const user = getUserByStripeCustomerId(subscription.customer);
  if (!user) return;

  const plan = getPlanFromPriceId(subscription.items.data[0]?.price?.id);
  updateUser(user.id, {
    plan,
    stripeSubscriptionId: subscription.id,
    subscriptionStatus: subscription.status,
  });
  console.log(`User ${user.email} plan updated to ${plan} (${subscription.status})`);
}

async function handleSubscriptionDeleted(subscription) {
  const user = getUserByStripeCustomerId(subscription.customer);
  if (!user) return;

  updateUser(user.id, { plan: 'free', stripeSubscriptionId: null, subscriptionStatus: 'active' });
  console.log(`User ${user.email} downgraded to free`);
}

async function handlePaymentFailed(invoice) {
  const user = getUserByStripeCustomerId(invoice.customer);
  if (!user) return;

  updateUser(user.id, { subscriptionStatus: 'unpaid' });
  console.log(`Payment failed for user ${user.email}`);
}

async function handlePaymentSucceeded(invoice) {
  const user = getUserByStripeCustomerId(invoice.customer);
  if (!user) return;

  if (user.subscriptionStatus === 'unpaid') {
    updateUser(user.id, { subscriptionStatus: 'active' });
    console.log(`Payment recovered for user ${user.email}`);
  }
}

function getPlanFromPriceId(priceId) {
  if (!priceId) return 'free';
  const map = {
    [process.env.STRIPE_PRICE_STARTER]: 'starter',
    [process.env.STRIPE_PRICE_PRO]: 'pro',
    [process.env.STRIPE_PRICE_ENTERPRISE]: 'enterprise',
  };
  return map[priceId] || 'free';
}

module.exports = router;
