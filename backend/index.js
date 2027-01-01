const express = require('express');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');
require('dotenv').config();

const connectDB = require('./config/db');
const kms = require('./kms/keyManager');
const { listenForIntegrityViolations } = require('./security/audit');
const { securityHeaders, sanitizeRequest, noStore } = require('./middleware/security');
const { apiLimiter } = require('./middleware/rateLimits');

const app = express();
const PORT = process.env.PORT || 8080;
const isProduction = process.env.NODE_ENV === 'production';

// Behind Render's proxy: trust one hop so req.ip is the real client (rate limits, audit log).
app.set('trust proxy', 1);
app.disable('x-powered-by');

// CORS. The browser normally talks to the API same-origin (Netlify/Vite proxy /api),
// so this mainly matters for the Socket.IO connection and local development.
const allowedOrigins = [
  'http://localhost:3000',
  'http://localhost:5173',
  'https://kaajkaam.netlify.app',
  ...(process.env.CLIENT_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean)
];

const corsOptions = {
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(null, false);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'X-Background']
};

app.use(securityHeaders);
app.use(cors(corsOptions));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(sanitizeRequest);

// Health check
app.get('/', (req, res) => res.json({ message: 'KAAJ KAAM API Running' }));
app.get('/api/health', (req, res) => res.json({ ok: true, kms: kms.isInitialized() }));

// API Routes
app.use('/api', apiLimiter);
app.use('/api/auth', noStore, require('./routes/auth'));
app.use('/api/admin', noStore, require('./routes/admin'));
app.use('/api/keys', require('./routes/keys'));
app.get('/api/home', require('./controllers/homeController').getHome);
app.use('/api/gigs', require('./routes/gig'));
app.use('/api/jobs', require('./routes/job'));
app.use('/api/profile', require('./routes/profile'));
app.use('/api/chat', require('./routes/chat'));
app.use('/api/orders', require('./routes/order'));
app.use('/api/proposals', require('./routes/proposal'));
app.use('/api/reviews', require('./routes/review'));
app.use('/api/notifications', require('./routes/notification'));
app.use('/api/meetings', require('./routes/meeting'));
app.use('/api/feed', require('./routes/feed'));
app.use('/api/search', require('./routes/search'));
app.use('/api/settings', require('./routes/settings'));
app.use('/api/withdrawals', noStore, require('./routes/withdrawal'));
app.use('/api/deposits', noStore, require('./routes/deposit'));
app.use('/api/payments', noStore, require('./routes/payment'));

app.use('/api', (req, res) => res.status(404).json({ message: 'Not found' }));

// Errors: log the details, send the client a generic message.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ message: 'Request is too large' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'Malformed JSON' });
  if (err.name === 'MulterError') return res.status(400).json({ message: err.message });
  if (err.name === 'KmsError') {
    console.error('KMS error:', err.message);
    return res.status(503).json({ message: 'Service temporarily unavailable' });
  }
  console.error('Unhandled error:', err);
  const status = err.status && err.status >= 400 && err.status < 500 ? err.status : 500;
  return res.status(status).json({ message: status === 500 ? 'Server error' : err.message });
});

// Socket.IO
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: allowedOrigins, credentials: true },
  maxHttpBufferSize: 1e6
});

global.io = io;
app.set('io', io);
require('./sockets/chatSocket')(io);

const { initializeMeetingReminders } = require('./utils/meetingReminders');
const { initOrderCronJobs } = require('./utils/orderCronJobs');

// Export app and server for testing
module.exports = app;
module.exports.server = server;

if (process.env.NODE_ENV !== 'test') {
  const startServer = async () => {
    try {
      await connectDB();
      // Unwraps the data keys with KMS_ROOT_KEY and checks every key record's MAC.
      // The server refuses to start if a key record was tampered with.
      await kms.init();
      listenForIntegrityViolations();
      if (process.env.DEMO_SHOW_OTP === 'true') {
        console.warn('⚠ DEMO_SHOW_OTP=true: one-time codes are returned in API responses. Lab demos only.');
      }
      if (isProduction && process.env.COOKIE_SECURE === 'false') {
        console.warn('⚠ COOKIE_SECURE=false is ignored in production');
      }
      server.listen(PORT, () => {
        console.log(`✓ Server running on http://localhost:${PORT}`);
        initializeMeetingReminders(io);
        initOrderCronJobs();
      });
    } catch (err) {
      console.error('✗ Failed to start server:', err.message);
      process.exit(1);
    }
  };

  startServer();
}
