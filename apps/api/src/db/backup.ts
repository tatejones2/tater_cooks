/**
 * Online SQLite backup: writes a consistent snapshot (VACUUM INTO) next to the database, safe to run
 * while the server is up. Usage: npm run db:backup [-- /path/to/output.db]
 */
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { loadConfig } from '../config';

const config = loadConfig({ ...process.env, AUTH_MODE: process.env.AUTH_MODE || 'none', HOST: '127.0.0.1' });
const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
const target = process.argv[2] ?? join(dirname(config.databasePath), 'backups', `mise-${stamp}.db`);
mkdirSync(dirname(target), { recursive: true });
const db = new DatabaseSync(config.databasePath, { readOnly: true });
db.prepare('VACUUM INTO ?').run(target);
db.close();
console.log(`Backed up ${config.databasePath} → ${target}`);
