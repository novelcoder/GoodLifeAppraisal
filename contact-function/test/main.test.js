import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../src/main.js';
import { validateSubmission } from '../src/validate.js';
import { createMailer } from '../src/services.js';

const ORIGIN = 'https://goodlifeappraisal.com';

function fakeContext(body, { method = 'POST', origin = ORIGIN, ip = '203.0.113.9' } = {}) {
  const logs = [];
  const errors = [];
  return {
    logs,
    errors,
    ctx: {
      req: {
        method,
        headers: { origin, 'x-forwarded-for': ip, 'x-appwrite-key': 'dynamic-key' },
        body,
      },
      res: { json: (payload, status = 200, headers = {}) => ({ payload, status, headers }) },
      log: (m) => logs.push(m),
      error: (m) => errors.push(m),
    },
  };
}

function fakeStore({ count = 0, saveFails = false } = {}) {
  const saved = [];
  const statuses = [];
  return {
    saved,
    statuses,
    async countSince() {
      return count;
    },
    async save(data) {
      if (saveFails) throw new Error('save status 500');
      saved.push(data);
      return 'row1';
    },
    async setEmailStatus(id, status) {
      statuses.push([id, status]);
    },
  };
}

function fakeMailer({ configured = true, fails = false } = {}) {
  const sent = [];
  return {
    sent,
    configured,
    async send(message) {
      if (fails) throw new Error('apps script status 500');
      sent.push(message);
    },
  };
}

function handlerWith(store, mailer) {
  return createHandler({ createStore: () => store, createMailerImpl: () => mailer });
}

const phoneMessage = { name: 'Pat Doe', method: 'phone', phone: '(402) 555-0100', message: 'Need an appraisal.' };
const emailMessage = { name: 'Pat Doe', method: 'email', email: 'pat@example.com', message: 'Hello' };

test('saves and emails a valid message', async () => {
  const store = fakeStore();
  const mailer = fakeMailer();
  const { ctx } = fakeContext(phoneMessage);
  const out = await handlerWith(store, mailer)(ctx);
  assert.equal(out.status, 200);
  assert.deepEqual(out.payload, { ok: true, emailed: true, saved: true });
  assert.equal(store.saved[0].email_status, 'pending');
  assert.equal(store.saved[0].sender_hash.length, 32);
  assert.ok(!JSON.stringify(store.saved[0]).includes('203.0.113.9'), 'IP is not stored');
  assert.deepEqual(store.statuses, [['row1', 'sent']]);
  assert.equal(mailer.sent[0].phone, '(402) 555-0100');
  assert.equal(out.headers['Access-Control-Allow-Origin'], ORIGIN);
});

test('still succeeds when the email fails but the message was saved', async () => {
  const store = fakeStore();
  const { ctx, errors } = fakeContext(emailMessage);
  const out = await handlerWith(store, fakeMailer({ fails: true }))(ctx);
  assert.equal(out.status, 200);
  assert.equal(out.payload.emailed, false);
  assert.deepEqual(store.statuses, [['row1', 'failed']]);
  assert.ok(errors.some((e) => e.startsWith('Email was not sent')));
});

test('saves without emailing when the Apps Script is not set up yet', async () => {
  const store = fakeStore();
  const mailer = fakeMailer({ configured: false });
  const out = await handlerWith(store, mailer)(fakeContext(phoneMessage).ctx);
  assert.equal(out.status, 200);
  assert.equal(store.saved[0].email_status, 'not_configured');
  assert.equal(mailer.sent.length, 0);
});

test('succeeds when the save fails but the email went out', async () => {
  const mailer = fakeMailer();
  const out = await handlerWith(fakeStore({ saveFails: true }), mailer)(fakeContext(phoneMessage).ctx);
  assert.equal(out.status, 200);
  assert.deepEqual(out.payload, { ok: true, emailed: true, saved: false });
});

test('fails when neither the save nor the email worked', async () => {
  const out = await handlerWith(fakeStore({ saveFails: true }), fakeMailer({ fails: true }))(
    fakeContext(phoneMessage).ctx,
  );
  assert.equal(out.status, 502);
  assert.equal(out.payload.code, 'send_failed');
});

test('ignores a filled honeypot without saving or sending', async () => {
  const store = fakeStore();
  const mailer = fakeMailer();
  const out = await handlerWith(store, mailer)(fakeContext({ ...phoneMessage, website: 'spam.example' }).ctx);
  assert.equal(out.status, 200);
  assert.equal(store.saved.length, 0);
  assert.equal(mailer.sent.length, 0);
});

test('refuses a sender over the rate limit', async () => {
  const store = fakeStore({ count: 5 });
  const out = await handlerWith(store, fakeMailer())(fakeContext(phoneMessage).ctx);
  assert.equal(out.status, 429);
  assert.equal(store.saved.length, 0);
});

test('answers CORS preflight and leaves unknown origins out', async () => {
  const handler = handlerWith(fakeStore(), fakeMailer());
  const pre = await handler(fakeContext(null, { method: 'OPTIONS' }).ctx);
  assert.equal(pre.status, 200);
  assert.equal(pre.headers['Access-Control-Allow-Origin'], ORIGIN);
  const other = await handler(fakeContext(phoneMessage, { origin: 'https://evil.example' }).ctx);
  assert.equal(other.headers['Access-Control-Allow-Origin'], undefined);
});

test('rejects GET', async () => {
  const out = await handlerWith(fakeStore(), fakeMailer())(fakeContext(null, { method: 'GET' }).ctx);
  assert.equal(out.status, 405);
});

test('validation: phone needed for phone, email needed for email', () => {
  assert.equal(validateSubmission({ ...phoneMessage, phone: '' }).code, 'phone_required');
  assert.equal(validateSubmission({ ...emailMessage, email: 'nope' }).code, 'email_required');
  assert.equal(validateSubmission({ ...phoneMessage, name: '  ' }).code, 'name_required');
  assert.equal(validateSubmission({ ...phoneMessage, message: '' }).code, 'message_required');
  assert.equal(validateSubmission(null).code, 'bad_request');
  assert.equal(validateSubmission({ ...phoneMessage, message: 'x'.repeat(9000) }).data.message.length, 5000);
});

test('mailer sends the shared code and requires ok from the script', async () => {
  const calls = [];
  const okFetch = async (url, init) => {
    calls.push([url, JSON.parse(init.body)]);
    return { ok: true, json: async () => ({ ok: true }) };
  };
  const mailer = createMailer({ url: 'https://script.example/exec', sharedCode: 'abc', fetchImpl: okFetch });
  assert.equal(mailer.configured, true);
  await mailer.send({ name: 'Pat' });
  assert.equal(calls[0][1].code, 'abc');

  const noFetch = async () => ({ ok: true, json: async () => ({ ok: false, error: 'not allowed' }) });
  const bad = createMailer({ url: 'https://script.example/exec', sharedCode: 'wrong', fetchImpl: noFetch });
  await assert.rejects(bad.send({ name: 'Pat' }), /not allowed/);

  assert.equal(createMailer({ url: '', sharedCode: 'abc' }).configured, false);
});
