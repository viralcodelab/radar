import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import { root } from './config.mjs';
export function databasePath() {
  const volume=process.env.RAILWAY_VOLUME_MOUNT_PATH;
  if(process.env.RAILWAY_PROJECT_ID && !volume && process.env.ALLOW_EPHEMERAL_DB!=='1') {
    throw new Error('Railway Volume не подключён. Добавь Volume к сервису и перезапусти.');
  }
  const directory=path.resolve(root,volume || process.env.DATA_DIR || '.');
  fs.mkdirSync(directory,{recursive:true});
  return path.join(directory,'leads.sqlite');
}
export function openDB(file = databasePath()) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY, source_id TEXT UNIQUE NOT NULL, hash TEXT UNIQUE NOT NULL,
      payload TEXT NOT NULL, published TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
      assessment TEXT, retry_at INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);
  return {
    add(post, hash) {
      return db.prepare('INSERT OR IGNORE INTO posts(source_id,hash,payload,published) VALUES(?,?,?,?)')
        .run(post.id, hash, JSON.stringify(post), post.date).changes > 0;
    },
    pending() { return db.prepare("SELECT * FROM posts WHERE status IN ('pending','accepted') AND retry_at<=? ORDER BY published DESC LIMIT 1").get(Date.now()); },
    update(id, status, assessment = null) {
      db.prepare('UPDATE posts SET status=?,assessment=? WHERE id=?').run(status, assessment ? JSON.stringify(assessment) : null, id);
    },
    defer(id, ms) { db.prepare('UPDATE posts SET retry_at=?,attempts=attempts+1 WHERE id=?').run(Date.now()+ms,id); },
    get(id) { return db.prepare('SELECT * FROM posts WHERE id=?').get(id); },
    latest() { return db.prepare("SELECT * FROM posts WHERE status IN ('sent','accepted','stored') ORDER BY published DESC LIMIT 5").all(); },
    feed() { return db.prepare("SELECT * FROM posts WHERE status IN ('sent','accepted','stored') ORDER BY published DESC LIMIT 100").all(); },
    needingContact() { return db.prepare(`SELECT * FROM posts WHERE id IN (SELECT id FROM posts WHERE status IN ('sent','stored') ORDER BY published DESC LIMIT 100) AND assessment IS NOT NULL AND json_extract(assessment,'$.contact_type') IS NULL AND retry_at<=? ORDER BY published DESC LIMIT 1`).get(Date.now()); },
    excludeSource(name) { db.prepare("UPDATE posts SET status='excluded' WHERE lower(source_id) LIKE ?").run(name.toLowerCase()+'/%'); },
    counts() { return db.prepare('SELECT status,COUNT(*) AS n FROM posts GROUP BY status').all(); },
    meta(key, fallback = '') { return db.prepare('SELECT value FROM meta WHERE key=?').get(key)?.value ?? fallback; },
    set(key, value) { db.prepare('INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key,String(value)); },
    close() { db.close(); }
  };
}
