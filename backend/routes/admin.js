// backend/routes/admin.js — admin console (RBAC: every route needs an admin permission)
const express = require('express');
const admin = require('../controllers/adminController');
const { protect, authorize, requireStepUp, requireTotp } = require('../middleware/auth');

const router = express.Router();

router.use(protect, authorize('admin:access'));

router.get('/stats', admin.stats);

router.get('/users', authorize('users:read'), admin.listUsers);
router.post('/users/:id/suspend', authorize('users:suspend'), admin.suspendUser);
router.post('/users/:id/unsuspend', authorize('users:suspend'), admin.unsuspendUser);
router.post('/users/:id/revoke-sessions', authorize('sessions:revoke-any'), admin.revokeUserSessions);

router.get('/reports', authorize('reports:read'), admin.reports);
router.delete('/content/:type/:id', authorize('content:moderate'), admin.deleteContent);

router.get('/audit', authorize('audit:read'), admin.auditLog);
router.get('/integrity-alerts', authorize('integrity:read'), admin.integrityAlerts);

router.get('/keys', authorize('keys:read'), admin.listKeys);
router.get('/keys/rotation-status', authorize('keys:read'), admin.rotationStatus);
// Rotating keys needs an authenticator app AND a code entered in the last 10 minutes.
router.post('/keys/rotate', authorize('keys:rotate'), requireTotp, requireStepUp, admin.rotateKey);

// Viewing decrypted data next to its ciphertext needs a fresh second factor.
router.get('/inspector/:collection/:id', authorize('inspector:use'), requireStepUp, admin.inspect);

module.exports = router;
