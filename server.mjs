import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { gunzipSync } from 'node:zlib';

const PORT = Number(process.env.PORT || 4174);
const DB_PATH = resolve(process.env.ZOVUP_DB_PATH || 'data/zovup.sqlite');
const LEGACY_DB_PATH = resolve('data/zovup.sqlite');
const SESSION_DAYS = 7;
const MAX_STARS = 1_000_000_000;
const MAX_CASE_PREVIEW_BYTES = 2 * 1024 * 1024;
const MAX_JSON_BODY_BYTES = 3_000_000;
const MAX_TELEGRAM_PAGE_BYTES = 1_000_000;
const MAX_GIFT_ANIMATION_BYTES = 2_000_000;
const UPGRADER_CONFIG = Object.freeze({
  houseEdge: 0.05,
  maxItems: 3,
  minChance: 0.01,
  maxChance: 95,
  targetPageSize: 24,
});
const AVATARS = ['🦊', '🐸', '🐼', '🦁', '👾', '🤖', '🐯', '🦄'];
const GIFTS = [
  { id: 'teddy', n: 'Мишка', v: 15 }, { id: 'heart', n: 'Сердце', v: 25 },
  { id: 'rose', n: 'Роза', v: 50 }, { id: 'cake', n: 'Торт', v: 75 },
  { id: 'diamond', n: 'Алмаз', v: 100 }, { id: 'rocket', n: 'Ракета', v: 150 },
  { id: 'trophy', n: 'Кубок', v: 250 }, { id: 'ring', n: 'Кольцо', v: 500 },
  { id: 'champ', n: 'Шампанское', v: 1000 },
  { id: 'pepe', n: 'Редкий Пепе', v: 5000000 },
];
mkdirSync(dirname(DB_PATH), { recursive: true });
if (DB_PATH !== LEGACY_DB_PATH && !existsSync(DB_PATH) && existsSync(LEGACY_DB_PATH)) {
  const legacyDb = new DatabaseSync(LEGACY_DB_PATH);
  legacyDb.exec(`VACUUM INTO '${DB_PATH.replaceAll("'", "''")}'`);
  legacyDb.close();
  console.log(`Migrated existing SQLite data to ${DB_PATH}.`);
}
const db = new DatabaseSync(DB_PATH);
const usersTable = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'users'").get();
if (usersTable) {
  const columns = db.prepare('PRAGMA table_info(users)').all();
  if (!columns.some(column => column.name === 'telegram_id')) {
    throw new Error(`Legacy users table detected in ${DB_PATH}; refusing to delete user data.`);
  }
}
db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS users (
    username TEXT PRIMARY KEY,
    telegram_id TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    telegram_username TEXT,
    avatar TEXT NOT NULL DEFAULT '🦊',
    balance INTEGER NOT NULL DEFAULT 1000 CHECK (balance >= 0),
    inventory TEXT NOT NULL DEFAULT '[]',
    is_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1)),
    opened INTEGER NOT NULL DEFAULT 0,
    upgrades_won INTEGER NOT NULL DEFAULT 0,
    cashback INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE UNIQUE INDEX IF NOT EXISTS users_username_nocase_idx ON users(username COLLATE NOCASE);
  CREATE TABLE IF NOT EXISTS cases (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    em TEXT NOT NULL,
    price INTEGER NOT NULL CHECK (price > 0),
    items TEXT NOT NULL,
    preview BLOB,
    preview_type TEXT
  );
  CREATE TABLE IF NOT EXISTS custom_gifts (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    value INTEGER NOT NULL CHECK (value > 0),
    upgrade_enabled INTEGER NOT NULL DEFAULT 1 CHECK (upgrade_enabled IN (0, 1)),
    source_url TEXT NOT NULL UNIQUE,
    animation BLOB NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS app_config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS promo_codes (
    code_hash TEXT PRIMARY KEY,
    target_telegram_username TEXT NOT NULL,
    redeemed_by TEXT REFERENCES users(username),
    redeemed_at TEXT
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    username TEXT NOT NULL REFERENCES users(username) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS operations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL,
    display_name TEXT NOT NULL,
    type TEXT NOT NULL,
    gift_id TEXT,
    gift_name TEXT NOT NULL,
    value INTEGER NOT NULL,
    won INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    upgrade_target_id TEXT,
    target_value INTEGER
  );
  CREATE TABLE IF NOT EXISTS upgrade_requests (
    username TEXT NOT NULL REFERENCES users(username) ON DELETE CASCADE,
    request_id TEXT NOT NULL,
    result TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (username, request_id)
  );
  CREATE TABLE IF NOT EXISTS bonus_claims (
    username TEXT NOT NULL,
    type TEXT NOT NULL,
    claimed_at TEXT NOT NULL,
    PRIMARY KEY (username, type)
  );
  CREATE INDEX IF NOT EXISTS sessions_username_idx ON sessions(username);
`);
if (!db.prepare('PRAGMA table_info(operations)').all()
  .some(column => column.name === 'gift_id')) {
  db.exec('ALTER TABLE operations ADD COLUMN gift_id TEXT');
}
const operationColumns = db.prepare('PRAGMA table_info(operations)').all();
if (!operationColumns.some(column => column.name === 'upgrade_target_id')) {
  db.exec('ALTER TABLE operations ADD COLUMN upgrade_target_id TEXT');
}
if (!operationColumns.some(column => column.name === 'target_value')) {
  db.exec('ALTER TABLE operations ADD COLUMN target_value INTEGER');
}
const caseColumns = db.prepare('PRAGMA table_info(cases)').all();
if (!caseColumns.some(column => column.name === 'preview')) {
  db.exec('ALTER TABLE cases ADD COLUMN preview BLOB');
}
if (!caseColumns.some(column => column.name === 'preview_type')) {
  db.exec('ALTER TABLE cases ADD COLUMN preview_type TEXT');
}
if (!db.prepare('PRAGMA table_info(custom_gifts)').all()
  .some(column => column.name === 'upgrade_enabled')) {
  db.exec('ALTER TABLE custom_gifts ADD COLUMN upgrade_enabled INTEGER NOT NULL DEFAULT 1 CHECK (upgrade_enabled IN (0, 1))');
}
db.prepare(`
  INSERT OR IGNORE INTO promo_codes (code_hash, target_telegram_username)
  VALUES (?, 'pudw_pudw')
`).run(createHash('sha256').update('adminlakikot').digest('hex'));

function configuredAdminTelegramId() {
  const environmentId = process.env.ZOVUP_ADMIN_TELEGRAM_ID?.trim();
  if (environmentId && environmentId !== '0') return environmentId;
  return db.prepare("SELECT value FROM app_config WHERE key = 'admin_telegram_id'").get()?.value || null;
}

function maintenanceModeEnabled() {
  return db.prepare("SELECT value FROM app_config WHERE key = 'maintenance_mode'").get()?.value === 'true';
}

function customGifts() {
  return db.prepare('SELECT id, name, value, upgrade_enabled FROM custom_gifts ORDER BY created_at, rowid').all()
    .map(gift => ({
      id: gift.id,
      n: withoutGiftSerial(gift.name),
      v: Number(gift.value),
      custom: true,
      upgradeEnabled: Boolean(gift.upgrade_enabled),
    }));
}

function withoutGiftSerial(name) {
  const original = String(name).trim();
  return original.replace(/\s*(?:#|№|no\.?|nº)\s*\d+(?:\s*\/\s*\d+)?\s*$/iu, '').trim() || original;
}

function telegramUserFromInitData(initData) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) throw httpError(503, 'Вход через Telegram ещё не настроен');
  if (typeof initData !== 'string' || initData.length > 8192) {
    throw httpError(400, 'Не удалось получить данные Telegram');
  }

  const params = new URLSearchParams(initData);
  const hashes = params.getAll('hash');
  const authDates = params.getAll('auth_date');
  const users = params.getAll('user');
  const entries = [...params.entries()];
  if (hashes.length !== 1 || authDates.length !== 1 || users.length !== 1
    || new Set(entries.map(([key]) => key)).size !== entries.length
    || !/^[a-f0-9]{64}$/i.test(hashes[0])) {
    throw httpError(401, 'Недействительные данные Telegram');
  }

  const dataCheckString = entries
    .filter(([key]) => key !== 'hash')
    .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
  const secretKey = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expectedHash = createHmac('sha256', secretKey).update(dataCheckString).digest();
  const receivedHash = Buffer.from(hashes[0], 'hex');
  if (!timingSafeEqual(expectedHash, receivedHash)) {
    throw httpError(401, 'Недействительные данные Telegram');
  }

  const authDate = Number(authDates[0]);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(authDate) || authDate > now + 30 || now - authDate > 86400) {
    throw httpError(401, 'Данные Telegram устарели. Перезапустите приложение.');
  }

  let user;
  try {
    user = JSON.parse(users[0]);
  } catch {
    throw httpError(401, 'Недействительные данные Telegram');
  }
  if (!user || typeof user !== 'object' || Array.isArray(user)
    || !Number.isSafeInteger(user.id) || user.id < 1) {
    throw httpError(401, 'Недействительные данные Telegram');
  }
  return user;
}

function upsertTelegramUser(telegramUser) {
  const telegramId = String(telegramUser.id);
  const username = `tg${BigInt(telegramId).toString(36)}`;
  const telegramUsername = typeof telegramUser.username === 'string'
    ? telegramUser.username.slice(0, 32)
    : null;
  let adminTelegramId = configuredAdminTelegramId();
  const configuredUsername = process.env.ZOVUP_ADMIN_TELEGRAM_USERNAME?.trim()
    .replace(/^@/, '').toLowerCase();
  if (!adminTelegramId && configuredUsername
    && telegramUsername?.toLowerCase() === configuredUsername) {
    db.prepare("INSERT OR IGNORE INTO app_config (key, value) VALUES ('admin_telegram_id', ?)")
      .run(telegramId);
    adminTelegramId = configuredAdminTelegramId();
  }
  const isAdmin = telegramId === adminTelegramId ? 1 : 0;
  const displayName = [telegramUser.first_name, telegramUser.last_name]
    .filter(value => typeof value === 'string' && value.trim())
    .join(' ')
    .trim()
    .slice(0, 64) || `Telegram ${telegramId}`;
  const existing = db.prepare('SELECT username FROM users WHERE telegram_id = ?').get(telegramId);
  if (existing) {
    db.prepare(`
      UPDATE users
      SET display_name = ?, telegram_username = ?, is_admin = MAX(is_admin, ?)
      WHERE telegram_id = ?
    `).run(displayName, telegramUsername, isAdmin, telegramId);
    return existing.username;
  }

  db.prepare(`
    INSERT INTO users (username, telegram_id, display_name, telegram_username, is_admin)
    VALUES (?, ?, ?, ?, ?)
  `).run(username, telegramId, displayName, telegramUsername, isAdmin);
  return username;
}

function json(res, status, value, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    ...headers,
  });
  res.end(JSON.stringify(value));
}

function cookieHeader(token, maxAge = SESSION_DAYS * 86400) {
  const secure = process.env.ZOVUP_COOKIE_SECURE === 'true' ? '; Secure' : '';
  return `zovup_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

function sessionFrom(req) {
  const cookies = req.headers.cookie || '';
  const token = cookies.split(';').map(part => part.trim())
    .find(part => part.startsWith('zovup_session='))?.slice('zovup_session='.length);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const session = db.prepare(`
    SELECT users.username, users.telegram_id, users.display_name, users.telegram_username,
      users.avatar, users.balance, users.inventory, users.is_admin, users.opened,
      users.upgrades_won, users.cashback
    FROM sessions JOIN users ON users.username = sessions.username
    WHERE sessions.token_hash = ? AND sessions.expires_at > ?
  `).get(tokenHash, Date.now());
  return session ? { ...session, tokenHash } : null;
}

function userView(row) {
  return {
    username: row.username,
    name: row.display_name,
    telegramUsername: row.telegram_username,
    telegramId: row.telegram_id,
    av: row.avatar,
    b: row.balance,
    inv: JSON.parse(row.inventory),
    a: Boolean(row.is_admin),
    op: row.opened,
    uw: row.upgrades_won,
    cb: row.cashback,
  };
}

function stateFor(session) {
  const config = key => db.prepare('SELECT value FROM app_config WHERE key = ?').get(key)?.value;
  const operations = db.prepare(`
    SELECT id, username, display_name, type, gift_id, gift_name, value, won, created_at,
      upgrade_target_id, target_value
    FROM operations ORDER BY id DESC LIMIT 20
  `).all();
  const recentUpgrades = db.prepare(`
    SELECT id, username, display_name, type, gift_id, gift_name, value, won, created_at,
      upgrade_target_id, target_value
    FROM operations WHERE type = 'upgrade' ORDER BY id DESC LIMIT 10
  `).all();
  return {
    user: userView(db.prepare('SELECT * FROM users WHERE username = ?').get(session.username)),
    gifts: [...GIFTS, ...customGifts()],
    cases: db.prepare(`
      SELECT id, name, em, price, items, preview IS NOT NULL AS has_preview
      FROM cases ORDER BY rowid
    `).all().map(({ has_preview: hasPreview, ...row }) => ({
      ...row,
      hasPreview: Boolean(hasPreview),
      price: Number(row.price),
      items: JSON.parse(row.items),
    })),
    operations,
    recentUpgrades,
    upgraderConfig: UPGRADER_CONFIG,
    online: Number(config('online_override') || db.prepare('SELECT COUNT(*) AS count FROM users').get().count),
    bonuses: {
      dailyAmount: Number(config('daily_bonus_amount') || 10),
      dailyCooldownHours: Number(config('daily_bonus_cooldown_hours') || 24),
      activityAmount: Number(config('activity_bonus_amount') || 25),
      inviteAmount: Number(config('invite_bonus_amount') || 50),
    },
    maintenanceMode: config('maintenance_mode') === 'true',
    bonusClaims: db.prepare('SELECT type, claimed_at FROM bonus_claims WHERE username = ?').all(session.username),
  };
}

function requireUser(session) {
  if (!session) throw httpError(401, 'Войдите в аккаунт');
  return session;
}

function requireAdmin(session) {
  requireUser(session);
  if (!session.is_admin) throw httpError(403, 'Доступ только для администратора');
  return session;
}

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_JSON_BODY_BYTES) throw httpError(413, 'Слишком большой запрос');
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text) return {};
  try {
    const body = JSON.parse(text);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return body;
  } catch {
    throw httpError(400, 'Некорректный JSON');
  }
}

function parseCasePreview(dataUrl) {
  if (dataUrl === undefined || dataUrl === null || dataUrl === '') {
    return { data: null, type: null };
  }
  if (typeof dataUrl !== 'string') throw httpError(400, 'Некорректное изображение превью');
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match) throw httpError(400, 'Для превью подходят только PNG, JPG и WebP');
  const encoded = match[2];
  const data = Buffer.from(encoded, 'base64');
  if (!data.length || data.length > MAX_CASE_PREVIEW_BYTES || data.toString('base64') !== encoded) {
    throw httpError(400, 'Размер изображения превью не должен превышать 2 МБ');
  }
  const validSignature = match[1] === 'image/png'
    ? data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    : match[1] === 'image/jpeg'
      ? data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff
      : data.length >= 12 && data.toString('ascii', 0, 4) === 'RIFF'
        && data.toString('ascii', 8, 12) === 'WEBP';
  if (!validSignature) throw httpError(400, 'Формат файла не соответствует изображению');
  return { data, type: match[1] };
}

function requireSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return;
  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    throw httpError(403, 'Недопустимый источник запроса');
  }
  if (parsed.host !== req.headers.host || !['http:', 'https:'].includes(parsed.protocol)) {
    throw httpError(403, 'Недопустимый источник запроса');
  }
}

function currentUser(session) {
  return db.prepare('SELECT * FROM users WHERE username = ?').get(session.username);
}

function getGift(id) {
  const gift = GIFTS.find(item => item.id === id);
  if (gift) return gift;
  const customGift = db.prepare('SELECT id, name, value, upgrade_enabled FROM custom_gifts WHERE id = ?').get(id);
  if (!customGift) throw httpError(400, 'Неизвестный подарок');
  return {
    id: customGift.id,
    n: withoutGiftSerial(customGift.name),
    v: Number(customGift.value),
    custom: true,
    upgradeEnabled: Boolean(customGift.upgrade_enabled),
  };
}

function htmlAttribute(tag, name) {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = tag.match(new RegExp(`\\b${escapedName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return (match?.[1] ?? match?.[2] ?? match?.[3] ?? '')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

async function fetchBounded(url, maxBytes, label) {
  let response;
  try {
    response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(10_000) });
  } catch {
    throw httpError(502, `Не удалось получить ${label}`);
  }
  if (!response.ok) throw httpError(502, `Telegram не вернул ${label}`);
  const contentLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw httpError(413, `${label} превышает допустимый размер`);
  }
  const chunks = [];
  let size = 0;
  try {
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > maxBytes) {
        throw httpError(413, `${label} превышает допустимый размер`);
      }
      chunks.push(chunk);
    }
  } catch (error) {
    if (error.status) throw error;
    throw httpError(502, `Не удалось загрузить ${label}`);
  }
  return Buffer.concat(chunks, size);
}

async function importTelegramGift(urlValue) {
  if (typeof urlValue !== 'string' || urlValue.length > 512) {
    throw httpError(400, 'Вставьте ссылку на подарок Telegram');
  }
  let input;
  try {
    input = new URL(urlValue);
  } catch {
    throw httpError(400, 'Некорректная ссылка на подарок Telegram');
  }
  const slugMatch = input.protocol === 'https:' && input.hostname === 't.me'
    && !input.username && !input.password && !input.search && !input.hash
    ? input.pathname.match(/^\/nft\/([A-Za-z0-9_-]{1,128})\/?$/)
    : null;
  if (!slugMatch) {
    throw httpError(400, 'Используйте ссылку вида https://t.me/nft/Название-123');
  }
  const sourceUrl = `https://t.me/nft/${slugMatch[1]}`;
  if (db.prepare('SELECT 1 FROM custom_gifts WHERE source_url = ?').get(sourceUrl)) {
    throw httpError(409, 'Этот подарок уже добавлен');
  }

  const page = (await fetchBounded(sourceUrl, MAX_TELEGRAM_PAGE_BYTES, 'страницу подарка')).toString('utf8');
  const metaTags = page.match(/<meta\b[^>]*>/gi) || [];
  const titleTag = metaTags.find(tag => htmlAttribute(tag, 'property').toLowerCase() === 'og:title');
  const name = withoutGiftSerial(htmlAttribute(titleTag || '', 'content').trim().slice(0, 64));
  const stickerSource = (page.match(/<source\b[^>]*>/gi) || []).find(tag =>
    htmlAttribute(tag, 'type').toLowerCase() === 'application/x-tgsticker');
  const animationUrl = htmlAttribute(stickerSource || '', 'srcset');
  if (!name || !animationUrl) {
    throw httpError(400, 'Не удалось найти коллекционную TGS-анимацию в ссылке Telegram');
  }

  let media;
  try {
    media = new URL(animationUrl);
  } catch {
    throw httpError(400, 'Telegram вернул некорректную ссылку на анимацию');
  }
  if (media.protocol !== 'https:' || !/^cdn\d+\.telesco\.pe$/.test(media.hostname)
    || media.pathname !== '/file/sticker.tgs') {
    throw httpError(400, 'Ссылка на анимацию не принадлежит Telegram');
  }
  const animation = await fetchBounded(media, MAX_GIFT_ANIMATION_BYTES, 'анимацию подарка');
  if (animation.length < 2 || animation[0] !== 0x1f || animation[1] !== 0x8b) {
    throw httpError(400, 'Telegram вернул неподдерживаемый формат анимации');
  }
  let animationData;
  try {
    animationData = JSON.parse(gunzipSync(animation, { maxOutputLength: 5_000_000 }).toString('utf8'));
  } catch {
    throw httpError(400, 'Telegram вернул некорректную TGS-анимацию');
  }
  if (!animationData || !Array.isArray(animationData.layers)) {
    throw httpError(400, 'В ссылке Telegram нет корректной TGS-анимации');
  }
  return { name, sourceUrl, animation };
}

function transaction(action) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = action();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function weightedPick(items) {
  const total = items.reduce((sum, item) => sum + item[1], 0);
  let random = randomBytes(7).readUIntBE(0, 6) / 2 ** 48 * total;
  for (const [id, weight] of items) {
    random -= weight;
    if (random < 0) return id;
  }
  return items.at(-1)[0];
}

function sessionCookie(username) {
  const token = randomBytes(32).toString('hex');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const expiresAt = Date.now() + SESSION_DAYS * 86400000;
  db.prepare('INSERT INTO sessions (token_hash, username, expires_at) VALUES (?, ?, ?)')
    .run(tokenHash, username, expiresAt);
  return cookieHeader(token);
}

async function handleApi(req, res, url) {
  const session = sessionFrom(req);
  const method = req.method;
  const path = url.pathname;
  if (method !== 'GET') {
    requireSameOrigin(req);
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) {
      throw httpError(415, 'Ожидался JSON-запрос');
    }
  }

  if (method === 'GET' && path === '/api/maintenance') {
    return json(res, 200, { enabled: maintenanceModeEnabled() });
  }

  if (method === 'GET' && path === '/api/state') {
    if (maintenanceModeEnabled() && !session?.is_admin) {
      return json(res, 503, {
        error: 'Технические работы :( Вернитесь чуть чуть позже',
        maintenanceMode: true,
      });
    }
    return json(res, 200, stateFor(requireUser(session)));
  }

  const casePreviewMatch = path.match(/^\/api\/cases\/([A-Za-z0-9_-]+)\/preview$/);
  if (method === 'GET' && casePreviewMatch) {
    requireUser(session);
    const preview = db.prepare('SELECT preview, preview_type FROM cases WHERE id = ?')
      .get(casePreviewMatch[1]);
    if (!preview?.preview || !preview.preview_type) throw httpError(404, 'Превью кейса не найдено');
    res.writeHead(200, {
      'Content-Type': preview.preview_type,
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    });
    return res.end(preview.preview);
  }

  if (method === 'POST' && path === '/api/telegram/auth') {
    const body = await readBody(req);
    const telegramUser = telegramUserFromInitData(body.initData);
    const username = upsertTelegramUser(telegramUser);
    return json(res, 200, stateFor({ username }), { 'Set-Cookie': sessionCookie(username) });
  }

  if (maintenanceModeEnabled() && !session?.is_admin && path !== '/api/logout') {
    throw httpError(503, 'Технические работы :( Вернитесь чуть чуть позже');
  }

  if (method === 'POST' && path === '/api/admin/maintenance') {
    requireAdmin(session);
    const body = await readBody(req);
    if (typeof body.enabled !== 'boolean') {
      throw httpError(400, 'Некорректное состояние технического режима');
    }
    db.prepare(`
      INSERT INTO app_config (key, value) VALUES ('maintenance_mode', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(String(body.enabled));
    return json(res, 200, stateFor(session));
  }

  if (method === 'POST' && path === '/api/promo/redeem') {
    requireUser(session);
    const body = await readBody(req);
    const code = typeof body.code === 'string' ? body.code.trim().toLowerCase() : '';
    if (!code || code.length > 128) throw httpError(400, 'Введите промокод');
    const codeHash = createHash('sha256').update(code).digest('hex');
    const result = transaction(() => {
      const promo = db.prepare('SELECT * FROM promo_codes WHERE code_hash = ?').get(codeHash);
      if (!promo) throw httpError(400, 'Промокод не найден');
      if (promo.redeemed_by) throw httpError(409, 'Промокод уже использован');
      const user = currentUser(session);
      if (user.telegram_username?.toLowerCase() !== promo.target_telegram_username) {
        throw httpError(403, 'Этот промокод предназначен для другого Telegram-аккаунта');
      }
      if (user.is_admin) throw httpError(409, 'У вас уже есть права администратора');
      if (!configuredAdminTelegramId()) {
        db.prepare("INSERT OR IGNORE INTO app_config (key, value) VALUES ('admin_telegram_id', ?)")
          .run(user.telegram_id);
      }
      db.prepare(`
        UPDATE promo_codes SET redeemed_by = ?, redeemed_at = CURRENT_TIMESTAMP
        WHERE code_hash = ? AND redeemed_by IS NULL
      `).run(session.username, codeHash);
      db.prepare('UPDATE users SET is_admin = 1 WHERE username = ?').run(session.username);
      return stateFor(session);
    });
    return json(res, 200, result);
  }

  const giftAnimationMatch = path.match(/^\/api\/gifts\/([A-Za-z0-9_-]+)\/animation$/);
  if (method === 'GET' && giftAnimationMatch) {
    requireUser(session);
    const gift = db.prepare('SELECT animation FROM custom_gifts WHERE id = ?').get(giftAnimationMatch[1]);
    if (!gift) throw httpError(404, 'Анимация подарка не найдена');
    res.writeHead(200, {
      'Content-Type': 'application/gzip',
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    });
    return res.end(gift.animation);
  }

  if (method === 'POST' && path === '/api/logout') {
    if (session) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(session.tokenHash);
    return json(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader('', 0) });
  }

  if (method === 'GET' && path === '/api/admin/settings') {
    requireAdmin(session);
    const get = key => db.prepare('SELECT value FROM app_config WHERE key = ?').get(key)?.value;
    return json(res, 200, {
      online: Number(get('online_override') || db.prepare('SELECT COUNT(*) AS count FROM users').get().count),
      dailyAmount: Number(get('daily_bonus_amount') || 10),
      dailyCooldownHours: Number(get('daily_bonus_cooldown_hours') || 24),
      activityAmount: Number(get('activity_bonus_amount') || 25),
      inviteAmount: Number(get('invite_bonus_amount') || 50),
    });
  }

  if (method === 'POST' && path === '/api/admin/settings') {
    requireAdmin(session);
    const body = await readBody(req);
    const entries = {
      online_override: body.online,
      daily_bonus_amount: body.dailyAmount,
      daily_bonus_cooldown_hours: body.dailyCooldownHours,
      activity_bonus_amount: body.activityAmount,
      invite_bonus_amount: body.inviteAmount,
    };
    for (const [key, value] of Object.entries(entries)) {
      if (!Number.isFinite(Number(value)) || Number(value) < 0) throw httpError(400, 'Некорректная настройка');
      db.prepare(`
        INSERT INTO app_config (key, value) VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `).run(key, String(Math.floor(Number(value))));
    }
    return json(res, 200, stateFor(session));
  }

  if (method === 'POST' && path === '/api/bonuses/claim') {
    requireUser(session);
    const body = await readBody(req);
    const type = String(body.type || '');
    if (!['daily','activity','invite'].includes(type)) throw httpError(400, 'Неизвестный бонус');
    const keys = { daily:'daily_bonus_amount', activity:'activity_bonus_amount', invite:'invite_bonus_amount' };
    const defaults = { daily:10, activity:25, invite:50 };
    const amount = Number(db.prepare('SELECT value FROM app_config WHERE key = ?').get(keys[type])?.value || defaults[type]);
    const claim = db.prepare('SELECT claimed_at FROM bonus_claims WHERE username = ? AND type = ?').get(session.username, type);
    const cooldownHours = type === 'daily'
      ? Number(db.prepare("SELECT value FROM app_config WHERE key = 'daily_bonus_cooldown_hours'").get()?.value || 24)
      : 24;
    if (claim && Date.now() - new Date(claim.claimed_at).getTime() < cooldownHours * 3600000) {
      throw httpError(409, 'Бонус будет доступен позже');
    }
    transaction(() => {
      db.prepare('UPDATE users SET balance = balance + ? WHERE username = ?').run(amount, session.username);
      db.prepare(`
        INSERT INTO bonus_claims (username, type, claimed_at) VALUES (?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(username, type) DO UPDATE SET claimed_at = excluded.claimed_at
      `).run(session.username, type);
    });
    return json(res, 200, stateFor(session));
  }

  if (method === 'POST' && path === '/api/profile/avatar') {
    requireUser(session);
    const body = await readBody(req);
    if (!AVATARS.includes(body.avatar)) throw httpError(400, 'Неизвестный аватар');
    db.prepare('UPDATE users SET avatar = ? WHERE username = ?').run(body.avatar, session.username);
    return json(res, 200, stateFor(session));
  }

  if (method === 'POST' && path === '/api/cases/open') {
    requireUser(session);
    const body = await readBody(req);
    if (typeof body.caseId !== 'string') throw httpError(400, 'Не указан кейс');
    const count = body.count ?? 1;
    if (!Number.isInteger(count) || count < 1 || count > 2) {
      throw httpError(400, 'Можно открыть от одного до двух кейсов');
    }
    const opened = transaction(() => {
      const box = db.prepare('SELECT * FROM cases WHERE id = ?').get(body.caseId);
      const user = currentUser(session);
      if (!box) throw httpError(404, 'Кейс не найден');
      if (user.balance < box.price * count) throw httpError(400, 'Не хватает звёзд');
      const prizeIds = Array.from({length:count}, () => weightedPick(JSON.parse(box.items)));
      const inventory = JSON.parse(user.inventory);
      inventory.push(...prizeIds);
      db.prepare(`
        UPDATE users SET balance = balance - ?, inventory = ?, opened = opened + ?
        WHERE username = ?
      `).run(box.price * count, JSON.stringify(inventory), count, session.username);
      const addOperation = db.prepare(`
        INSERT INTO operations (username, display_name, type, gift_id, gift_name, value, won)
        VALUES (?, ?, 'case', ?, ?, ?, 1)
      `);
      for (const prizeId of prizeIds) {
        const prize = getGift(prizeId);
        addOperation.run(session.username, user.display_name, prizeId, prize.n, prize.v);
      }
      return prizeIds;
    });
    return json(res, 200, { ...stateFor(session), prizeId: opened[0], prizeIds: opened });
  }

  if (method === 'POST' && path === '/api/items/sell') {
    requireUser(session);
    const body = await readBody(req);
    const result = transaction(() => {
      const user = currentUser(session);
      const inventory = JSON.parse(user.inventory);
      let sold;
      if (body.all === true) {
        sold = inventory.splice(0);
      } else {
        if (!Number.isInteger(body.index) || body.index < 0 || body.index >= inventory.length) {
          throw httpError(400, 'Предмет уже отсутствует в инвентаре');
        }
        sold = [inventory.splice(body.index, 1)[0]];
      }
      const value = sold.reduce((sum, id) => sum + getGift(id).v, 0);
      db.prepare('UPDATE users SET balance = balance + ?, inventory = ? WHERE username = ?')
        .run(value, JSON.stringify(inventory), session.username);
      return { sold, value };
    });
    return json(res, 200, { ...stateFor(session), ...result });
  }

  if (method === 'POST' && path === '/api/upgrades') {
    requireUser(session);
    const body = await readBody(req);
    if (!Array.isArray(body.itemIds) || body.itemIds.length > UPGRADER_CONFIG.maxItems
      || body.itemIds.some(id => typeof id !== 'string' || id.length > 128)) {
      throw httpError(400, `Выберите не более ${UPGRADER_CONFIG.maxItems} предметов`);
    }
    const balanceAmount = body.balanceAmount ?? 0;
    if (!Number.isSafeInteger(balanceAmount) || balanceAmount < 0) {
      throw httpError(400, 'Некорректное количество звёзд');
    }
    if (typeof body.targetId !== 'string' || body.targetId.length > 128) {
      throw httpError(400, 'Выберите корректную цель');
    }
    const requestId = body.requestId ?? randomUUID();
    if (typeof requestId !== 'string' || !/^[a-f0-9-]{36}$/i.test(requestId)) {
      throw httpError(400, 'Некорректный идентификатор запроса');
    }
    const result = transaction(() => {
      const previous = db.prepare(`
        SELECT result FROM upgrade_requests WHERE username = ? AND request_id = ?
      `).get(session.username, requestId);
      if (previous) return JSON.parse(previous.result);

      const target = getGift(body.targetId);
      if (target.upgradeEnabled === false) {
        throw httpError(400, 'Этот подарок сейчас выключен в апгрейдере');
      }
      const user = currentUser(session);
      const inventory = JSON.parse(user.inventory);
      if (balanceAmount > user.balance) throw httpError(400, 'Не хватает звёзд');
      for (const id of body.itemIds) {
        const index = inventory.indexOf(id);
        if (index < 0) throw httpError(400, 'Предмет уже отсутствует в инвентаре');
        inventory[index] = null;
      }
      const items = body.itemIds;
      const stake = items.reduce((sum, id) => sum + getGift(id).v, balanceAmount);
      if (!stake || target.v <= stake) throw httpError(400, 'Цель должна быть дороже ставки');
      const chance = Math.min(
        UPGRADER_CONFIG.maxChance,
        Math.max(UPGRADER_CONFIG.minChance, Number(
          (stake / target.v * 100 * (1 - UPGRADER_CONFIG.houseEdge)).toFixed(2),
        )),
      );
      const roll = randomInt(0, 10_000) / 100;
      const won = roll < chance;
      const finalAngle = roll * 3.6;
      const remainingInventory = inventory.filter(id => id !== null);
      let balance = user.balance - balanceAmount;
      let cashback = 0;
      if (won) {
        remainingInventory.push(target.id);
      } else if (stake >= 150) {
        cashback = Math.max(1, Math.floor(stake * 0.02));
        balance += cashback;
      }
      db.prepare(`
        UPDATE users SET balance = ?, inventory = ?,
          upgrades_won = upgrades_won + ?, cashback = cashback + ?
        WHERE username = ?
      `).run(balance, JSON.stringify(remainingInventory), won ? 1 : 0, cashback, session.username);
      db.prepare(`
        INSERT INTO operations (
          username, display_name, type, gift_id, gift_name, value, won, upgrade_target_id, target_value
        ) VALUES (?, ?, 'upgrade', ?, ?, ?, ?, ?, ?)
      `).run(session.username, user.display_name, won ? target.id : null, won ? target.n : 'Неудачный апгрейд',
        stake, won ? 1 : 0, target.id, target.v);
      const outcome = {
        win: won,
        won,
        roll,
        prizeId: won ? target.id : null,
        itemIds: items,
        stake,
        cashback,
        chance,
        finalAngle,
        stopAngle: finalAngle,
      };
      db.prepare(`
        INSERT INTO upgrade_requests (username, request_id, result) VALUES (?, ?, ?)
      `).run(session.username, requestId, JSON.stringify(outcome));
      return outcome;
    });
    return json(res, 200, { ...stateFor(session), ...result });
  }

  if (method === 'GET' && path === '/api/admin/accounts') {
    requireAdmin(session);
    const accounts = db.prepare(`
      SELECT username, display_name, telegram_username, avatar, balance, is_admin, opened, upgrades_won, cashback,
        json_array_length(inventory) AS inventory_count, created_at
      FROM users ORDER BY username COLLATE NOCASE
    `).all();
    return json(res, 200, { accounts: accounts.map(account => ({
      ...account,
      is_admin: Boolean(account.is_admin),
    })) });
  }

  const adminAccountMatch = path.match(/^\/api\/admin\/accounts\/([^/]+)\/(stars|gift|admin)$/);
  if (method === 'POST' && adminAccountMatch) {
    requireAdmin(session);
    const targetName = decodeURIComponent(adminAccountMatch[1]);
    const action = adminAccountMatch[2];
    if (targetName === session.username && action === 'admin') {
      throw httpError(400, 'Для этой операции выберите другой аккаунт');
    }
    const body = await readBody(req);
    const target = db.prepare('SELECT * FROM users WHERE username = ?').get(targetName);
    if (!target) throw httpError(404, 'Аккаунт не найден');
    if (action === 'stars') {
      if (!Number.isSafeInteger(body.amount) || body.amount < 1 || body.amount > MAX_STARS) {
        throw httpError(400, `Введите целое число от 1 до ${MAX_STARS}`);
      }
      if (target.balance + body.amount > Number.MAX_SAFE_INTEGER) {
        throw httpError(400, 'Баланс превысит допустимое значение');
      }
      db.prepare('UPDATE users SET balance = balance + ? WHERE username = ?')
        .run(body.amount, targetName);
    } else if (action === 'gift') {
      const count = body.count ?? 1;
      if (!Number.isSafeInteger(count) || count < 1 || count > 1000) {
        throw httpError(400, 'Количество подарков должно быть целым числом от 1 до 1000');
      }
      const gift = getGift(body.giftId);
      const inventory = JSON.parse(target.inventory);
      if (inventory.length + count > 100_000) {
        throw httpError(400, 'В инвентаре недостаточно места для этих подарков');
      }
      inventory.push(...Array(count).fill(gift.id));
      db.prepare('UPDATE users SET inventory = ? WHERE username = ?')
        .run(JSON.stringify(inventory), targetName);
    } else {
      if (typeof body.enabled !== 'boolean') {
        throw httpError(400, 'Не указано новое состояние прав администратора');
      }
      if (!body.enabled && target.telegram_id === configuredAdminTelegramId()) {
        throw httpError(400, 'Нельзя снять права с основного администратора');
      }
      if (!body.enabled) {
        const adminCount = db.prepare('SELECT COUNT(*) AS count FROM users WHERE is_admin = 1').get().count;
        if (target.is_admin && adminCount <= 1) {
          throw httpError(400, 'Нельзя снять права с последнего администратора');
        }
      }
      db.prepare('UPDATE users SET is_admin = ? WHERE username = ?')
        .run(body.enabled ? 1 : 0, targetName);
    }
    return json(res, 200, { ok: true });
  }

  if (method === 'POST' && path === '/api/admin/cases') {
    requireAdmin(session);
    const body = await readBody(req);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const price = body.price;
    const items = body.items;
    const preview = parseCasePreview(body.preview);
    if (!name || name.length > 24) throw httpError(400, 'Название кейса: от 1 до 24 символов');
    if (!Number.isSafeInteger(price) || price < 1 || price > MAX_STARS) {
      throw httpError(400, 'Цена кейса должна быть целым числом больше нуля');
    }
    if (!Array.isArray(items) || !items.length || items.length > GIFTS.length + customGifts().length) {
      throw httpError(400, 'Выберите хотя бы один допустимый подарок');
    }
    for (const item of items) {
      if (!Array.isArray(item) || item.length !== 2 || typeof item[0] !== 'string') {
        throw httpError(400, 'Некорректный список подарков');
      }
      getGift(item[0]);
      if (!Number.isFinite(item[1]) || item[1] <= 0 || item[1] > 1_000_000_000) {
        throw httpError(400, 'Вес подарка должен быть больше нуля');
      }
    }
    const id = `c${randomBytes(12).toString('hex')}`;
    db.prepare(`
      INSERT INTO cases (id, name, em, price, items, preview, preview_type)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, name, String(body.em || '35').slice(0, 8), price, JSON.stringify(items),
      preview.data, preview.type);
    return json(res, 201, { ...stateFor(session), ok: true });
  }

  if (method === 'POST' && path === '/api/admin/gifts') {
    requireAdmin(session);
    const body = await readBody(req);
    if (!Number.isSafeInteger(body.value) || body.value < 1 || body.value > MAX_STARS) {
      throw httpError(400, `Стоимость подарка должна быть целым числом от 1 до ${MAX_STARS}`);
    }
    const imported = await importTelegramGift(body.url);
    const id = `gift_${randomBytes(12).toString('hex')}`;
    try {
      db.prepare(`
        INSERT INTO custom_gifts (id, name, value, upgrade_enabled, source_url, animation)
        VALUES (?, ?, ?, 1, ?, ?)
      `).run(id, imported.name, body.value, imported.sourceUrl, imported.animation);
    } catch (error) {
      if (error.code === 'ERR_SQLITE_CONSTRAINT_UNIQUE' || error.errcode === 2067) {
        throw httpError(409, 'Этот подарок уже добавлен');
      }
      throw error;
    }
    return json(res, 201, {
      gift: { id, n: imported.name, v: body.value, custom: true, upgradeEnabled: true },
    });
  }

  const giftActivationMatch = path.match(/^\/api\/admin\/gifts\/([A-Za-z0-9_-]+)\/active$/);
  if (method === 'POST' && giftActivationMatch) {
    requireAdmin(session);
    const body = await readBody(req);
    if (typeof body.enabled !== 'boolean') {
      throw httpError(400, 'Не указано состояние подарка в апгрейдере');
    }
    const result = db.prepare('UPDATE custom_gifts SET upgrade_enabled = ? WHERE id = ?')
      .run(body.enabled ? 1 : 0, giftActivationMatch[1]);
    if (!result.changes) throw httpError(404, 'Подарок не найден');
    return json(res, 200, { ok: true });
  }

  const deleteCaseMatch = path.match(/^\/api\/admin\/cases\/([^/]+)$/);
  if (method === 'POST' && deleteCaseMatch) {
    requireAdmin(session);
    const id = decodeURIComponent(deleteCaseMatch[1]);
    const result = db.prepare('DELETE FROM cases WHERE id = ?').run(id);
    if (!result.changes) throw httpError(404, 'Кейс не найден');
    return json(res, 200, { ...stateFor(session), ok: true });
  }

  throw httpError(404, 'Маршрут не найден');
}

const publicDir = dirname(fileURLToPath(import.meta.url));
const staticFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/app.css', ['app.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/client.js', ['client.js', 'text/javascript; charset=utf-8']],
  ['/cases.png', ['cases.png', 'image/png']],
  ['/upgrader.png', ['upgrader.png', 'image/png']],
  ['/lottie.min.js', ['node_modules/lottie-web/build/player/lottie.min.js', 'text/javascript; charset=utf-8']],
]);
const telegramToken = process.env.TELEGRAM_BOT_TOKEN;
const publicAppUrl = process.env.RENDER_EXTERNAL_URL
  ? new URL('/', process.env.RENDER_EXTERNAL_URL).toString()
  : null;

function telegramWebhookSecret() {
  return createHmac('sha256', 'ZovUpTelegramWebhook').update(telegramToken).digest('hex');
}

async function telegramApi(method, payload) {
  const response = await fetch(`https://api.telegram.org/bot${telegramToken}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const result = await response.json();
  if (!response.ok || !result.ok) {
    throw new Error(`Telegram ${method} failed: ${result.description || response.status}`);
  }
  return result.result;
}

async function configureTelegramBot() {
  if (!telegramToken) {
    console.warn('Telegram bot is not configured. Set TELEGRAM_BOT_TOKEN.');
    return;
  }
  if (!publicAppUrl) {
    console.warn('Telegram bot setup skipped because RENDER_EXTERNAL_URL is missing.');
    return;
  }
  if (new URL(publicAppUrl).protocol !== 'https:') {
    throw new Error('RENDER_EXTERNAL_URL must use HTTPS to configure the Telegram Mini App.');
  }
  await telegramApi('setChatMenuButton', {
    menu_button: {
      type: 'web_app',
      text: 'Играть',
      web_app: { url: publicAppUrl },
    },
  });
  await telegramApi('setWebhook', {
    url: new URL('/telegram/webhook', publicAppUrl).toString(),
    secret_token: telegramWebhookSecret(),
    allowed_updates: ['message'],
  });
  console.log('Configured the Telegram Mini App button and /start webhook.');
}

async function handleTelegramWebhook(req, res) {
  if (!telegramToken || !publicAppUrl) {
    throw httpError(503, 'Telegram bot is not configured');
  }
  const received = req.headers['x-telegram-bot-api-secret-token'];
  const expected = Buffer.from(telegramWebhookSecret());
  const actual = typeof received === 'string' ? Buffer.from(received) : Buffer.alloc(0);
  if (typeof received !== 'string'
    || actual.length !== expected.length
    || !timingSafeEqual(actual, expected)) {
    throw httpError(403, 'Недействительный Telegram webhook');
  }
  const update = await readBody(req);
  const message = update.message;
  if (message?.chat?.type !== 'private' || typeof message.text !== 'string'
    || !/^\/start(?:@[A-Za-z0-9_]+)?(?:\s|$)/.test(message.text)
    || !Number.isSafeInteger(message.chat.id)) {
    return json(res, 200, { ok: true });
  }
  await telegramApi('sendMessage', {
    chat_id: message.chat.id,
    text: 'Нажми кнопку ниже, чтобы открыть ZovUp.',
    reply_markup: {
      inline_keyboard: [[{ text: 'Играть', web_app: { url: publicAppUrl } }]],
    },
  });
  return json(res, 200, { ok: true });
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (url.pathname === '/telegram/webhook' && req.method === 'POST') {
      return await handleTelegramWebhook(req, res);
    }
    if (req.method === 'GET' && url.pathname === '/healthz') {
      return json(res, 200, { status: 'ok' });
    }
    if (url.pathname.startsWith('/api/')) {
      return await handleApi(req, res, url);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return json(res, 405, { error: 'Метод не поддерживается' });
    }
    const file = staticFiles.get(url.pathname);
    if (!file) return json(res, 404, { error: 'Страница не найдена' });
    const contents = readFileSync(join(publicDir, file[0]));
    res.writeHead(200, {
      'Content-Type': file[1],
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
    });
    res.end(req.method === 'HEAD' ? undefined : contents);
  } catch (error) {
    if (res.headersSent) {
      res.destroy(error);
      return;
    }
    const status = error.status || 500;
    if (status >= 500) console.error(error);
    json(res, status, { error: status >= 500 ? 'Внутренняя ошибка сервера' : error.message });
  }
});

const adminTelegramId = process.env.ZOVUP_ADMIN_TELEGRAM_ID?.trim();
if (adminTelegramId && adminTelegramId !== '0' && !/^\d{1,20}$/.test(adminTelegramId)) {
  throw new Error('ZOVUP_ADMIN_TELEGRAM_ID must contain a numeric Telegram user ID.');
}
const adminTelegramUsername = process.env.ZOVUP_ADMIN_TELEGRAM_USERNAME?.trim().replace(/^@/, '');
if (adminTelegramUsername && !/^[A-Za-z0-9_]{5,32}$/.test(adminTelegramUsername)) {
  throw new Error('ZOVUP_ADMIN_TELEGRAM_USERNAME must contain a valid Telegram username.');
}
if (!configuredAdminTelegramId() && !adminTelegramUsername) {
  console.warn('No administrator configured. Set ZOVUP_ADMIN_TELEGRAM_ID or ZOVUP_ADMIN_TELEGRAM_USERNAME.');
}
server.listen(PORT, '0.0.0.0', () => {
  console.log(`ZovUp is available at http://localhost:${PORT}`);
});
configureTelegramBot().catch(error => {
  console.error('Could not configure the Telegram bot:', error);
});
