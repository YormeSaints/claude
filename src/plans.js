const PLANS = {
  free: {
    name: 'Free',
    price: 0,
    limits: { apiCallsPerMonth: 100, projects: 1 },
    features: ['100 API calls/month', '1 project', 'Community support'],
  },
  starter: {
    name: 'Starter',
    price: 29,
    stripePriceEnvKey: 'STRIPE_PRICE_STARTER',
    limits: { apiCallsPerMonth: 5000, projects: 5 },
    features: ['5,000 API calls/month', '5 projects', 'Email support'],
  },
  pro: {
    name: 'Pro',
    price: 99,
    stripePriceEnvKey: 'STRIPE_PRICE_PRO',
    limits: { apiCallsPerMonth: 50000, projects: 25 },
    features: ['50,000 API calls/month', '25 projects', 'Priority support', 'Analytics'],
  },
  enterprise: {
    name: 'Enterprise',
    price: 399,
    stripePriceEnvKey: 'STRIPE_PRICE_ENTERPRISE',
    limits: { apiCallsPerMonth: Infinity, projects: Infinity },
    features: ['Unlimited API calls', 'Unlimited projects', 'Dedicated support', 'SLA', 'Custom integrations'],
  },
};

module.exports = { PLANS };
