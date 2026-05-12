const express = require('express');
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const { createUser, getUserByApiKey, updateUser } = require('../store');
const { PLANS } = require('../plans');
const { requireApiKey } = require('../middleware');

const router = express.Router();

// POST /billing/register — create a new user and return their API key
router.post('/register', async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ error: 'email is required' });

  try {
    const customer = await stripe.customers.create({ email });
    const user = createUser({ email });
    updateUser(user.id, { stripeCustomerId: customer.id });
    res.status(201).json({ userId: user.id, apiKey: user.apiKey, plan: 'free' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Registration failed' });
  }
});

// GET /billing/plans — list all available plans
router.get('/plans', (req, res) => {
  const plans = Object.entries(PLANS).map(([id, plan]) => ({
    id,
    name: plan.name,
    price: plan.price,
    features: plan.features,
    limits: {
      apiCallsPerMonth: plan.limits.apiCallsPerMonth === Infinity ? 'unlimited' : plan.limits.apiCallsPerMonth,
      projects: plan.limits.projects === Infinity ? 'unlimited' : plan.limits.projects,
    },
  }));
  res.json({ plans });
});

// POST /billing/checkout — create a Stripe Checkout session to subscribe
router.post('/checkout', requireApiKey, async (req, res) => {
  const { planId } = req.body;
  const user = req.user;

  const plan = PLANS[planId];
  if (!plan || planId === 'free') {
    return res.status(400).json({ error: 'Invalid plan. Choose: starter, pro, or enterprise' });
  }

  const priceId = process.env[plan.stripePriceEnvKey];
  if (!priceId) {
    return res.status(500).json({ error: `Price not configured for plan: ${planId}` });
  }

  try {
    const session = await stripe.checkout.sessions.create({
      customer: user.stripeCustomerId,
      mode: 'subscription',
      payment_method_types: ['card'],
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${process.env.APP_URL}/billing/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${process.env.APP_URL}/billing/plans`,
      metadata: { userId: user.id },
    });

    res.json({ checkoutUrl: session.url, sessionId: session.id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not create checkout session' });
  }
});

// POST /billing/portal — create a Stripe Customer Portal session (manage/cancel subscription)
router.post('/portal', requireApiKey, async (req, res) => {
  const user = req.user;

  if (!user.stripeCustomerId) {
    return res.status(400).json({ error: 'No billing account found' });
  }

  try {
    const session = await stripe.billingPortal.sessions.create({
      customer: user.stripeCustomerId,
      return_url: `${process.env.APP_URL}/dashboard`,
    });

    res.json({ portalUrl: session.url });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not create billing portal session' });
  }
});

// GET /billing/subscription — current user's subscription info
router.get('/subscription', requireApiKey, (req, res) => {
  const user = req.user;
  const plan = PLANS[user.plan];
  res.json({
    plan: user.plan,
    planName: plan.name,
    status: user.subscriptionStatus,
    limits: {
      apiCallsPerMonth: plan.limits.apiCallsPerMonth === Infinity ? 'unlimited' : plan.limits.apiCallsPerMonth,
      projects: plan.limits.projects === Infinity ? 'unlimited' : plan.limits.projects,
    },
    features: plan.features,
  });
});

module.exports = router;
