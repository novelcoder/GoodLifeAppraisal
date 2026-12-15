import { createHash } from 'node:crypto';
import { validateSubmission } from './validate.js';
import { createMailer, createMessageStore } from './services.js';

// Pages allowed to call this function from a browser. localhost is the
// project's preview server (.claude/launch.json).
export const ALLOWED_ORIGINS = new Set([
  'https://goodlifeappraisal.com',
  'https://www.goodlifeappraisal.com',
  'http://localhost:4173',
]);

// More than this many messages from one sender in the window are refused.
const RATE_LIMIT = { max: 5, windowMs: 10 * 60 * 1000 };

const GENERIC_ERROR =
  "Sorry, your message didn't send. Please try again in a few minutes.";

function corsHeaders(origin) {
  return {
    ...(ALLOWED_ORIGINS.has(origin) ? { 'Access-Control-Allow-Origin': origin } : {}),
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
}

function headerValue(headers, name) {
  if (!headers) return undefined;
  return headers[name] ?? headers[name.toLowerCase()];
}

function parseBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  try {
    return JSON.parse(req.bodyText ?? req.body ?? '');
  } catch {
    return null;
  }
}

// One-way fingerprint of the sender's IP, used only for rate limiting, so the
// table never holds the IP itself.
function senderHash(req, salt) {
  const forwarded = String(headerValue(req.headers, 'x-forwarded-for') || '');
  const ip = forwarded.split(',')[0].trim() || 'unknown';
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 32);
}

export function createHandler({
  createStore = createMessageStore,
  createMailerImpl = createMailer,
  now = () => Date.now(),
} = {}) {
  return async function contactForm({ req, res, log, error }) {
    const cors = corsHeaders(headerValue(req.headers, 'origin'));
    const reply = (status, body) => res.json(body, status, cors);
    const method = (req.method || '').toUpperCase();

    if (method === 'OPTIONS') return reply(200, {});
    if (method !== 'POST') return reply(405, { ok: false, code: 'method_not_allowed', error: GENERIC_ERROR });

    const body = parseBody(req);

    // Hidden "website" field: people never see it, bots fill it in. Pretend it
    // worked so the bot moves on.
    if (body && String(body.website ?? '').trim()) {
      log('Honeypot filled; submission ignored.');
      return reply(200, { ok: true });
    }

    const checked = validateSubmission(body);
    if (!checked.ok) return reply(400, { ok: false, code: checked.code, error: checked.error });
    const data = checked.data;

    const sharedCode = process.env.SHARED_CODE || '';
    const store = createStore({
      endpoint: process.env.APPWRITE_FUNCTION_API_ENDPOINT,
      projectId: process.env.APPWRITE_FUNCTION_PROJECT_ID,
      apiKey: headerValue(req.headers, 'x-appwrite-key'),
    });
    const mailer = createMailerImpl({ url: process.env.APPS_SCRIPT_URL, sharedCode });
    const sender = senderHash(req, sharedCode || process.env.APPWRITE_FUNCTION_PROJECT_ID || '');

    try {
      const since = new Date(now() - RATE_LIMIT.windowMs).toISOString();
      if ((await store.countSince(sender, since)) >= RATE_LIMIT.max) {
        return reply(429, {
          ok: false,
          code: 'too_many',
          error: "We've received several messages from you just now. Please wait a few minutes and try again.",
        });
      }
    } catch (cause) {
      error(`Rate-limit check skipped: ${cause.message}`);
    }

    // Save first so the message is kept even if the email fails.
    let rowId = null;
    try {
      rowId = await store.save({
        ...data,
        sender_hash: sender,
        email_status: mailer.configured ? 'pending' : 'not_configured',
      });
    } catch (cause) {
      error(`Message was not saved: ${cause.message}`);
    }

    let emailed = false;
    if (mailer.configured) {
      try {
        await mailer.send(data);
        emailed = true;
      } catch (cause) {
        error(`Email was not sent: ${cause.message}`);
      }
      if (rowId) {
        await store.setEmailStatus(rowId, emailed ? 'sent' : 'failed').catch((cause) => {
          error(`Email status not recorded: ${cause.message}`);
        });
      }
    } else {
      error('APPS_SCRIPT_URL or SHARED_CODE is not set; message saved but not emailed.');
    }

    if (!emailed && !rowId) {
      return reply(502, { ok: false, code: 'send_failed', error: GENERIC_ERROR });
    }
    return reply(200, { ok: true, emailed, saved: Boolean(rowId) });
  };
}

export default createHandler();
