const express = require('express');
const { requireApiKey, requirePlan, trackUsage } = require('../middleware');
const { getApiUsage } = require('../store');
const { PLANS } = require('../plans');

const router = express.Router();

// All API routes require a valid key and track usage against the plan limit
router.use(requireApiKey, trackUsage);

// GET /api/usage — how many calls used this month
router.get('/usage', (req, res) => {
  const user = req.user;
  const plan = PLANS[user.plan];
  const used = getApiUsage(user.id);
  const limit = plan.limits.apiCallsPerMonth;

  res.json({
    used,
    limit: limit === Infinity ? 'unlimited' : limit,
    remaining: limit === Infinity ? 'unlimited' : Math.max(0, limit - used),
    plan: user.plan,
  });
});

// GET /api/data — available to all paid plans (starter+)
router.get('/data', requirePlan('starter', 'pro', 'enterprise'), (req, res) => {
  res.json({ message: 'Here is your data', plan: req.user.plan });
});

// GET /api/analytics — pro and enterprise only
router.get('/analytics', requirePlan('pro', 'enterprise'), (req, res) => {
  res.json({ message: 'Here are your analytics', plan: req.user.plan });
});

// GET /api/export — enterprise only
router.get('/export', requirePlan('enterprise'), (req, res) => {
  res.json({ message: 'Here is your export', plan: req.user.plan });
});

module.exports = router;
