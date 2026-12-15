// Checks and tidies one contact-form submission. Field limits match what the
// Appwrite table and Emma's Apps Script accept.

export const LIMITS = { name: 200, phone: 50, email: 200, message: 5000 };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function clean(value, max) {
  return String(value ?? '').trim().slice(0, max);
}

// Returns { ok: true, data } or { ok: false, code, error } with a message the
// visitor can act on.
export function validateSubmission(body) {
  if (!body || typeof body !== 'object') {
    return { ok: false, code: 'bad_request', error: 'Something went wrong. Please try again.' };
  }

  const method = body.method === 'email' ? 'email' : 'phone';
  const data = {
    name: clean(body.name, LIMITS.name),
    method,
    phone: clean(body.phone, LIMITS.phone),
    email: clean(body.email, LIMITS.email),
    message: clean(body.message, LIMITS.message),
  };

  if (!data.name) return { ok: false, code: 'name_required', error: 'Please enter your name.' };
  if (!data.message) return { ok: false, code: 'message_required', error: 'Please enter a message.' };

  if (method === 'phone') {
    if ((data.phone.match(/\d/g) || []).length < 7) {
      return { ok: false, code: 'phone_required', error: 'Please enter your phone number.' };
    }
  } else if (!EMAIL_PATTERN.test(data.email)) {
    return { ok: false, code: 'email_required', error: 'Please enter a valid email address.' };
  }

  return { ok: true, data };
}
