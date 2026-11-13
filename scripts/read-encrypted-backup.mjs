/** Reads backups created during security remediation. No plaintext file is written.
 * node scripts/read-encrypted-backup.mjs /absolute/backup-base --list
 * node scripts/read-encrypted-backup.mjs /absolute/backup-base --restore
 * --restore uses libpq PG* environment variables and an existing empty target DB.
 * PG_RESTORE may point to pg_restore when it is not on PATH.
 */
import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createDecipheriv, createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
const [base, mode] = process.argv.slice(2);
if (!base || !['--list', '--restore'].includes(mode)) throw new Error('Supply backup base and --list or --restore.');
const metadata = JSON.parse(await readFile(`${base}.json`, 'utf8'));
if (metadata.format !== 'pg_dump_custom_aes256gcm') throw new Error('Unsupported backup format.');
const key = await readFile(`${base}.key`);
const archivePath = `${base}.dump.enc`;
const hash = createHash('sha256');
for await (const chunk of createReadStream(archivePath)) hash.update(chunk);
if (hash.digest('hex') !== metadata.ciphertext_sha256) throw new Error('Backup checksum mismatch.');
// Authenticate the complete ciphertext before any restore mutation is allowed.
const authenticate = createDecipheriv('aes-256-gcm', key, Buffer.from(metadata.iv, 'hex'));
authenticate.setAuthTag(Buffer.from(metadata.tag, 'hex'));
for await (const chunk of createReadStream(archivePath)) authenticate.update(chunk);
authenticate.final();
const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(metadata.iv, 'hex'));
decipher.setAuthTag(Buffer.from(metadata.tag, 'hex'));
const args = mode === '--list' ? ['--list'] : ['--exit-on-error', '--single-transaction', '--no-owner', `--dbname=${process.env.PGDATABASE ?? 'postgres'}`];
const child = spawn(process.env.PG_RESTORE ?? 'pg_restore', args, { stdio: ['pipe', 'inherit', 'inherit'] });
const completion = new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', code => code === 0 ? resolve() : reject(new Error(`pg_restore exited ${code}`))); });
await Promise.all([pipeline(createReadStream(archivePath), decipher, child.stdin), completion]);
