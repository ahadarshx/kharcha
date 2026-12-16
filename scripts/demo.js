// starts the app with made-up data in a temporary folder, so your own data is never touched
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../server/database.js';
import { sampleData } from './sample-data.js';

process.env.KHARCHA_DATA = await mkdtemp(join(tmpdir(), 'kharcha-demo-'));
process.env.KHARCHA_PORT ||= '4748';
openDatabase(join(process.env.KHARCHA_DATA, 'kharcha.db')).save(sampleData());
await import('../server/index.js');
