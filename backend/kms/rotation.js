'use strict';
/**
 * Re-encryption after a key rotation ("key rollover").
 *
 * kms.rotate(purpose) makes a new active key and moves the old one to
 * decrypt-only. This job then walks every document that holds data under the old
 * key, decrypts it (with the old key) and saves it again (encrypting with the new
 * key). When nothing refers to the old key any more and there were no errors, the
 * old key is destroyed: its wrapped secret is deleted from the key store.
 *
 *   pii / content : documents with a value whose kid is the retired key
 *   mac           : every document with encrypted values (new HMAC tags)
 *   bidx          : documents with blind indexes / search tokens (recomputed)
 */
const mongoose = require('mongoose');
const kms = require('./keyManager');

const ENCRYPTED_MODELS = [
  'User', 'Job', 'Gig', 'Feed', 'Proposal', 'Message', 'Conversation', 'Review',
  'Order', 'Meeting', 'Notification', 'Session', 'AuditLog'
];

const ALG_FOR_PURPOSE = { pii: 'ecg', content: 'rsa' };

const state = {
  running: false, purpose: null, retiredKid: null, processed: 0, total: 0, updated: 0,
  startedAt: null, finishedAt: null, errors: [], remaining: null, destroyed: null
};

function loadModels() {
  for (const name of ENCRYPTED_MODELS) {
    if (!mongoose.models[name]) {
      try { require(`../models/${name}`); } catch { /* model file missing: skip */ }
    }
  }
  return ENCRYPTED_MODELS.map((n) => mongoose.models[n]).filter((M) => M && M.kkSpecs && M.kkSpecs.length);
}

/** Projection that also loads select:false fields (e.g. TOTP secrets), so they get re-encrypted too. */
function fullProjection(Model) {
  const hidden = [];
  Model.schema.eachPath((path, type) => {
    if (type.options && type.options.select === false) hidden.push(`+${path}`);
  });
  return hidden.join(' ');
}

const kidOf = (stored) => String(stored).split('.')[2];
const fieldPath = (spec) => (spec.array ? `${spec.array}.${spec.sub}` : spec.path);

function relevantModels(models, purpose) {
  if (purpose === 'bidx') return models.filter((M) => M.schema.path('searchTokens') || M.schema.path('emailIndex'));
  if (ALG_FOR_PURPOSE[purpose]) return models.filter((M) => M.kkSpecs.some((s) => s.alg === ALG_FOR_PURPOSE[purpose]));
  return models;
}

function needsWork(doc, purpose, retiredKid) {
  const originals = [...(doc.$locals.kkOriginals || new Map()).values()];
  if (purpose === 'pii' || purpose === 'content') return originals.some((v) => kidOf(v) === retiredKid);
  if (purpose === 'mac') return originals.length > 0;
  return true; // bidx: recompute indexes for every document of these models
}

/** Counts stored values still under `kid` without decrypting anything. */
async function countRemaining(models, kid) {
  let remaining = 0;
  const pattern = new RegExp(`^kk1\\.(ecg|rsa)\\.${kid.replace(/[-]/g, '\\-')}\\.`);
  for (const Model of models) {
    const or = Model.kkSpecs.map((spec) => ({ [fieldPath(spec)]: pattern }));
    remaining += await Model.collection.countDocuments({ $or: or });
  }
  return remaining;
}

async function run(purpose, retiredKid) {
  const models = relevantModels(loadModels(), purpose);
  for (const Model of models) state.total += await Model.estimatedDocumentCount();

  for (const Model of models) {
    const cursor = Model.find().select(fullProjection(Model)).cursor();
    for await (const doc of cursor) {
      state.processed += 1;
      if (doc.$locals.integrityErrors) {
        // Never re-encrypt a placeholder over tampered data: leave it for investigation.
        state.errors.push({ model: Model.modelName, id: String(doc._id), error: 'integrity check failed' });
        continue;
      }
      if (!needsWork(doc, purpose, retiredKid)) continue;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          doc.$locals.kkForceReencrypt = true;
          await doc.save({ validateBeforeSave: true });
          state.updated += 1;
          break;
        } catch (err) {
          if (attempt === 1 || err.name !== 'VersionError') {
            state.errors.push({ model: Model.modelName, id: String(doc._id), error: err.message });
            break;
          }
        }
      }
    }
  }

  state.remaining = (purpose === 'pii' || purpose === 'content') ? await countRemaining(models, retiredKid) : 0;
  if (retiredKid && state.errors.length === 0 && state.remaining === 0) {
    await kms.setStatus(retiredKid, 'destroyed');
    state.destroyed = retiredKid;
  }
}

/** Starts the job in the background. Returns the initial status. */
function start(purpose, retiredKid, { onFinish } = {}) {
  if (state.running) throw new Error('A re-encryption job is already running');
  Object.assign(state, {
    running: true, purpose, retiredKid, processed: 0, total: 0, updated: 0,
    startedAt: new Date(), finishedAt: null, errors: [], remaining: null, destroyed: null
  });
  const done = run(purpose, retiredKid)
    .catch((err) => { state.errors.push({ error: err.message }); })
    .finally(() => {
      state.running = false;
      state.finishedAt = new Date();
      if (onFinish) onFinish(status());
    });
  state.promise = done;
  return status();
}

function status() {
  const { promise, ...rest } = state;
  return { ...rest, errors: rest.errors.slice(0, 20), errorCount: rest.errors.length };
}

/** For tests and scripts: wait for the current job. */
const wait = () => state.promise || Promise.resolve();

module.exports = { start, status, wait, isRunning: () => state.running };
