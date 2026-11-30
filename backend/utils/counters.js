const Counter = require('../models/Counter');

/**
 * Atomically returns the next sequence for a given counter name.
 * Handles the upsert race condition (two concurrent first-use calls).
 */
async function nextSeq(name, retries = 3) {
  for (let i = 0; i < retries; i++) {
    try {
      const c = await Counter.findOneAndUpdate(
        { _id: name },
        { $inc: { seq: 1 } },
        { new: true, upsert: true }
      );
      return c.seq;
    } catch (err) {
      // E11000 duplicate key — another caller just created the counter.
      if (err.code === 11000 && i < retries - 1) continue;
      throw err;
    }
  }
}

async function nextId(name) {
  return nextSeq(name);
}

async function nextCode(name, prefix, pad = 4) {
  const seq = await nextSeq(name);
  return `${prefix}-${String(seq).padStart(pad, '0')}`;
}

module.exports = { nextSeq, nextId, nextCode };
