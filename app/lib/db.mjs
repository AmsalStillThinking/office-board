// Schema, first seed and PIN hashing. PostgreSQL through lib/pgsync.mjs (synchronous, like node:sqlite was).
// v1.8: people sign in with a typed username and a PASSWORD. "pin" stays the internal name of that secret (pin_hash,
// must_change_pin, /api/pin, reset-pin, the pin_* codes): columns are never renamed, and backups carry those names.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { openPg } from './pgsync.mjs';
import { DEFAULT_SETTINGS, validSchedule, TYPES } from './rules.mjs';

// The tables of v1.3 in PostgreSQL form: ids BIGSERIAL, millisecond times BIGINT, 0/1 flags INTEGER (the JSON keeps
// 0 and 1). "by" is quoted: it is a reserved word here. Create the database with C collation (README), so that
// ORDER BY name sorts as SQLite did.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS people(
  id TEXT PRIMARY KEY, name TEXT NOT NULL, nick TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL CHECK(role IN ('direktur','staf')), keeper INTEGER NOT NULL DEFAULT 0 CHECK(keeper IN (0,1)),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)), pin_hash TEXT, must_change_pin INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS cards(
  id BIGSERIAL PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '',
  requester TEXT NOT NULL REFERENCES people(id), owner TEXT NOT NULL REFERENCES people(id), due TEXT NOT NULL,
  hard INTEGER NOT NULL DEFAULT 0, type TEXT NOT NULL DEFAULT 'umum', source TEXT NOT NULL, private INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK(status IN ('usul','antri','jalan','tunggu','bukti','selesai','batal')),
  waiting_on TEXT REFERENCES people(id), waiting_note TEXT, waiting_since BIGINT,
  koreksi INTEGER NOT NULL DEFAULT 0, moved INTEGER NOT NULL DEFAULT 0, self_closed INTEGER NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL, started_at BIGINT, proof_at BIGINT, closed_at BIGINT, routine_key TEXT UNIQUE);
CREATE INDEX IF NOT EXISTS cards_owner ON cards(owner, status);
CREATE INDEX IF NOT EXISTS cards_requester ON cards(requester, status);
CREATE TABLE IF NOT EXISTS card_people(
  card BIGINT NOT NULL REFERENCES cards(id), person TEXT NOT NULL REFERENCES people(id),
  kind TEXT NOT NULL CHECK(kind IN ('member','viewer')), PRIMARY KEY(card, person));
CREATE INDEX IF NOT EXISTS card_people_person ON card_people(person);
CREATE TABLE IF NOT EXISTS evidence(
  id BIGSERIAL PRIMARY KEY, card BIGINT NOT NULL REFERENCES cards(id),
  kind TEXT NOT NULL CHECK(kind IN ('file','link','comment')), purpose TEXT NOT NULL DEFAULT 'bukti' CHECK(purpose IN ('bukti','lampiran')),
  name TEXT NOT NULL, mime TEXT, size BIGINT, url TEXT, stored TEXT, "by" TEXT NOT NULL, at BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS evidence_card ON evidence(card);
CREATE TABLE IF NOT EXISTS events(
  id BIGSERIAL PRIMARY KEY, card BIGINT, actor TEXT, at BIGINT NOT NULL, kind TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '{}');
CREATE INDEX IF NOT EXISTS events_card ON events(card, id);
CREATE OR REPLACE FUNCTION ob_refuse() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN RAISE EXCEPTION '%', TG_ARGV[0]; END $f$;
CREATE OR REPLACE TRIGGER events_no_update BEFORE UPDATE ON events FOR EACH ROW EXECUTE FUNCTION ob_refuse('events are append-only');
CREATE OR REPLACE TRIGGER events_no_delete BEFORE DELETE ON events FOR EACH ROW EXECUTE FUNCTION ob_refuse('events are append-only');
CREATE OR REPLACE TRIGGER cards_no_delete BEFORE DELETE ON cards FOR EACH ROW EXECUTE FUNCTION ob_refuse('cards are never deleted');
CREATE TABLE IF NOT EXISTS routines(
  id BIGSERIAL PRIMARY KEY, title TEXT NOT NULL, owner TEXT REFERENCES people(id), type TEXT NOT NULL DEFAULT 'umum',
  hard INTEGER NOT NULL DEFAULT 0, schedule TEXT NOT NULL, lead_days INTEGER NOT NULL DEFAULT 5, active INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '', requester TEXT REFERENCES people(id));
CREATE TABLE IF NOT EXISTS reviews(id BIGSERIAL PRIMARY KEY, date TEXT NOT NULL, chair TEXT NOT NULL, counts TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, person TEXT NOT NULL, created_at BIGINT NOT NULL, expires_at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS todos(
  id BIGSERIAL PRIMARY KEY, person TEXT NOT NULL REFERENCES people(id), text TEXT NOT NULL, due TEXT,
  done INTEGER NOT NULL DEFAULT 0 CHECK(done IN (0,1)), created_at BIGINT NOT NULL, done_at BIGINT);
CREATE INDEX IF NOT EXISTS todos_person ON todos(person, done);
CREATE TABLE IF NOT EXISTS announcements(
  id BIGSERIAL PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, author TEXT NOT NULL REFERENCES people(id),
  pinned INTEGER NOT NULL DEFAULT 0 CHECK(pinned IN (0,1)), until TEXT, created_at BIGINT NOT NULL, edited_at BIGINT,
  archived_at BIGINT, archived_by TEXT REFERENCES people(id), file_name TEXT, file_mime TEXT, file_size BIGINT, file_stored TEXT);
CREATE TABLE IF NOT EXISTS notif_read(
  person TEXT NOT NULL REFERENCES people(id), event BIGINT NOT NULL REFERENCES events(id), PRIMARY KEY(person, event));
CREATE TABLE IF NOT EXISTS app_updates(
  id BIGSERIAL PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, author TEXT NOT NULL REFERENCES people(id),
  event BIGINT NOT NULL REFERENCES events(id), created_at BIGINT NOT NULL, edited_at BIGINT);
`;
// Load order for a move or a restore (a table after the ones it refers to), and the tables with an id sequence.
export const TABLES = ['people', 'cards', 'card_people', 'evidence','events', 'routines', 'reviews', 'settings', 'sessions', 'todos', 'announcements', 'notif_read', 'app_updates'];
export const SERIAL_TABLES = ['cards', 'evidence', 'events', 'routines', 'reviews', 'todos', 'announcements', 'app_updates'];

export function hashPin(pin) {
  const salt = crypto.randomBytes(16).toString('hex');
  const h = crypto.scryptSync(String(pin), salt, 32).toString('hex');
  return `scrypt$${salt}$${h}`;
}

export function verifyPin(pin, stored) {
  if (typeof stored !== 'string') return false;
  const [kind, salt, h] = stored.split('$');
  // A corrupt hash must never verify: 'zz' decodes to 0 bytes and timingSafeEqual(empty, empty) is true (FX4).
  if (kind !== 'scrypt' || !/^[0-9a-f]+$/.test(salt || '') || !/^[0-9a-f]{64}$/.test(h || '')) return false;
  const want = Buffer.from(h, 'hex');
  const got = crypto.scryptSync(String(pin), salt, want.length);
  return crypto.timingSafeEqual(want, got);
}

// v1.8: a temporary password, 10 characters (4 letters, 4 digits, 2 letters; no l, i, o, 0 or 1 to misread). It meets
// passwordOk, but the person must choose their own at the first sign-in anyway.
export function tempPin() {
  const pick = (s, n) => Array.from({ length: n }, () => s[crypto.randomInt(s.length)]).join('');
  const L = 'abcdefghjkmnpqrstuvwxyz', D = '23456789';
  return pick(L, 4) + pick(D, 4) + pick(L, 2);
}

/** v1.8.4: a password is any 6 to 128 characters, digits only or letters only included (until v1.8.3 it needed a letter
 *  and a digit, and until v1.8.2 8 characters). An old PIN (6 to 12 digits) therefore meets the rule too. */
export const passwordOk = (s) => typeof s === 'string' && s.length >= 6 && s.length <= 128;
/** v1.8: usernames are compared trimmed and in lower case; a stored one is 1 to 40 of a-z 0-9 . _ - */
export const normUsername = (v) => (typeof v === 'string' ? v.trim().toLowerCase() : '');
export const USERNAME_RE = /^[a-z0-9._-]{1,40}$/;
// A person without a username (a database from before v1.8, or one loaded from an older backup) gets their id in lower
// case. Run on every open and by tools/load-db.mjs, so rows added later are filled too.
export const FILL_USERNAMES = 'UPDATE people SET username = lower(id) WHERE username IS NULL';

/** The connection URL from <data>\database.url (one line). It is never taken from a command line. */
export function readDbUrl(dataDir) {
  const file = path.join(dataDir, 'database.url');
  if (!fs.existsSync(file)) throw new Error(`no database.url in ${dataDir}: put the PostgreSQL connection URL there (README, "PostgreSQL")`);
  const url = fs.readFileSync(file, 'utf8').trim();
  if (!/^postgres(ql)?:\/\//.test(url)) throw new Error(`${file} does not hold a postgresql:// URL`);
  return url;
}

export function openDb(dataDir) {
  fs.mkdirSync(path.join(dataDir, 'files'), { recursive: true });
  const db = openPg(readDbUrl(dataDir));
  db.exec(SCHEMA);
  // Columns added after v1: an existing database gains them; nothing is ever dropped.
  db.exec('ALTER TABLE routines ADD COLUMN IF NOT EXISTS active_since TEXT');
  // v1.7.8: a routine's team and who may see its cards: people ids as JSON text (as `schedule` is), private 0/1
  db.exec("ALTER TABLE routines ADD COLUMN IF NOT EXISTS members TEXT NOT NULL DEFAULT '[]'; ALTER TABLE routines ADD COLUMN IF NOT EXISTS private INTEGER NOT NULL DEFAULT 0; ALTER TABLE routines ADD COLUMN IF NOT EXISTS viewers TEXT NOT NULL DEFAULT '[]'");
  db.exec("ALTER TABLE todos ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT ''"); // v1.5
  // v1.6.7: the day of the month (1-31) a to-do comes back on; 0 = it does not repeat
  db.exec('ALTER TABLE todos ADD COLUMN IF NOT EXISTS monthly INTEGER NOT NULL DEFAULT 0 CHECK(monthly BETWEEN 0 AND 31)');
  // v1.7: when the person last opened Pengumuman (Aktif); a post by someone else after it is new. Never sent to anyone.
  db.exec('ALTER TABLE people ADD COLUMN IF NOT EXISTS ann_seen_at BIGINT NOT NULL DEFAULT 0');
  // v1.8: the username typed at sign-in, unique (stored in lower case)
  db.exec(`ALTER TABLE people ADD COLUMN IF NOT EXISTS username TEXT; ${FILL_USERNAMES}; CREATE UNIQUE INDEX IF NOT EXISTS people_username ON people(username)`);
  // v1.7.43: may write Pembaruan (app-update notes); a director sets it on the person. Nobody has it at first.
  db.exec('ALTER TABLE people ADD COLUMN IF NOT EXISTS updater INTEGER NOT NULL DEFAULT 0 CHECK(updater IN (0,1))');
  // v1.7.24: the newest event a person has seen in their notifications (the bell); a later one that rings for them is
  // new. The column starts at the newest event when it is added, so nobody's bell opens on the whole history; a
  // restart changes nobody's. Never sent to anyone.
  if (!db.prepare("SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'people' AND column_name = 'notif_seen_id'").get()) {
    db.exec('ALTER TABLE people ADD COLUMN notif_seen_id BIGINT NOT NULL DEFAULT 0; UPDATE people SET notif_seen_id = COALESCE((SELECT MAX(id) FROM events), 0)');
  }
  // v1.5: a comment is evidence too. A database made before v1.5 has the two-kind check: widen it once.
  const kinds = db.prepare("SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE conrelid = 'evidence'::regclass AND conname = 'evidence_kind_check'").get();
  if (!kinds || !kinds.d.includes("'comment'")) {
    db.exec("ALTER TABLE evidence DROP CONSTRAINT IF EXISTS evidence_kind_check; ALTER TABLE evidence ADD CONSTRAINT evidence_kind_check CHECK (kind IN ('file','link','comment'))");
  }
  // v1.6.8: 'usul', a task a Penerima added for themselves, waiting for its Pemberi's approval. A database made before
  // v1.6.8 has the six-status check: widen it once. Its name is read from the catalogue, not assumed.
  const st = db.prepare("SELECT conname AS n, pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE conrelid = 'cards'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%status%'").get();
  if (st && !st.d.includes("'usul'")) {
    db.exec(`ALTER TABLE cards DROP CONSTRAINT "${st.n}"; ALTER TABLE cards ADD CONSTRAINT cards_status_check CHECK (status IN ('usul','antri','jalan','tunggu','bukti','selesai','batal'))`);
  }
  // v1.6: the task a sub-task belongs to (one level only)
  db.exec('ALTER TABLE cards ADD COLUMN IF NOT EXISTS parent BIGINT REFERENCES cards(id); CREATE INDEX IF NOT EXISTS cards_parent ON cards(parent)');
  // v1.7.40: on hold waiting for someone not on Office Board, by the name typed (waiting_on stays a person id or null)
  db.exec('ALTER TABLE cards ADD COLUMN IF NOT EXISTS waiting_name TEXT');
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    db.prepare('INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT DO NOTHING').run(k, String(v));
  }
  return db;
}

/** First start only (people table empty): load people and routines from the seed folder, write temporary PINs. */
export function seedIfEmpty(db, dataDir, seedDir, log) {
  const n = db.prepare('SELECT COUNT(*) AS n FROM people').get().n;
  if (n > 0) return null;
  // An office.db here means the data is still in SQLite: seeding would hand everyone a new PIN (v1.4 move).
  if (fs.existsSync(path.join(dataDir, 'office.db'))) {
    throw new Error(`the database is empty but ${dataDir} holds office.db: move it first with tools/load-db.mjs (README, "PostgreSQL")`);
  }
  const people = JSON.parse(fs.readFileSync(path.join(seedDir, 'people.json'), 'utf8')).people || [];
  let routines = [];
  const rPath = path.join(seedDir, 'routines.json');
  if (fs.existsSync(rPath)) routines = JSON.parse(fs.readFileSync(rPath, 'utf8')).routines || [];
  if (!people.length) throw new Error('seed people.json holds no people');
  const lines = ['# Temporary passwords: id, name, username, password. Hand each one out in person, then delete this file. Each password must be changed at first sign-in.', ''];
  const ids = new Set(), usernames = new Set();
  db.exec('BEGIN');
  try {
    for (const p of people) {
      // v1.8: a seed person may carry a username; without one it is the id in lower case
      const username = p.username === undefined ? String(p.id).toLowerCase() : normUsername(p.username);
      if (!p.id || !p.name || !['direktur', 'staf'].includes(p.role) || !USERNAME_RE.test(username) || usernames.has(username)) throw new Error('bad seed person ' + JSON.stringify(p.id));
      const pin = tempPin();
      db.prepare('INSERT INTO people(id, name, nick, role, keeper, active, pin_hash, must_change_pin, username) VALUES (?,?,?,?,?,1,?,1,?)')
        .run(String(p.id), String(p.name), String(p.nick || ''), p.role, p.keeper ? 1 : 0, hashPin(pin), username);
      ids.add(String(p.id));
      usernames.add(username);
      lines.push(`${p.id}\t${p.name}\t${username}\t${pin}`);
    }
    for (const r of routines) {
      if (!r.title || !validSchedule(r.schedule)) throw new Error('bad seed routine ' + JSON.stringify(r.title));
      if (!TYPES.includes(String(r.type || 'umum'))) throw new Error('bad seed routine type ' + JSON.stringify(r.type) + ' in ' + JSON.stringify(r.title));
      const owner = r.owner && ids.has(String(r.owner)) ? String(r.owner) : null;
      // Seeded templates are always inactive (R10), whatever the file says.
      db.prepare('INSERT INTO routines(title, owner, type, hard, schedule, lead_days, active, note) VALUES (?,?,?,?,?,?,0,?)')
        .run(String(r.title), owner, String(r.type || 'umum'), r.hard ? 1 : 0, JSON.stringify(r.schedule), r.lead_days | 0, String(r.note || ''));
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  const pinFile = path.join(dataDir, 'first-pins.txt');
  fs.writeFileSync(pinFile, lines.join('\r\n') + '\r\n', { mode: 0o600 });
  log(`first start: ${people.length} people and ${routines.length} routine templates seeded; usernames and temporary passwords written to ${pinFile}`);
  return pinFile;
}
