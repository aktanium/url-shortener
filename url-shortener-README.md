# URL Shortener

A minimal URL shortener built with Node.js, Express, and SQLite.

## Architecture Diagram

> See `architecture.excalidraw` — open at [excalidraw.com](https://excalidraw.com) and import the file.

## How It Works

1. Client sends a long URL → `POST /shorten`
2. Server hashes the URL with **MD5**, takes first **7 characters** → ~268M possible codes
3. Stores `short_code → long_url` in **SQLite**
4. Client receives `http://localhost:3000/abc1234`
5. When someone visits the short URL → `GET /:shortCode` → **302 redirect** to original

## Hashing

```
MD5("https://example.com/very/long/path")
→ "1a79a4d60de6718e8e5b326e338ae533"
→ take first 7 chars → "1a79a4d"
```

- 7 base-16 chars = 16^7 = **268 million** unique codes
- Collision handling: if same code exists for different URL, rehash with timestamp salt

## Setup

```bash
npm install
npm start
# Server runs at http://localhost:3000
```

## API

### POST /shorten
Shorten a long URL.

**Request:**
```json
POST http://localhost:3000/shorten
Content-Type: application/json

{
  "long_url": "https://example.com/very/long/path?query=123"
}
```

**Response `201 Created`:**
```json
{
  "short_url": "http://localhost:3000/1a79a4d",
  "short_code": "1a79a4d",
  "long_url": "https://example.com/very/long/path?query=123"
}
```

---

### GET /:shortCode
Redirect to the original URL.

**Request:**
```
GET http://localhost:3000/1a79a4d
```

**Response:**
```
302 Found
Location: https://example.com/very/long/path?query=123
```

**Error (not found):**
```json
404 Not Found
{ "error": "Short URL not found" }
```

---

### GET /api/stats/:shortCode
Get info and hit count for a short URL.

**Response:**
```json
{
  "id": 1,
  "short_code": "1a79a4d",
  "long_url": "https://example.com/very/long/path?query=123",
  "created_at": "2025-04-01T10:00:00",
  "hits": 42
}
```

## Database Schema (SQLite)

```sql
CREATE TABLE urls (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  short_code  TEXT NOT NULL UNIQUE,
  long_url    TEXT NOT NULL,
  created_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
  hits        INTEGER DEFAULT 0
);

CREATE INDEX idx_short_code ON urls(short_code);
```

## Assumptions (System Design)

- **10M users/day** writing (POST)
- **10x read path** → 100M redirects/day = ~1,157 reads/sec avg, ~10,000/sec peak
- Reads are far more frequent than writes → optimize read path with cache

## Scaling Beyond This (Design Notes)

| Layer | Local (this code) | At Scale |
|-------|-------------------|----------|
| DB | SQLite | MySQL / PostgreSQL + read replicas |
| Cache | None | Redis (short_code → long_url, TTL 24h) |
| Hashing | MD5 7-char | Base62 encoding of auto-increment ID |
| Server | Single process | Load balancer + multiple instances |
| Storage | Local file | Replicated DB across regions |
