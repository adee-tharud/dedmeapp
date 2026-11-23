// Local-only stand-in for the existing POST /emails integration.
// Contract: https://resend.com/docs/api-reference/emails/send-email
// Idempotency: https://resend.com/docs/dashboard/emails/idempotency-keys
const http = require('http');
const { randomUUID } = require('crypto');

async function handleRequest(req, res) {
  const send = (status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  const state = await pm.state.get('resend-delivery.requests') || [];
  const emails = await pm.state.get('resend-delivery.emails') || {};
  if (req.method === 'POST' && req.url === '/__test/reset') {
    await pm.state.set('resend-delivery.requests', []);
    await pm.state.set('resend-delivery.emails', {});
    return send(200, { reset: true });
  }
  if (req.method === 'GET' && req.url === '/__test/emails') return send(200, { emails: Object.values(emails).map(e => JSON.parse(e.body)) });
  if (req.method === 'GET' && req.url === '/__test/stats') {
    return send(200, { requests: state, uniqueEmails: Object.keys(emails).length });
  }
  if (req.method !== 'POST' || req.url !== '/emails') return send(501, { message: 'Endpoint not modeled' });
  const body = req.body;
  const key = req.headers['idempotency-key'];
  if (!body?.from || !body?.to?.length || !body?.subject || (!body?.html && !body?.text) || !key) {
    return send(422, { name: 'validation_error', message: 'Missing send-email fields or test idempotency key' });
  }
  const failure = req.headers['x-test-provider-failure'] === 'true';
  state.push({ key, failure });
  await pm.state.set('resend-delivery.requests', state);
  if (failure) return send(500, { name: 'application_error', message: 'Synthetic provider failure' });
  if (emails[key] && emails[key].body !== JSON.stringify(body)) {
    return send(409, { name: 'invalid_idempotent_request', message: 'Payload changed for this key' });
  }
  emails[key] ||= { id: randomUUID(), body: JSON.stringify(body) };
  await pm.state.set('resend-delivery.emails', emails);
  return send(200, { id: emails[key].id });
}

// pm.state updates replace whole values. Serialize the mock's read/modify/write
// operations so two simultaneous sends cannot overwrite each other's records.
let pending = Promise.resolve();
http.createServer((req, res) => {
  pending = pending.then(() => handleRequest(req, res)).catch(() => {
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ message: 'Local Resend mock failed' }));
  });
}).listen(process.env.PORT || 4500, '127.0.0.1');
