const express = require('express');
const Database = require('better-sqlite3');
const crypto = require('crypto');
const path = require('path');

const app = express();
app.use(express.json());

// ─── DB SETUP (SQLite) ───────────────────────────────────────────────────────
const db = new Database(path.join(__dirname, 'urls.db'));

db.exec(`
  CREATE TABLE IF NOT EXISTS urls (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    short_code  TEXT NOT NULL UNIQUE,
    long_url    TEXT NOT NULL,
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
    hits        INTEGER DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_short_code ON urls(short_code);
`);

// ─── HASH FUNCTION ───────────────────────────────────────────────────────────
// MD5 the long URL → take first 7 chars of hex → ~268M combinations
function generateShortCode(longUrl) {
  const hash = crypto.createHash('md5').update(longUrl).digest('hex');
  return hash.slice(0, 7);
}

// ─── API 1: POST /shorten ─────────────────────────────────────────────────────
// Input:  { "long_url": "https://example.com/very/long/path" }
// Output: { "short_url": "http://localhost:3000/abc1234" }
app.post('/shorten', (req, res) => {
  const { long_url } = req.body;

  if (!long_url) {
    return res.status(400).json({ error: 'long_url is required' });
  }

  // Basic URL validation
  try { new URL(long_url); } catch {
    return res.status(400).json({ error: 'Invalid URL format' });
  }

  let short_code = generateShortCode(long_url);

  // Collision handling: if code exists but points to a different URL, append +1
  const existing = db.prepare('SELECT * FROM urls WHERE short_code = ?').get(short_code);
  if (existing) {
    if (existing.long_url === long_url) {
      // Same URL already shortened — return existing
      return res.json({
        short_url: `http://localhost:3000/${short_code}`,
        short_code,
        already_existed: true
      });
    }
    // Collision with different URL — rehash with a salt
    short_code = generateShortCode(long_url + Date.now());
  }

  db.prepare('INSERT INTO urls (short_code, long_url) VALUES (?, ?)').run(short_code, long_url);

  return res.status(201).json({
    short_url: `http://localhost:3000/${short_code}`,
    short_code,
    long_url
  });
});

// ─── API 2: GET /:shortCode ───────────────────────────────────────────────────
// Input:  short code in URL path
// Output: 302 redirect to long URL
app.get('/:shortCode', (req, res) => {
  const { shortCode } = req.params;

  const row = db.prepare('SELECT * FROM urls WHERE short_code = ?').get(shortCode);

  if (!row) {
    return res.status(404).json({ error: 'Short URL not found' });
  }

  // Increment hit counter
  db.prepare('UPDATE urls SET hits = hits + 1 WHERE short_code = ?').run(shortCode);

  return res.redirect(302, row.long_url);
});

// ─── BONUS: GET /api/stats/:shortCode ────────────────────────────────────────
app.get('/api/stats/:shortCode', (req, res) => {
  const row = db.prepare('SELECT * FROM urls WHERE short_code = ?').get(req.params.shortCode);
  if (!row) return res.status(404).json({ error: 'Not found' });
  return res.json(row);
});

// ─── START ────────────────────────────────────────────────────────────────────
const PORT = 3000;
app.listen(PORT, () => {
  console.log(`URL Shortener running at http://localhost:${PORT}`);
  console.log(`POST /shorten       → create short URL`);
  console.log(`GET  /:shortCode    → redirect to long URL`);
});
