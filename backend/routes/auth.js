// backend/routes/auth.js
const express = require('express');
const auth = require('../controllers/authController');
const { protect } = require('../middleware/auth');
const { authLimiter, codeLimiter, sensitiveLimiter } = require('../middleware/rateLimits');
const upload = require('../middleware/upload');

const router = express.Router();

// Step 1 (password) and step 2 (code). No session exists until step 2 succeeds.
router.post('/signup', authLimiter, auth.signup);
router.post('/login', authLimiter, auth.login);
router.post('/2fa/verify', codeLimiter, auth.verifyTwoFactor);
router.post('/2fa/resend', codeLimiter, auth.resendCode);

// Session
router.get('/me', protect, auth.getMe);
router.get('/session', protect, auth.sessionStatus);
router.post('/logout', auth.logout);
router.post('/logout-all', protect, auth.logoutAll);
router.get('/sessions', protect, auth.listSessions);
router.delete('/sessions/:id', protect, auth.revokeSession);
router.get('/socket-ticket', protect, auth.socketTicket);

// Account security
router.post('/change-password', protect, sensitiveLimiter, auth.changePassword);
router.get('/2fa/status', protect, auth.twoFactorStatus);
router.post('/2fa/totp/setup', protect, sensitiveLimiter, auth.totpSetup);
router.post('/2fa/totp/enable', protect, codeLimiter, auth.totpEnable);
router.post('/2fa/totp/disable', protect, sensitiveLimiter, auth.totpDisable);
router.post('/2fa/backup-codes', protect, codeLimiter, auth.regenerateBackupCodes);
router.post('/2fa/step-up/start', protect, codeLimiter, auth.stepUpStart);
router.post('/2fa/step-up', protect, codeLimiter, auth.stepUp);

// Profile basics
router.put('/profile', protect, upload.single('avatar'), auth.updateProfile);

module.exports = router;
