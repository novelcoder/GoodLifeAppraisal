# Contact form function

Appwrite function behind the form on `contact.html` (issue #28).

For each message it:

1. checks the fields (phone needed for Phone, a valid email for Email),
2. drops bots that fill the hidden `website` field,
3. refuses more than 5 messages in 10 minutes from one sender,
4. saves the message to the **Good Life Appraisal → Contact messages** table (`goodlife` / `contact_messages`),
5. posts it to Emma's Google Apps Script (issue #32), which emails info@goodlifeappraisal.com.

The site shows its thank-you only when the message was saved or emailed.

## Where it lives

- Appwrite project: Fickle Dragon (`6a0b4638002a71c2b8ec`)
- Function: `goodlife-contact-form`, runtime node-25, entrypoint `src/main.js`, no npm packages
- URL the form calls: `https://goodlife-contact-form.sfo.appwrite.run/`
- Scopes: `rows.read`, `rows.write` (it uses the per-execution key Appwrite passes in `x-appwrite-key`)

## Settings (function environment variables)

| Variable | Value |
|---|---|
| `SHARED_CODE` | Secret. Must match `SHARED_CODE` in the Apps Script's Script properties. Never commit it. |
| `APPS_SCRIPT_URL` | The Apps Script web app URL ending in `/exec`. Until it's set, messages are saved with `email_status` = `not_configured`. |

## Deploy

```bash
cd contact-function
npm test
appwrite functions create-deployment --function-id goodlife-contact-form --code . --activate true --entrypoint src/main.js
```

Browser origins allowed to call it are listed in `ALLOWED_ORIGINS` in `src/main.js`.
