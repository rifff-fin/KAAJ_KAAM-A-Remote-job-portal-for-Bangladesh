/**
 * Controllers work with the encryption-at-rest plugin:
 *  - what they write is stored as ciphertext (kk1.…), what they return is plain text;
 *  - search uses blind-index tokens (whole words), never $regex on ciphertext;
 *  - other users' email/phone never appear in public responses;
 *  - ids and request values are validated (no CastError 500, no operator injection).
 * Controllers are called directly with mock req/res objects (no HTTP, no auth middleware).
 */
jest.mock('../../../services/emailService', () => ({ sendEmail: jest.fn().mockResolvedValue(true) }));
jest.mock('../../../config/cloudinary', () => ({
  uploader: { upload: jest.fn().mockResolvedValue({ secure_url: 'https://img.example/x.png' }), destroy: jest.fn() }
}));

const mongoose = require('mongoose');
const { startTestEnv, stopTestEnv, rawDoc } = require('../helpers/testEnv');

const CIPHERTEXT = /^kk1\./;
const EMAILS = /@example\.com/;

let User; let Job; let Gig; let Feed; let Order; let Review; let Notification; let Conversation; let Message; let Meeting; let Proposal;
let jobs; let gigs; let feed; let proposals; let orders; let reviews; let notifications; let chat; let meetings; let profile; let search;
let notificationHelper;
let buyer; let seller; let seller2;

const emitted = [];
const io = {
  to: (room) => ({ emit: (event, payload) => emitted.push({ room, event, payload: JSON.parse(JSON.stringify(payload)) }) }),
  emit: () => {}
};

function mockRes() {
  const res = { statusCode: 200, body: undefined, headersSent: false };
  res.status = (code) => { res.statusCode = code; return res; };
  // Same serialisation as Express' res.json (runs toJSON on documents).
  res.json = (body) => { res.body = JSON.parse(JSON.stringify(body)); res.headersSent = true; return res; };
  return res;
}

async function call(handler, { as, params = {}, query = {}, body = {} } = {}) {
  const req = {
    user: as ? { id: String(as._id), role: as.role, sessionId: 'test-session' } : undefined,
    params,
    query,
    body,
    app: { get: (key) => (key === 'io' ? io : undefined) }
  };
  const res = mockRes();
  await handler(req, res);
  return res;
}

const oid = (id) => new mongoose.Types.ObjectId(String(id));
const raw = (collection, id) => rawDoc(collection, oid(id));

const newUser = (name, email, role, extra = {}) => User.create({
  name,
  email,
  password: 'pbkdf2_sha256$2000$c2FsdA$aGFzaA',
  role,
  profile: { name, phone: '+8801700000000', location: 'Dhaka', ...extra }
});

beforeAll(async () => {
  await startTestEnv();
  global.io = io;
  User = require('../../../models/User');
  Job = require('../../../models/Job');
  Gig = require('../../../models/Gig');
  Feed = require('../../../models/Feed');
  Order = require('../../../models/Order');
  Review = require('../../../models/Review');
  Notification = require('../../../models/Notification');
  Conversation = require('../../../models/Conversation');
  Message = require('../../../models/Message');
  Meeting = require('../../../models/Meeting');
  Proposal = require('../../../models/Proposal');
  jobs = require('../../../controllers/jobController');
  gigs = require('../../../controllers/gigController');
  feed = require('../../../controllers/feedController');
  proposals = require('../../../controllers/proposalController');
  orders = require('../../../controllers/orderController');
  reviews = require('../../../controllers/reviewController');
  notifications = require('../../../controllers/notificationController');
  chat = require('../../../controllers/chatController');
  meetings = require('../../../controllers/meetingController');
  profile = require('../../../controllers/profileController');
  search = require('../../../controllers/searchController');
  notificationHelper = require('../../../utils/notificationHelper');
  await User.init();

  buyer = await newUser('Rahim Uddin', 'rahim@example.com', 'buyer');
  seller = await newUser('Karim Hasan', 'karim@example.com', 'seller');
  seller2 = await newUser('Nadia Islam', 'nadia@example.com', 'seller');
});

afterAll(async () => {
  delete global.io;
  await stopTestEnv();
});

describe('Jobs', () => {
  let jobId;

  test('create: stored encrypted, returned in plain text, poster email not returned', async () => {
    const res = await call(jobs.createJob, {
      as: buyer,
      body: { title: 'Build a React dashboard', description: 'Need charts for sales data', budget: '500', deadline: '2030-01-01', category: 'web', skills: ['react'] }
    });
    expect(res.statusCode).toBe(201);
    expect(res.body.job.title).toBe('Build a React dashboard');
    expect(JSON.stringify(res.body)).not.toMatch(EMAILS);
    jobId = res.body.job._id;

    const stored = await raw('jobs', jobId);
    expect(stored.title).toMatch(CIPHERTEXT);
    expect(stored.description).toMatch(CIPHERTEXT);
    expect(JSON.stringify(stored)).not.toMatch(/React|charts/);
  });

  test('edit: whitelisted fields only, description re-encrypted', async () => {
    const before = await raw('jobs', jobId);
    const res = await call(jobs.updateJob, {
      as: buyer,
      params: { id: jobId },
      body: { description: 'Need charts and a login page', postedBy: String(seller._id), status: 'completed', stats: { views: 999 } }
    });
    expect(res.statusCode).toBe(200);
    expect(res.body.job.description).toBe('Need charts and a login page');
    expect(res.body.job.status).toBe('open');
    expect(String(res.body.job.postedBy)).toBe(String(buyer._id));

    const after = await raw('jobs', jobId);
    expect(after.description).toMatch(CIPHERTEXT);
    expect(after.description).not.toBe(before.description);
    expect(after.title).toBe(before.title); // unchanged field keeps its ciphertext
  });

  test('only the poster can edit', async () => {
    const res = await call(jobs.updateJob, { as: seller, params: { id: jobId }, body: { description: 'hacked' } });
    expect(res.statusCode).toBe(403);
  });

  test('apply: interest/proposal/order text encrypted; messages private to poster and applicant', async () => {
    const res = await call(jobs.showInterest, {
      as: seller,
      params: { id: jobId },
      body: { message: 'I have built many dashboards', proposedBudget: 450, deliveryDays: 10 }
    });
    expect(res.statusCode).toBe(200);
    expect(res.body.job.interests[0].message).toBe('I have built many dashboards');
    expect(JSON.stringify(res.body)).not.toMatch(EMAILS);

    const stored = await raw('jobs', jobId);
    expect(stored.interests[0].message).toMatch(CIPHERTEXT);
    const order = await raw('orders', res.body.order._id);
    expect(order.title).toMatch(CIPHERTEXT);
    expect(order.description).toMatch(CIPHERTEXT);
    const proposal = await Proposal.findOne({ job: jobId, seller: seller._id });
    expect((await raw('proposals', proposal._id)).coverLetter).toMatch(CIPHERTEXT);
    expect(proposal.coverLetter).toBe('I have built many dashboards');

    const anonymous = await call(jobs.getJob, { params: { id: jobId } });
    expect(anonymous.statusCode).toBe(200);
    expect(anonymous.body.title).toBe('Build a React dashboard');
    expect(anonymous.body.interests).toHaveLength(1);
    expect(anonymous.body.interests[0].message).toBeUndefined();
    expect(JSON.stringify(anonymous.body)).not.toMatch(EMAILS);
    expect(JSON.stringify(anonymous.body)).not.toMatch(/01700000000/);

    const mine = await call(jobs.getMyJobs, { as: buyer });
    const job = mine.body.find((j) => j._id === jobId);
    expect(job.interests[0].message).toBe('I have built many dashboards');
    expect(job.interests[0].freelancer.name).toBe('Karim Hasan');
    expect(JSON.stringify(mine.body)).not.toMatch(EMAILS);

    const list = await call(jobs.getJobs, { query: {} });
    expect(JSON.stringify(list.body)).not.toMatch(/many dashboards|@example\.com/);
  });

  test('list search matches whole words of the encrypted title', async () => {
    const hit = await call(jobs.getJobs, { query: { search: 'dashboard' } });
    expect(hit.body.map((j) => j._id)).toContain(jobId);
    const miss = await call(jobs.getJobs, { query: { search: 'zzzunknownword' } });
    expect(miss.body).toHaveLength(0);
  });

  test('bad ids and operator objects are rejected', async () => {
    expect((await call(jobs.getJob, { params: { id: 'not-an-id' } })).statusCode).toBe(400);
    expect((await call(jobs.getJob, { params: { id: { $ne: null } } })).statusCode).toBe(400);
    const res = await call(jobs.getJobs, { query: { status: { $ne: 'open' } } });
    expect(res.statusCode).toBe(200);
  });
});

describe('Gigs', () => {
  let gigId;

  test('create + edit: encrypted at rest, plain in responses, no seller email', async () => {
    const created = await call(gigs.createGig, {
      as: seller,
      body: { title: 'Professional logo design', description: 'Three logo concepts', category: 'design', price: '100', deliveryTime: '3' }
    });
    expect(created.statusCode).toBe(201);
    gigId = created.body.gig._id;
    let stored = await raw('gigs', gigId);
    expect(stored.title).toMatch(CIPHERTEXT);
    expect(stored.description).toMatch(CIPHERTEXT);

    const edited = await call(gigs.updateGig, {
      as: seller, params: { id: gigId }, body: { description: 'Five logo concepts', seller: String(buyer._id) }
    });
    expect(edited.statusCode).toBe(200);
    expect(edited.body.gig.description).toBe('Five logo concepts');
    expect(String(edited.body.gig.seller)).toBe(String(seller._id));
    stored = await raw('gigs', gigId);
    expect(stored.description).toMatch(CIPHERTEXT);

    const one = await call(gigs.getGig, { params: { id: gigId } });
    expect(one.body.title).toBe('Professional logo design');
    expect(one.body.seller.name).toBe('Karim Hasan');
    expect(JSON.stringify(one.body)).not.toMatch(EMAILS);
    expect(JSON.stringify(one.body)).not.toMatch(/01700000000/);

    const all = await call(gigs.getAllGigs, { query: { search: 'logo' } });
    expect(all.body.map((g) => g._id)).toContain(gigId);
    expect(JSON.stringify(all.body)).not.toMatch(EMAILS);
  });

  test('only the owner can edit or delete', async () => {
    expect((await call(gigs.updateGig, { as: buyer, params: { id: gigId }, body: { description: 'x' } })).statusCode).toBe(403);
    expect((await call(gigs.deleteGig, { as: buyer, params: { id: gigId } })).statusCode).toBe(403);
  });
});

describe('Feed posts and comments', () => {
  test('post, comment, edit comment, edit post: all encrypted, responses plain, no emails', async () => {
    const created = await call(feed.createPost, { as: buyer, body: { body: 'Looking for a Bangla copywriter' } });
    expect(created.statusCode).toBe(201);
    const postId = created.body.post._id;
    expect(created.body.post.body).toBe('Looking for a Bangla copywriter');
    expect(JSON.stringify(created.body)).not.toMatch(EMAILS);

    const commented = await call(feed.addComment, { as: seller, params: { id: postId }, body: { body: 'I can help' } });
    expect(commented.statusCode).toBe(200);
    const commentId = commented.body.post.comment[0]._id;
    expect(commented.body.post.comment[0].body).toBe('I can help');
    expect(commented.body.post.comment[0].createdBy.name).toBe('Karim Hasan');

    // Only the comment author may edit it
    expect((await call(feed.updateComment, {
      as: buyer, params: { id: postId, commentId }, body: { body: 'tampered' }
    })).statusCode).toBe(403);

    const edited = await call(feed.updateComment, {
      as: seller, params: { id: postId, commentId }, body: { body: 'I can help, 5 years experience' }
    });
    expect(edited.statusCode).toBe(200);
    expect(edited.body.post.comment[0].body).toBe('I can help, 5 years experience');

    const updated = await call(feed.updatePost, { as: buyer, params: { id: postId }, body: { body: 'Looking for a Bangla copywriter (remote)' } });
    expect(updated.statusCode).toBe(200);
    expect(updated.body.post.body).toBe('Looking for a Bangla copywriter (remote)');

    const stored = await raw('feeds', postId);
    expect(stored.body).toMatch(CIPHERTEXT);
    expect(stored.comment[0].body).toMatch(CIPHERTEXT);
    expect(JSON.stringify(stored)).not.toMatch(/copywriter|help/);

    const all = await call(feed.getAllPosts, { query: {} });
    const post = all.body.posts.find((p) => p._id === postId);
    expect(post.body).toBe('Looking for a Bangla copywriter (remote)');
    expect(post.comment[0].body).toBe('I can help, 5 years experience');
    expect(JSON.stringify(all.body)).not.toMatch(EMAILS);

    const shared = await call(feed.sharePost, { as: seller, params: { id: postId } });
    expect(shared.body.shareCount).toBe(1);
  });

  test('sortBy is limited to plain fields; bad ids give 400', async () => {
    const res = await call(feed.getAllPosts, { query: { sortBy: 'body', limit: '1000' } });
    expect(res.statusCode).toBe(200);
    expect((await call(feed.getPost, { params: { id: '123' } })).statusCode).toBe(400);
  });
});

describe('Proposals', () => {
  test('cover letter encrypted; poster sees it in plain text without applicant emails', async () => {
    const job = await Job.create({
      title: 'Translate a website', description: 'English to Bangla', category: 'writing', budget: 200, postedBy: buyer._id
    });
    const res = await call(proposals.createProposal, {
      as: seller2,
      body: { jobId: String(job._id), coverLetter: 'Native Bangla speaker', proposedPrice: 180, deliveryDays: 5 }
    });
    expect(res.statusCode).toBe(201);
    expect(res.body.coverLetter).toBe('Native Bangla speaker');
    expect((await raw('proposals', res.body._id)).coverLetter).toMatch(CIPHERTEXT);

    const list = await call(proposals.getJobProposals, { as: buyer, params: { jobId: String(job._id) } });
    expect(list.body[0].coverLetter).toBe('Native Bangla speaker');
    expect(list.body[0].seller.name).toBe('Nadia Islam');
    expect(JSON.stringify(list.body)).not.toMatch(EMAILS);

    // A buyer cannot submit proposals; other users cannot read them
    expect((await call(proposals.createProposal, {
      as: buyer, body: { jobId: String(job._id), coverLetter: 'x', proposedPrice: 1, deliveryDays: 1 }
    })).statusCode).toBe(403);
    expect((await call(proposals.getJobProposals, { as: seller, params: { jobId: String(job._id) } })).statusCode).toBe(403);

    const accepted = await call(proposals.acceptProposal, { as: buyer, params: { proposalId: res.body._id } });
    expect(accepted.statusCode).toBe(200);
    expect(JSON.stringify(accepted.body)).not.toMatch(EMAILS);
    const order = await Order.findOne({ job: job._id, seller: seller2._id });
    expect(order.status).toBe('activated');
  });
});

describe('Order lifecycle: delivery, milestones, extensions, reviews', () => {
  let orderId;
  let gig;

  beforeAll(async () => {
    gig = await Gig.create({
      title: 'Bug fixing', description: 'Fix your Node bugs', category: 'dev', basePrice: 100, deliveryDays: 2, seller: seller._id
    });
    await User.updateOne({ _id: buyer._id }, { $set: { 'wallet.balance': 1000 } }); // plain field
  });

  test('order from gig → accept → pay (atomic wallet debit)', async () => {
    const created = await call(orders.createOrderFromGig, { as: buyer, body: { gigId: String(gig._id), priceId: '__proto__' } });
    expect(created.statusCode).toBe(201);
    orderId = created.body._id;
    expect(created.body.title).toBe('Bug fixing');
    expect((await raw('orders', orderId)).title).toMatch(CIPHERTEXT);

    expect((await call(orders.acceptOrder, { as: buyer, params: { orderId } })).statusCode).toBe(403);
    const accepted = await call(orders.acceptOrder, { as: seller, params: { orderId } });
    expect(accepted.statusCode).toBe(200);
    expect(JSON.stringify(accepted.body)).not.toMatch(EMAILS);

    const paid = await call(orders.completePayment, { as: buyer, params: { orderId } });
    expect(paid.statusCode).toBe(200);
    expect(paid.body.status).toBe('in_progress');
    expect((await User.findById(buyer._id).select('wallet')).wallet.balance).toBe(900);

    const again = await call(orders.completePayment, { as: buyer, params: { orderId } });
    expect(again.statusCode).toBe(400); // no longer 'activated' → no second debit
    expect((await User.findById(buyer._id).select('wallet')).wallet.balance).toBe(900);
  });

  test('delivery text is encrypted; rejection and redelivery work through save()', async () => {
    const delivered = await call(orders.deliverOrder, {
      as: seller, params: { orderId }, body: { description: 'Fixed the login bug', notes: 'See commit abc123', link: 'https://git.example/pr/1' }
    });
    expect(delivered.statusCode).toBe(200);
    expect(delivered.body.order.delivery.description).toBe('Fixed the login bug');
    let stored = await raw('orders', orderId);
    expect(stored.delivery.description).toMatch(CIPHERTEXT);
    expect(stored.delivery.notes).toMatch(CIPHERTEXT);

    const rejected = await call(orders.rejectDelivery, {
      as: buyer, params: { orderId }, body: { reason: 'Logout is still broken', redeliveryDays: 2 }
    });
    expect(rejected.statusCode).toBe(200);
    expect(rejected.body.order.delivery.rejectionReason).toBe('Logout is still broken');
    stored = await raw('orders', orderId);
    expect(stored.delivery.rejectionReason).toMatch(CIPHERTEXT);

    const redelivered = await call(orders.deliverOrder, {
      as: seller, params: { orderId }, body: { description: 'Fixed login and logout', notes: 'Second try' }
    });
    expect(redelivered.statusCode).toBe(200);
    stored = await raw('orders', orderId);
    expect(stored.delivery.description).toMatch(CIPHERTEXT);
    const loaded = await Order.findById(orderId);
    expect(loaded.delivery.description).toBe('Fixed login and logout');
    expect(loaded.delivery.notes).toBe('Second try');
    expect(JSON.stringify(stored)).not.toMatch(/login|logout|Second try/i);
  });

  test('milestone titles and extension reasons are encrypted', async () => {
    const order = await Order.findById(orderId);
    order.milestones.push({ title: 'Write regression tests', amount: 20 });
    await order.save();

    const ext = await call(orders.requestExtension, {
      as: seller, params: { orderId }, body: { reason: 'Waiting for API keys', extensionDays: '3' }
    });
    expect(ext.statusCode).toBe(200);
    expect(ext.body.order.extensionRequests[0].reason).toBe('Waiting for API keys');

    const stored = await raw('orders', orderId);
    expect(stored.milestones[0].title).toMatch(CIPHERTEXT);
    expect(stored.extensionRequests[0].reason).toMatch(CIPHERTEXT);
    expect((await Order.findById(orderId)).milestones[0].title).toBe('Write regression tests');
  });

  test('status changes only by parties and only via allowed transitions', async () => {
    expect((await call(orders.updateOrderStatus, { as: seller2, params: { orderId }, body: { status: 'cancelled' } })).statusCode).toBe(403);
    expect((await call(orders.updateOrderStatus, { as: buyer, params: { orderId }, body: { status: 'active' } })).statusCode).toBe(400);
    expect((await call(orders.updateOrderStatus, { as: buyer, params: { orderId }, body: { status: 'completed' } })).statusCode).toBe(403);
    expect((await call(orders.getOrderDetails, { as: seller2, params: { orderId } })).statusCode).toBe(403);
    expect((await call(orders.getOrderDetails, { as: buyer, params: { orderId: 'nope' } })).statusCode).toBe(400);
  });

  test('reviews: comment encrypted, edit re-encrypts, seller credited exactly once', async () => {
    expect((await call(orders.acceptDelivery, { as: buyer, params: { orderId } })).statusCode).toBe(200);
    const walletBefore = (await User.findById(seller._id).select('wallet')).wallet.balance;

    const byBuyer = await call(reviews.createReview, {
      as: buyer, body: { orderId, rating: 5, comment: 'Excellent and fast work', categories: { quality: 5, bogus: 99 }, isAnonymous: false }
    });
    expect(byBuyer.statusCode).toBe(201);
    expect(byBuyer.body.comment).toBe('Excellent and fast work');
    expect(byBuyer.body.categories.bogus).toBeUndefined();
    const reviewId = byBuyer.body._id;
    const rawReview = await raw('reviews', reviewId);
    expect(rawReview.comment).toMatch(CIPHERTEXT);

    const bySeller = await call(reviews.createReview, {
      as: seller, body: { orderId, rating: 4, comment: 'Clear instructions, paid on time', isAnonymous: true }
    });
    expect(bySeller.statusCode).toBe(201);
    expect((await Order.findById(orderId)).status).toBe('completed');
    expect((await User.findById(seller._id).select('wallet')).wallet.balance).toBe(walletBefore + 90);

    const edited = await call(reviews.updateReview, {
      as: buyer, params: { reviewId }, body: { comment: 'Excellent, fast and friendly', rating: 5 }
    });
    expect(edited.statusCode).toBe(200);
    expect(edited.body.comment).toBe('Excellent, fast and friendly');
    const rawEdited = await raw('reviews', reviewId);
    expect(rawEdited.comment).toMatch(CIPHERTEXT);
    expect(rawEdited.comment).not.toBe(rawReview.comment);

    expect((await call(reviews.updateReview, { as: seller, params: { reviewId }, body: { comment: 'x' } })).statusCode).toBe(403);

    const forSeller = await call(reviews.getUserReviews, { params: { userId: String(seller._id) } });
    expect(forSeller.body.reviews[0].comment).toBe('Excellent, fast and friendly');
    const forBuyer = await call(reviews.getUserReviews, { params: { userId: String(buyer._id) } });
    expect(forBuyer.body.reviews[0].reviewer).toEqual({ name: 'Anonymous' }); // anonymous review hides the author
  });
});

describe('Notifications', () => {
  test('notificationHelper encrypts at rest; socket payload and API return plain text', async () => {
    emitted.length = 0;
    const n = await notificationHelper.createNotification({
      recipient: buyer._id, type: 'job_posted', title: 'Welcome aboard', message: 'Your first job is live', relatedId: undefined
    });
    const stored = await raw('notifications', n._id);
    expect(stored.title).toMatch(CIPHERTEXT);
    expect(stored.message).toMatch(CIPHERTEXT);
    const pushed = emitted.find((e) => e.event === 'new_notification');
    expect(pushed.payload.title).toBe('Welcome aboard');

    const list = await call(notifications.getNotifications, { as: buyer, query: { limit: '5' } });
    expect(list.statusCode).toBe(200);
    expect(list.body.notifications.map((x) => x.title)).toContain('Welcome aboard');
    expect(JSON.stringify(list.body)).not.toMatch(/kk1\./);

    expect((await call(notifications.markAsRead, { as: seller, params: { notificationId: String(n._id) } })).statusCode).toBe(403);
    expect((await call(notifications.markAsRead, { as: buyer, params: { notificationId: 'x' } })).statusCode).toBe(400);
  });
});

describe('Chat and meetings', () => {
  test('messages and conversation preview are encrypted; participants carry no email', async () => {
    const conv = await call(chat.getOrCreateConversation, { as: buyer, body: { participantId: String(seller2._id) } });
    expect(conv.statusCode).toBe(200);
    expect(JSON.stringify(conv.body)).not.toMatch(EMAILS);
    const conversationId = conv.body._id;

    const first = await call(chat.sendMessage, { as: buyer, params: { conversationId }, body: { text: 'Hello Nadia' } });
    expect(first.statusCode).toBe(201);
    expect(first.body.text).toBe('Hello Nadia');
    await call(chat.sendMessage, { as: seller2, params: { conversationId }, body: { text: 'Hi Rahim, how can I help?' } });

    expect((await raw('messages', first.body._id)).text).toMatch(CIPHERTEXT);
    const storedConv = await raw('conversations', conversationId);
    expect(storedConv.lastMessage.text).toMatch(CIPHERTEXT);
    expect((await Conversation.findById(conversationId)).lastMessage.text).toBe('Hi Rahim, how can I help?');

    const list = await call(chat.getConversations, { as: buyer });
    expect(list.body.conversations[0].lastMessage.text).toBe('Hi Rahim, how can I help?');
    expect(JSON.stringify(list.body)).not.toMatch(EMAILS);

    const msgs = await call(chat.getMessages, { as: buyer, params: { conversationId } });
    expect(msgs.body.messages.map((m) => m.text)).toEqual(['Hello Nadia', 'Hi Rahim, how can I help?']);
    expect((await call(chat.getMessages, { as: seller, params: { conversationId } })).statusCode).toBe(403);
    expect((await call(chat.markAsRead, { as: seller, params: { conversationId } })).statusCode).toBe(403);
    expect((await call(chat.getOrCreateConversation, { as: buyer, body: { participantId: { $ne: null } } })).statusCode).toBe(400);

    // Meeting: title/agenda/cancellation reason encrypted; notification names the real user
    emitted.length = 0;
    const meeting = await call(meetings.createMeeting, {
      as: buyer,
      params: { conversationId },
      body: { title: 'Kickoff call', agenda: 'Scope and budget', scheduledDate: new Date(Date.now() + 86400000).toISOString(), duration: 30 }
    });
    expect(meeting.statusCode).toBe(201);
    expect(meeting.body.title).toBe('Kickoff call');
    const storedMeeting = await raw('meetings', meeting.body._id);
    expect(storedMeeting.title).toMatch(CIPHERTEXT);
    expect(storedMeeting.agenda).toMatch(CIPHERTEXT);
    const invite = await Notification.findOne({ recipient: seller2._id, type: 'meeting_invite' });
    expect(invite.message).toBe('Rahim Uddin invited you to: Kickoff call');

    const cancelled = await call(meetings.cancelMeeting, { as: buyer, params: { meetingId: meeting.body._id }, body: { reason: 'Client travelling' } });
    expect(cancelled.statusCode).toBe(200);
    expect(cancelled.body.cancellationReason).toBe('Client travelling');
    expect((await raw('meetings', meeting.body._id)).cancellationReason).toMatch(CIPHERTEXT);
  });
});

describe('Profiles', () => {
  test('profile edits are encrypted; public views never include email or phone', async () => {
    const res = await call(profile.updateSellerProfile, {
      as: seller,
      body: {
        bio: 'Node.js and React developer',
        phone: '+8801811111111',
        experience: [{ title: 'Senior Developer', company: 'Acme Ltd', description: 'Built payment systems', role: 'admin' }],
        education: [{ degree: 'BSc CSE', institute: 'BRAC University', year: 2020 }],
        wallet: { balance: 1e9 },
        role: 'admin'
      }
    });
    expect(res.statusCode).toBe(200);
    expect(res.body.user.role).toBe('seller');
    const stored = await raw('users', seller._id);
    expect(stored.profile.bio).toMatch(CIPHERTEXT);
    expect(stored.profile.phone).toMatch(CIPHERTEXT);
    expect(stored.profile.experience[0].title).toMatch(CIPHERTEXT);
    expect(stored.profile.education[0].institute).toMatch(CIPHERTEXT);
    expect(stored.wallet.balance).toBeLessThan(1e9);
    expect(stored.profile.experience[0].role).toBeUndefined();

    const pub = await call(profile.getPublicProfile, { params: { userId: String(seller._id) } });
    expect(pub.body.user.profile.bio).toBe('Node.js and React developer');
    expect(pub.body.user.profile.experience[0].company).toBe('Acme Ltd');
    expect(JSON.stringify(pub.body)).not.toMatch(/@example\.com|01811111111|01700000000/);

    const sellers = await call(profile.searchSellers, { query: { availability: { $ne: null }, limit: '500' } });
    expect(sellers.statusCode).toBe(200);
    expect(sellers.body.sellers.length).toBeGreaterThan(0);
    expect(JSON.stringify(sellers.body)).not.toMatch(/@example\.com|0181|0170/);

    const followers = await call(profile.getFollowers, { params: { userId: String(seller._id) } });
    expect(followers.statusCode).toBe(200);
  });

  test('reports are encrypted and not shown to the reported user', async () => {
    const res = await call(profile.reportUser, {
      as: buyer, body: { targetUserId: String(seller2._id), reason: 'Asked to pay outside the platform' }
    });
    expect(res.statusCode).toBe(200);
    const stored = await raw('users', seller2._id);
    expect(stored.reportedBy[0].reason).toMatch(CIPHERTEXT);

    const own = await call(profile.getProfile, { as: seller2 });
    expect(own.body.user.email).toBe('nadia@example.com'); // own email is fine
    expect(own.body.user.reportedBy).toBeUndefined();
    expect(own.body.user.password).toBeUndefined();
  });
});

describe('Search (blind-index tokens)', () => {
  test('users by name word or exact email; email never returned', async () => {
    const byName = await call(search.globalSearch, { query: { q: 'rahim', type: 'users' } });
    expect(byName.statusCode).toBe(200);
    expect(byName.body.results.users.map((u) => u.name)).toContain('Rahim Uddin');
    expect(JSON.stringify(byName.body)).not.toMatch(EMAILS);

    const byEmail = await call(search.globalSearch, { query: { q: 'Rahim@Example.com', type: 'users' } });
    expect(byEmail.body.results.users.map((u) => u.name)).toEqual(['Rahim Uddin']);
    // The searcher's own query is echoed back; the results must not carry the email.
    expect(JSON.stringify(byEmail.body.results)).not.toMatch(/rahim@example\.com/i);

    // Whole words only: a prefix of an encrypted name does not match.
    const prefix = await call(search.globalSearch, { query: { q: 'Rahi', type: 'users' } });
    expect(prefix.body.results.users).toHaveLength(0);
  });

  test('jobs, gigs and posts by a word of their encrypted text', async () => {
    const jobsRes = await call(search.globalSearch, { query: { q: 'Dashboard' } });
    expect(jobsRes.body.results.jobs.map((j) => j.title)).toContain('Build a React dashboard');
    expect(jobsRes.body.results.jobs[0].interests).toBeUndefined();
    expect(jobsRes.body.results.jobs[0].postedBy.name).toBe('Rahim Uddin');

    const gigsRes = await call(search.globalSearch, { query: { q: 'logo' } });
    expect(gigsRes.body.results.gigs.map((g) => g.title)).toContain('Professional logo design');
    expect(gigsRes.body.results.gigs[0].seller.name).toBe('Karim Hasan');

    const postsRes = await call(search.globalSearch, { query: { q: 'copywriter remote' } });
    expect(postsRes.body.results.posts.map((p) => p.body)).toContain('Looking for a Bangla copywriter (remote)');

    const all = JSON.stringify([jobsRes.body, gigsRes.body, postsRes.body]);
    expect(all).not.toMatch(/kk1\./);
    expect(all).not.toMatch(EMAILS);

    const suggestions = await call(search.searchSuggestions, { query: { q: 'karim' } });
    expect(suggestions.body.suggestions.users.map((u) => u.name)).toContain('Karim Hasan');
  });

  test('operator objects in the query are rejected', async () => {
    const res = await call(search.globalSearch, { query: { q: { $ne: null } } });
    expect(res.statusCode).toBe(400);
  });
});
