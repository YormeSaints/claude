const { v4: uuidv4 } = require('uuid');

// In-memory store — swap for a real database (Postgres, MongoDB, etc.) in production
const users = new Map();
const usageCounters = new Map();

function createUser({ email }) {
  const id = uuidv4();
  const user = {
    id,
    email,
    plan: 'free',
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    subscriptionStatus: 'active',
    apiKey: `sk_${uuidv4().replace(/-/g, '')}`,
    createdAt: new Date().toISOString(),
  };
  users.set(id, user);
  usageCounters.set(id, { apiCalls: 0, month: currentMonth() });
  return user;
}

function getUserById(id) {
  return users.get(id) || null;
}

function getUserByApiKey(apiKey) {
  for (const user of users.values()) {
    if (user.apiKey === apiKey) return user;
  }
  return null;
}

function getUserByStripeCustomerId(customerId) {
  for (const user of users.values()) {
    if (user.stripeCustomerId === customerId) return user;
  }
  return null;
}

function updateUser(id, fields) {
  const user = users.get(id);
  if (!user) return null;
  Object.assign(user, fields);
  return user;
}

function incrementApiUsage(userId) {
  const counter = usageCounters.get(userId);
  if (!counter) return 0;
  const month = currentMonth();
  if (counter.month !== month) {
    counter.apiCalls = 0;
    counter.month = month;
  }
  counter.apiCalls += 1;
  return counter.apiCalls;
}

function getApiUsage(userId) {
  const counter = usageCounters.get(userId);
  if (!counter) return 0;
  if (counter.month !== currentMonth()) return 0;
  return counter.apiCalls;
}

function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth()}`;
}

module.exports = { createUser, getUserById, getUserByApiKey, getUserByStripeCustomerId, updateUser, incrementApiUsage, getApiUsage };
