// backend/controllers/adminController.js
//
// Admin console API. Every route is behind protect + authorize(<permission>)
// (see routes/admin.js); key rotation and the encryption inspector additionally
// need a fresh second factor (step-up), and rotation needs an authenticator app.
const mongoose = require('mongoose');
const User = require('../models/User');
const Job = require('../models/Job');
const Gig = require('../models/Gig');
const Feed = require('../models/Feed');
const Order = require('../models/Order');
const Review = require('../models/Review');
const Session = require('../models/Session');
const AuditLog = require('../models/AuditLog');
const kms = require('../kms/keyManager');
const rotation = require('../kms/rotation');
const sessions = require('../security/sessions');
const { audit, verifyChain } = require('../security/audit');
const { inspectValue } = require('../security/fieldCrypto');
const { searchFilter, emailIndexCandidates } = require('../security/blindIndex');

const PAGE_SIZE = 20;
const str = (v) => (typeof v === 'string' ? v : '');
const page = (v) => Math.max(1, Math.min(10000, parseInt(v, 10) || 1));
const validId = (id) => mongoose.isValidObjectId(id) && /^[a-f0-9]{24}$/i.test(String(id));

function serverError(res, label, err) {
  console.error(`${label}:`, err);
  return res.status(500).json({ message: 'Server error' });
}

/* ── Overview ──────────────────────────────────────────────────── */

const stats = async (req, res) => {
  try {
    const now = new Date();
    const [total, buyers, sellers, admins, suspended, jobs, gigs, posts, orders, activeSessions, alerts24h] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ role: 'buyer' }),
      User.countDocuments({ role: 'seller' }),
      User.countDocuments({ role: 'admin' }),
      User.countDocuments({ isSuspended: true }),
      Job.countDocuments(),
      Gig.countDocuments(),
      Feed.countDocuments(),
      Order.countDocuments(),
      Session.countDocuments({ revokedAt: null, expiresAt: { $gt: now }, lastSeenAt: { $gt: new Date(now - sessions.IDLE_MS) } }),
      AuditLog.countDocuments({ action: 'integrity.violation', at: { $gt: new Date(now - 24 * 3600 * 1000) } })
    ]);
    const keys = kms.listKeys();
    const count = (s) => keys.filter((k) => k.status === s).length;
    return res.json({
      users: { total, buyers, sellers, admins, suspended },
      content: { jobs, gigs, posts, orders },
      sessions: { active: activeSessions },
      integrity: { alerts24h },
      keys: { active: count('active'), decryptOnly: count('decrypt-only'), destroyed: count('destroyed') }
    });
  } catch (err) {
    return serverError(res, 'Admin stats error', err);
  }
};

/* ── Users ─────────────────────────────────────────────────────── */

const adminUserView = (u) => ({
  id: String(u._id),
  name: u.name,
  email: u.email,
  role: u.role,
  isSuspended: Boolean(u.isSuspended),
  suspensionReason: u.isSuspended ? u.suspensionReason || null : null,
  isVerified: Boolean(u.isVerified),
  createdAt: u.createdAt,
  lastLogin: u.lastLogin || null,
  twoFactor: { method: u.twoFactor?.method || 'email' },
  reportCount: (u.reportedBy || []).length
});

const listUsers = async (req, res) => {
  try {
    const q = str(req.query.q).trim().slice(0, 100);
    const role = str(req.query.role);
    const status = str(req.query.status);
    const and = [];
    if (['buyer', 'seller', 'admin'].includes(role)) and.push({ role });
    if (status === 'suspended') and.push({ isSuspended: true });
    if (status === 'active') and.push({ isSuspended: { $ne: true } });
    if (q) {
      // Names are encrypted: search uses HMAC word tokens; an email is matched exactly by its blind index.
      if (q.includes('@')) and.push({ emailIndex: { $in: emailIndexCandidates(q) } });
      else {
        const filter = searchFilter(q);
        if (!filter) return res.json({ users: [], total: 0, page: 1, pages: 0 });
        and.push(filter);
      }
    }
    const filter = and.length ? { $and: and } : {};
    const p = page(req.query.page);
    const [users, total] = await Promise.all([
      User.find(filter).sort({ createdAt: -1 }).skip((p - 1) * PAGE_SIZE).limit(PAGE_SIZE)
        .select('name email role isSuspended suspensionReason isVerified createdAt lastLogin twoFactor.method reportedBy'),
      User.countDocuments(filter)
    ]);
    return res.json({ users: users.map(adminUserView), total, page: p, pages: Math.ceil(total / PAGE_SIZE) });
  } catch (err) {
    return serverError(res, 'Admin list users error', err);
  }
};

const suspendUser = async (req, res) => {
  try {
    const { id } = req.params;
    if (!validId(id)) return res.status(400).json({ message: 'Invalid user id' });
    if (id === req.user.id) return res.status(400).json({ message: 'You cannot suspend your own account' });
    const reason = str(req.body.reason).trim().slice(0, 500);
    if (reason.length < 3) return res.status(400).json({ message: 'Give a reason (at least 3 characters)' });
    const user = await User.findById(id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (user.role === 'admin') return res.status(400).json({ message: 'Admins cannot be suspended here' });
    user.isSuspended = true;
    user.suspensionReason = reason; // stored encrypted (RSA-OAEP)
    await user.save();
    const ended = await sessions.revokeAllForUser(user._id, { reason: 'suspended' });
    audit(req, 'admin.user_suspend', { targetType: 'user', targetId: id, details: { sessionsEnded: ended } });
    return res.json({ user: adminUserView(user) });
  } catch (err) {
    return serverError(res, 'Admin suspend error', err);
  }
};

const unsuspendUser = async (req, res) => {
  try {
    const { id } = req.params;
    if (!validId(id)) return res.status(400).json({ message: 'Invalid user id' });
    const user = await User.findById(id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    user.isSuspended = false;
    user.suspensionReason = undefined;
    await user.save();
    audit(req, 'admin.user_unsuspend', { targetType: 'user', targetId: id });
    return res.json({ user: adminUserView(user) });
  } catch (err) {
    return serverError(res, 'Admin unsuspend error', err);
  }
};

const revokeUserSessions = async (req, res) => {
  try {
    const { id } = req.params;
    if (!validId(id)) return res.status(400).json({ message: 'Invalid user id' });
    if (!(await User.exists({ _id: id }))) return res.status(404).json({ message: 'User not found' });
    const ended = await sessions.revokeAllForUser(id, { reason: 'revoked-by-admin' });
    audit(req, 'admin.sessions_revoke', { targetType: 'user', targetId: id, details: { sessionsEnded: ended } });
    return res.json({ ok: true, revoked: ended });
  } catch (err) {
    return serverError(res, 'Admin revoke sessions error', err);
  }
};

/* ── Reports and moderation ────────────────────────────────────── */

const reports = async (req, res) => {
  try {
    const users = await User.find({ 'reportedBy.0': { $exists: true } })
      .select('name role isSuspended reportedBy')
      .populate('reportedBy.user', 'name')
      .limit(200);
    const out = users.map((u) => ({
      userId: String(u._id),
      name: u.name,
      role: u.role,
      isSuspended: Boolean(u.isSuspended),
      reportCount: u.reportedBy.length,
      reasons: u.reportedBy.map((r) => ({
        reason: r.reason,
        reportedBy: r.user ? { id: String(r.user._id), name: r.user.name } : null,
        createdAt: r.reportedAt
      }))
    })).sort((a, b) => b.reportCount - a.reportCount);
    return res.json({ reports: out });
  } catch (err) {
    return serverError(res, 'Admin reports error', err);
  }
};

const CONTENT_MODELS = { job: Job, gig: Gig, post: Feed, review: Review };

const deleteContent = async (req, res) => {
  try {
    const Model = CONTENT_MODELS[req.params.type];
    if (!Model) return res.status(400).json({ message: 'Unknown content type' });
    if (!validId(req.params.id)) return res.status(400).json({ message: 'Invalid id' });
    const deleted = await Model.findByIdAndDelete(req.params.id).select('_id');
    if (!deleted) return res.status(404).json({ message: 'Not found' });
    audit(req, 'admin.content_delete', { targetType: req.params.type, targetId: req.params.id });
    return res.json({ ok: true });
  } catch (err) {
    return serverError(res, 'Admin delete content error', err);
  }
};

/* ── Audit log and integrity alerts ────────────────────────────── */

let chainCache = { at: 0, lastSeq: -1, result: null };

async function chainStatus() {
  const last = await AuditLog.findOne().sort({ seq: -1 }).select('seq').lean();
  const lastSeq = last ? last.seq : 0;
  if (chainCache.result && chainCache.lastSeq === lastSeq && Date.now() - chainCache.at < 15000) return chainCache.result;
  const result = await verifyChain();
  chainCache = { at: Date.now(), lastSeq, result };
  return result;
}

const auditLog = async (req, res) => {
  try {
    const action = str(req.query.action).slice(0, 60);
    const filter = action ? { action: action.endsWith('*') ? new RegExp(`^${action.slice(0, -1).replace(/[^a-z0-9_.]/gi, '')}`) : action } : {};
    const p = page(req.query.page);
    const size = 50;
    const [entries, total, chain] = await Promise.all([
      AuditLog.find(filter).sort({ seq: -1 }).skip((p - 1) * size).limit(size).populate('actor', 'name'),
      AuditLog.countDocuments(filter),
      chainStatus()
    ]);
    return res.json({
      entries: entries.map((e) => ({
        seq: e.seq,
        at: e.at,
        actor: e.actor ? { id: String(e.actor._id), name: e.actor.name } : null,
        actorRole: e.actorRole,
        action: e.action,
        target: e.targetType ? `${e.targetType}:${e.targetId}` : null,
        targetType: e.targetType,
        targetId: e.targetId,
        ip: e.ip || null,
        outcome: e.outcome,
        details: e.details,
        hash: e.hash
      })),
      total,
      page: p,
      pages: Math.ceil(total / size),
      chain
    });
  } catch (err) {
    return serverError(res, 'Admin audit error', err);
  }
};

const integrityAlerts = async (req, res) => {
  try {
    const entries = await AuditLog.find({ action: 'integrity.violation' }).sort({ seq: -1 }).limit(100).lean();
    return res.json({
      alerts: entries.map((e) => ({
        seq: e.seq, at: e.at, collection: e.targetType, docId: e.targetId,
        path: e.details?.path || null, reason: e.details?.reason || null
      }))
    });
  } catch (err) {
    return serverError(res, 'Admin integrity alerts error', err);
  }
};

/* ── Keys ──────────────────────────────────────────────────────── */

const listKeys = (req, res) => res.json({ keys: kms.listKeys().map(({ publicKey, ...k }) => ({ ...k, hasPublicKey: Boolean(publicKey) })) });

const rotateKey = async (req, res) => {
  try {
    const purpose = str(req.body.purpose);
    if (!kms.PURPOSES[purpose]) return res.status(400).json({ message: 'Unknown key purpose' });
    if (rotation.isRunning()) return res.status(409).json({ message: 'A re-encryption job is already running', job: rotation.status() });

    const { created, retired } = await kms.rotate(purpose);
    audit(req, 'kms.rotate', { targetType: 'key', targetId: created.kid, details: { purpose, retired } });

    let job = null;
    if (purpose === 'session') {
      // Session keys are destroyed at once: every session and pending code ends, including this one.
      sessions.clearSessionCookie(res);
    } else if (retired) {
      job = rotation.start(purpose, retired, {
        onFinish: (s) => audit(null, 'kms.reencrypt_done', {
          actor: null, actorRole: null, targetType: 'key', targetId: retired,
          outcome: s.errorCount ? 'failure' : 'success',
          details: { purpose, processed: s.processed, updated: s.updated, errors: s.errorCount, remaining: s.remaining, destroyed: s.destroyed }
        })
      });
    }
    return res.json({ created: { kid: created.kid, algorithm: created.algorithm }, retired, job, signedOut: purpose === 'session' });
  } catch (err) {
    return serverError(res, 'Key rotation error', err);
  }
};

const rotationStatus = (req, res) => res.json(rotation.status());

/* ── Encryption inspector (demo: stored ciphertext vs decrypted value) ── */

const INSPECTABLE = ['users', 'jobs', 'gigs', 'feeds', 'messages', 'conversations', 'orders', 'proposals', 'reviews', 'meetings', 'notifications'];

function modelForCollection(name) {
  return Object.values(mongoose.models).find((M) => M.kkCollection === name && M.collection.collectionName === name);
}

const inspect = async (req, res) => {
  try {
    const { collection, id } = req.params;
    if (!INSPECTABLE.includes(collection)) return res.status(400).json({ message: 'This collection cannot be inspected' });
    if (!validId(id)) return res.status(400).json({ message: 'Invalid document id' });
    const Model = modelForCollection(collection);
    if (!Model) return res.status(400).json({ message: 'Unknown collection' });

    // Read the raw stored document (no Mongoose decryption).
    const raw = await Model.collection.findOne({ _id: new mongoose.Types.ObjectId(id) });
    if (!raw) return res.status(404).json({ message: 'Document not found' });

    const fields = [];
    const add = (path, value) => {
      if (value === undefined || value === null || value === '') return;
      const r = inspectValue(value, { collection, docId: id, path });
      fields.push({
        path,
        stored: r.stored,
        encrypted: r.encrypted,
        alg: r.alg || null,
        algorithm: r.algorithm || null,
        kid: r.kid || null,
        ciphertextBytes: r.ciphertextBytes || null,
        blocks: r.blocks || null,
        integrity: r.encrypted ? (r.macValid ? 'ok' : 'failed') : 'not-encrypted',
        reason: r.error || (r.encrypted && !r.macValid ? 'HMAC tag does not match' : null),
        plaintext: r.macValid ? r.plaintext : null
      });
    };
    const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
    for (const spec of Model.kkSpecs) {
      if (spec.array) {
        (get(raw, spec.array) || []).forEach((el, i) => {
          const elId = el && el._id !== undefined && el._id !== null ? String(el._id) : i;
          add(`${spec.array}.${elId}.${spec.sub}`, get(el, spec.sub));
        });
      } else {
        add(spec.path, get(raw, spec.path));
      }
    }
    const indexes = {};
    if (raw.emailIndex) indexes.emailIndex = raw.emailIndex;
    if (Array.isArray(raw.searchTokens)) indexes.searchTokens = { count: raw.searchTokens.length, sample: raw.searchTokens.slice(0, 3) };

    audit(req, 'admin.inspect', { targetType: collection, targetId: id, details: { fields: fields.length } });
    return res.json({ collection, id, fields, indexes });
  } catch (err) {
    return serverError(res, 'Inspector error', err);
  }
};

module.exports = {
  stats, listUsers, suspendUser, unsuspendUser, revokeUserSessions,
  reports, deleteContent, auditLog, integrityAlerts,
  listKeys, rotateKey, rotationStatus, inspect
};
