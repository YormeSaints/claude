const { getUserByApiKey, getApiUsage, incrementApiUsage } = require('./store');
const { PLANS } = require('./plans');

function requireApiKey(req, res, next) {
  const key = req.headers['x-api-key'];
  if (!key) return res.status(401).json({ error: 'Missing X-Api-Key header' });

  const user = getUserByApiKey(key);
  if (!user) return res.status(401).json({ error: 'Invalid API key' });

  if (user.subscriptionStatus === 'canceled' || user.subscriptionStatus === 'unpaid') {
    return res.status(402).json({ error: 'Subscription inactive. Please update your billing.' });
  }

  req.user = user;
  next();
}

function requirePlan(...allowedPlans) {
  return (req, res, next) => {
    if (!allowedPlans.includes(req.user.plan)) {
      return res.status(403).json({
        error: `This feature requires one of: ${allowedPlans.join(', ')}`,
        currentPlan: req.user.plan,
        upgradeUrl: '/billing/portal',
      });
    }
    next();
  };
}

function trackUsage(req, res, next) {
  const user = req.user;
  const plan = PLANS[user.plan];
  const current = getApiUsage(user.id);

  if (current >= plan.limits.apiCallsPerMonth) {
    return res.status(429).json({
      error: 'Monthly API call limit reached',
      limit: plan.limits.apiCallsPerMonth,
      used: current,
      upgradeUrl: '/billing/portal',
    });
  }

  const used = incrementApiUsage(user.id);
  res.setHeader('X-RateLimit-Limit', plan.limits.apiCallsPerMonth);
  res.setHeader('X-RateLimit-Remaining', Math.max(0, plan.limits.apiCallsPerMonth - used));
  next();
}

module.exports = { requireApiKey, requirePlan, trackUsage };
