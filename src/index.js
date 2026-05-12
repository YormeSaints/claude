require('dotenv').config();
const express = require('express');
const webhookRouter = require('./webhooks');
const billingRouter = require('./routes/billing');
const apiRouter = require('./routes/api');

const app = express();
const PORT = process.env.PORT || 3000;

// Webhooks must come before express.json() — Stripe needs the raw body
app.use('/webhooks', webhookRouter);

app.use(express.json());

app.get('/health', (req, res) => res.json({ status: 'ok' }));

app.use('/billing', billingRouter);
app.use('/api', apiRouter);

app.use((req, res) => res.status(404).json({ error: 'Not found' }));

app.use((err, req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log('Endpoints:');
  console.log('  POST /billing/register     — create account + API key');
  console.log('  GET  /billing/plans        — list pricing plans');
  console.log('  POST /billing/checkout     — start Stripe Checkout (upgrade)');
  console.log('  POST /billing/portal       — open Stripe billing portal');
  console.log('  GET  /billing/subscription — current subscription details');
  console.log('  GET  /api/usage            — API usage this month');
  console.log('  GET  /api/data             — starter+ feature');
  console.log('  GET  /api/analytics        — pro+ feature');
  console.log('  GET  /api/export           — enterprise feature');
  console.log('  POST /webhooks/stripe      — Stripe webhook receiver');
});
