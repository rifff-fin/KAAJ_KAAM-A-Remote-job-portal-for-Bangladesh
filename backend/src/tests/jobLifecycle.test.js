/**
 * A job follows its hired freelancer's order:
 *   open -> in-progress (hired) -> completed (delivered, accepted, both reviewed),
 * and back to open only if that freelancer's order is cancelled.
 * Controllers are called directly with mock req/res objects.
 */
jest.mock('../../services/emailService', () => ({ sendEmail: jest.fn().mockResolvedValue(true) }));
jest.mock('../../config/cloudinary', () => ({ uploader: { upload: jest.fn(), destroy: jest.fn() } }));

const cloudinary = require('../../config/cloudinary');
const { startTestEnv, stopTestEnv } = require('./helpers/testEnv');

let User; let Job; let Order;
let jobs; let orders; let reviews;
let buyer; let seller; let other;

async function call(handler, { as, params = {}, body = {}, files }) {
  const res = { statusCode: 200, body: undefined };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (data) => { res.body = JSON.parse(JSON.stringify(data)); return res; };
  await handler({ user: { id: String(as._id), role: as.role }, params, query: {}, body, files, app: { get: () => undefined } }, res);
  return res;
}

const newUser = (name, email, role) => User.create({
  name, email, role, password: 'pbkdf2_sha256$2000$c2FsdA$aGFzaA', profile: { name }
});

/** A job with applications from both freelancers, where `seller` has been hired. */
async function hiredJob() {
  const created = await call(jobs.createJob, {
    as: buyer, body: { title: 'Shop website', description: 'Online shop', budget: '500', deadline: '2030-01-01', category: 'web' }
  });
  const id = created.body.job._id;
  for (const applicant of [seller, other]) {
    const applied = await call(jobs.showInterest, {
      as: applicant, params: { id }, body: { message: 'I can do it', proposedBudget: 450, deliveryDays: 7 }
    });
    expect(applied.statusCode).toBe(200);
  }
  const hired = await call(jobs.acceptApplication, { as: buyer, params: { id }, body: { freelancerId: String(seller._id) } });
  expect(hired.statusCode).toBe(200);
  return { id, orderId: hired.body.order._id };
}

beforeAll(async () => {
  await startTestEnv();
  User = require('../../models/User');
  Job = require('../../models/Job');
  Order = require('../../models/Order');
  jobs = require('../../controllers/jobController');
  orders = require('../../controllers/orderController');
  reviews = require('../../controllers/reviewController');
  buyer = await newUser('Rahim Uddin', 'rahim@example.com', 'buyer');
  seller = await newUser('Karim Hasan', 'karim@example.com', 'seller');
  other = await newUser('Nadia Islam', 'nadia@example.com', 'seller');
});

afterAll(stopTestEnv);

test('hiring takes the job off the open list and records the freelancer', async () => {
  const { id } = await hiredJob();
  const job = await Job.findById(id);
  expect(job.status).toBe('in-progress');
  expect(String(job.hiredFreelancer)).toBe(String(seller._id));

  const second = await call(jobs.acceptApplication, { as: buyer, params: { id }, body: { freelancerId: String(other._id) } });
  expect(second.statusCode).toBe(400);
});

test.each(['cancelOrder', 'updateOrderStatus'])('%s: only the hired freelancer\'s order re-opens the job', async (handler) => {
  const { id, orderId } = await hiredJob();
  const otherOrder = await Order.findOne({ job: id, seller: other._id });

  await call(orders[handler], { as: other, params: { orderId: String(otherOrder._id) }, body: { status: 'cancelled' } });
  expect((await Order.findById(otherOrder._id)).status).toBe('cancelled');
  expect((await Job.findById(id)).status).toBe('in-progress');

  await call(orders[handler], { as: buyer, params: { orderId }, body: { status: 'cancelled' } });
  const job = await Job.findById(id);
  expect(job.status).toBe('open');
  expect(job.hiredFreelancer).toBeNull();
});

test('deliver, reject, redeliver, accept and both reviews complete the order, the job and the payout', async () => {
  const { id, orderId } = await hiredJob();
  const params = { orderId };

  // Delivery is refused until the order is paid.
  expect((await call(orders.deliverOrder, { as: seller, params, body: { description: 'Done' } })).statusCode).toBe(400);
  await Order.updateOne({ _id: orderId }, { $set: { status: 'in_progress', paymentStatus: 'completed', sellerAmount: 405 } });

  expect((await call(orders.deliverOrder, { as: buyer, params, body: { description: 'Done' } })).statusCode).toBe(403);
  const delivered = await call(orders.deliverOrder, { as: seller, params, body: { description: 'First version', link: 'https://example.com' } });
  expect(delivered.body.order.status).toBe('delivered');

  const rejected = await call(orders.rejectDelivery, { as: buyer, params, body: { reason: 'Logo is missing', redeliveryDays: 3 } });
  expect(rejected.body.order.status).toBe('in_progress');
  // If a file can't be uploaded the order is not marked delivered; otherwise its URL is stored.
  const files = [{ path: 'no-such-dir/work.docx', originalname: 'work.docx', mimetype: 'application/msword' }];
  cloudinary.uploader.upload.mockRejectedValueOnce(new Error('offline'));
  expect((await call(orders.deliverOrder, { as: seller, params, body: { description: 'Logo added' }, files })).statusCode).toBe(502);
  expect((await Order.findById(orderId)).status).toBe('in_progress');
  cloudinary.uploader.upload.mockResolvedValueOnce({ secure_url: 'https://files.example/work.docx' });
  await call(orders.deliverOrder, { as: seller, params, body: { description: 'Logo added' }, files });
  expect((await Order.findById(orderId)).delivery.files).toEqual(['https://files.example/work.docx']);

  const accepted = await call(orders.acceptDelivery, { as: buyer, params });
  expect(accepted.body.order.delivery.status).toBe('accepted');
  expect((await Job.findById(id)).status).toBe('in-progress');

  const before = (await User.findById(seller._id)).wallet.balance;
  const review = (as) => call(reviews.createReview, {
    as, body: { orderId, rating: 5, comment: 'Great to work with', categories: {} }
  });
  expect((await review(buyer)).statusCode).toBeLessThan(300);
  expect((await Order.findById(orderId)).status).toBe('delivered');
  expect((await review(seller)).statusCode).toBeLessThan(300);

  expect((await Order.findById(orderId)).status).toBe('completed');
  expect((await Job.findById(id)).status).toBe('completed');
  expect((await User.findById(seller._id)).wallet.balance - before).toBe(405);
});
