// The two outside calls the function makes: the Appwrite table that keeps every
// message, and Emma's Google Apps Script that emails it to info@.

export const DATABASE_ID = 'goodlife';
export const TABLE_ID = 'contact_messages';

export function createMessageStore({ endpoint, projectId, apiKey, fetchImpl = fetch }) {
  const headers = {
    'Content-Type': 'application/json',
    'X-Appwrite-Project': projectId,
    'X-Appwrite-Key': apiKey,
  };
  const rowsUrl = `${endpoint}/tablesdb/${DATABASE_ID}/tables/${TABLE_ID}/rows`;

  return {
    // Messages from this sender (hashed IP) since the given time.
    async countSince(senderHash, sinceIso) {
      const queries = [
        { method: 'equal', attribute: 'sender_hash', values: [senderHash] },
        { method: 'greaterThan', attribute: '$createdAt', values: [sinceIso] },
        { method: 'limit', values: [1] },
      ];
      const search = queries
        .map((query) => `queries[]=${encodeURIComponent(JSON.stringify(query))}`)
        .join('&');
      const response = await fetchImpl(`${rowsUrl}?${search}`, { headers });
      if (!response.ok) throw new Error(`count status ${response.status}`);
      const result = await response.json();
      return Number(result?.total) || 0;
    },

    async save(data) {
      const response = await fetchImpl(rowsUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({ rowId: 'unique()', data }),
      });
      if (!response.ok) throw new Error(`save status ${response.status}`);
      const row = await response.json();
      return row.$id;
    },

    async setEmailStatus(rowId, emailStatus) {
      const response = await fetchImpl(`${rowsUrl}/${rowId}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ data: { email_status: emailStatus } }),
      });
      if (!response.ok) throw new Error(`status update ${response.status}`);
    },
  };
}

// Posts the message to the Apps Script web app. Google answers a web app POST
// with a redirect to the result, which fetch follows.
export function createMailer({ url, sharedCode, fetchImpl = fetch, timeoutMs = 10000 }) {
  return {
    configured: Boolean(url && sharedCode),

    async send(message) {
      const response = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...message, code: sharedCode }),
        redirect: 'follow',
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) throw new Error(`apps script status ${response.status}`);
      const result = await response.json().catch(() => null);
      if (!result?.ok) throw new Error(`apps script said ${result?.error || 'no'}`);
    },
  };
}
