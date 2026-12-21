import { createHash, randomBytes } from 'node:crypto';
export const fixturePinHash = 'a'.repeat(64);
export const tokenHash = token => createHash('sha256').update(token).digest('hex');

// Existing test scenarios that model an authenticated member using messages
// explicitly obtain a grant via the same server-only DB action as the app.
export async function fixtureVaultHeader(sql, userId, sessionId) {
  if (!(await sql("SELECT to_regclass('pebble_private.secret_message_pin') AS present"))[0].present) return '{}';
  const [status] = await sql("SELECT secret_message_vault_action($1,$2,'status') AS result", [userId, sessionId]);
  if (status.result.status !== 'ok') return '{}';
  const token = randomBytes(32).toString('hex');
  const [grant] = await sql('SELECT secret_message_vault_action($1,$2,$3,$4,$5,$6) AS result',
    [userId, sessionId, status.result.enrolled ? 'unlock' : 'setup', fixturePinHash, fixturePinHash, tokenHash(token)]);
  if (grant.result.status !== 'ok') throw new Error(`Could not unlock fixture vault: ${grant.result.status}`);
  return JSON.stringify({ 'x-vault-token': token });
}
