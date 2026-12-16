import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { openDatabase } from './database.js';
import { MODELS, chat, installedModels } from './ollama.js';
import { transcribe, voiceReady } from './voice.js';

const PORT = Number(process.env.KHARCHA_PORT || 4747);
const DATA = process.env.KHARCHA_DATA || join(homedir(), '.local/share/kharcha');
const PUBLIC = join(import.meta.dirname, '../public') + sep;
const LOCAL_HOST = /^(localhost|127\.0\.0\.1):\d+$/;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
};

await mkdir(DATA, { recursive: true });
const database = openDatabase(join(DATA, 'kharcha.db'));

const fail = (status, message) => Object.assign(new Error(message), { status });

async function readBody(request, limit) {
  const parts = [];
  let size = 0;
  for await (const part of request) {
    size += part.length;
    if (size > limit) throw fail(413, 'Too big');
    parts.push(part);
  }
  return Buffer.concat(parts);
}

const ROUTES = {
  'GET /api/load': () => database.load(),

  'GET /api/chat': (_, url) => ({ html: database.chatHtml(url.searchParams.get('id')) }),

  async 'POST /api/save'(request) {
    database.save(JSON.parse(await readBody(request, 50e6)));
    return { ok: true };
  },

  async 'GET /api/status'() {
    const installed = await installedModels().catch(() => null);
    const ready = Object.entries(MODELS).map(([role, name]) => [role, !!installed?.includes(name)]);
    return { ollama: !!installed, ...Object.fromEntries(ready), voice: await voiceReady, models: MODELS };
  },

  async 'POST /api/ai'(request) {
    const { model, messages, format } = JSON.parse(await readBody(request, 25e6));
    if (!MODELS[model] || !Array.isArray(messages)) throw fail(400, 'Bad request');
    return { content: await chat({ model: MODELS[model], messages, format }) };
  },

  async 'POST /api/voice'(request) {
    return { text: await transcribe(await readBody(request, 25e6)) };
  },
};

function sendJson(response, status, body) {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
}

async function sendFile(response, pathname) {
  const file = normalize(join(PUBLIC, pathname === '/' ? 'index.html' : decodeURIComponent(pathname)));
  if (!file.startsWith(PUBLIC)) throw fail(403, 'Not allowed');
  const data = await readFile(file).catch(() => {
    throw fail(404, 'Not found');
  });
  const type = TYPES[extname(file)] || 'application/octet-stream';
  response.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache' });
  response.end(data);
}

// only pages served from this laptop may talk to the api
function checkLocal({ method, headers }) {
  const origin = headers.origin?.replace(/^http:\/\//, '');
  if (!LOCAL_HOST.test(headers.host || '')) throw fail(403, 'Local only');
  if (method === 'POST' && origin && !LOCAL_HOST.test(origin)) throw fail(403, 'Local only');
}

const server = createServer(async (request, response) => {
  try {
    checkLocal(request);
    const url = new URL(request.url, 'http://localhost');
    if (!url.pathname.startsWith('/api/')) return await sendFile(response, url.pathname);
    const route = ROUTES[`${request.method} ${url.pathname}`];
    if (!route) throw fail(404, 'Not found');
    sendJson(response, 200, await route(request, url));
  } catch (e) {
    if (!e.status) console.error(request.url, e.message);
    sendJson(response, e.status || 500, { error: e.message });
  }
});

server.listen(PORT, '127.0.0.1', () =>
  console.log(`Kharcha is at http://localhost:${PORT}, data in ${DATA}`),
);
