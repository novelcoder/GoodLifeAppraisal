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

Appwrite deploys this function from git: merging a change under `contact-function/` into `main` builds and activates a new deployment. Other changes to the site don't redeploy it.

- Repository: `novelcoder/GoodLifeAppraisal`, branch `main`, root directory `contact-function`
- Watched paths: `contact-function/**`

Run the tests before opening a PR:

```bash
cd contact-function
npm test
```

To deploy by hand (for example to try a change before merging):

```bash
cd contact-function
appwrite functions create-deployment --function-id goodlife-contact-form --code . --activate true --entrypoint src/main.js
```

The next merge to `main` replaces a hand deployment.

Browser origins allowed to call it are listed in `ALLOWED_ORIGINS` in `src/main.js`.
