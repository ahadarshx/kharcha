import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS meta (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS tx (id INTEGER PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS chats (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, at TEXT NOT NULL, html TEXT NOT NULL DEFAULT ''
  );`;

export function openDatabase(path) {
  const db = new DatabaseSync(path);
  db.exec(SCHEMA);
  const query = {
    meta: db.prepare('SELECT data FROM meta WHERE id = 1'),
    entries: db.prepare('SELECT data FROM tx ORDER BY id'),
    chats: db.prepare('SELECT id, title, at FROM chats ORDER BY at DESC'),
    chat: db.prepare('SELECT html FROM chats WHERE id = ?'),
    setMeta: db.prepare(
      'INSERT INTO meta (id, data) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET data = excluded.data',
    ),
    setEntry: db.prepare(
      'INSERT INTO tx (id, data) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET data = excluded.data',
    ),
    setChat: db.prepare(
      `INSERT INTO chats (id, title, at, html) VALUES (?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET title = excluded.title, at = excluded.at, html = excluded.html`,
    ),
    deleteEntry: db.prepare('DELETE FROM tx WHERE id = ?'),
    deleteChat: db.prepare('DELETE FROM chats WHERE id = ?'),
  };

  return {
    load: () => ({
      meta: JSON.parse(query.meta.get()?.data || 'null'),
      tx: query.entries.all().map((row) => JSON.parse(row.data)),
      chats: query.chats.all(),
    }),

    chatHtml: (id) => query.chat.get(id)?.html ?? '',

    // all or nothing, so a failed save never leaves half a change behind
    save({ meta, put = [], del = [], chats = [], delChats = [] }) {
      db.exec('BEGIN');
      try {
        if (meta) query.setMeta.run(JSON.stringify(meta));
        for (const entry of put) {
          if (!Number.isInteger(entry.id)) throw new Error('Bad id');
          query.setEntry.run(entry.id, JSON.stringify(entry));
        }
        for (const id of del) query.deleteEntry.run(id);
        for (const c of chats)
          query.setChat.run(String(c.id), String(c.title), String(c.at), String(c.html ?? ''));
        for (const id of delChats) query.deleteChat.run(String(id));
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
}
