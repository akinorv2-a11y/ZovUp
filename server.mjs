import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const PORT = Number(process.env.PORT || 4174);
const DB_PATH = resolve(process.env.ZOVUP_DB_PATH || 'data/zovup.sqlite');
const SESSION_DAYS = 7;
const MAX_STARS = 1_000_000_000;
const AVATARS = ['🦊', '🐸', '🐼', '🦁', '👾', '🤖', '🐯', '🦄'];
const GIFTS = [
  { id: 'teddy', n: 'Мишка', v: 15 }, { id: 'heart', n: 'Сердце', v: 25 },
  { id: 'rose', n: 'Роза', v: 50 }, { id: 'cake', n: 'Торт', v: 75 },
  { id: 'diamond', n: 'Алмаз', v: 100 }, { id: 'rocket', n: 'Ракета', v: 150 },
  { id: 'trophy', n: 'Кубок', v: 250 }, { id: 'ring', n: 'Кольцо', v: 500 },
  { id: 'champ', n: 'Шампанское', v: 1000 },
  { id: 'pepe', n: 'Редкий Пепе', v: 5000000 },
];
const DEFAULT_CASE = {
  id: 'start',
  name: 'Стартовый кейс',
  em: '35',
  price: 50,
  items: [['teddy', 40], ['heart', 25], ['rose', 15], ['cake', 10],
    ['diamond', 6], ['rocket', 3], ['trophy', 0.9], ['ring', 0.09],
    ['champ', 0.02], ['pepe', 0.00002]],
};

mkdirSync(dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);
const usersTable = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'users'").get();
if (usersTable) {
  const columns = db.prepare('PRAGMA table_info(users)').all();
  if (!columns.some(column => column.name === 'telegram_id')) {
    db.exec('DROP TABLE IF EXISTS sessions; DROP TABLE users;');
    console.log('Removed legacy password accounts for Telegram login.');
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
    items TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    username TEXT NOT NULL REFERENCES users(username) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS sessions_username_idx ON sessions(username);
`);
db.prepare('INSERT OR IGNORE INTO cases (id, name, em, price, items) VALUES (?, ?, ?, ?, ?)')
  .run(DEFAULT_CASE.id, DEFAULT_CASE.name, DEFAULT_CASE.em, DEFAULT_CASE.price, JSON.stringify(DEFAULT_CASE.items));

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
  const adminTelegramId = process.env.ZOVUP_ADMIN_TELEGRAM_ID?.trim();
  if (adminTelegramId && adminTelegramId !== '0' && !/^\d{1,20}$/.test(adminTelegramId)) {
    throw new Error('ZOVUP_ADMIN_TELEGRAM_ID must contain a numeric Telegram user ID.');
  }
  const isAdmin = telegramId === adminTelegramId ? 1 : 0;
  const telegramUsername = typeof telegramUser.username === 'string'
    ? telegramUser.username.slice(0, 32)
    : null;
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
  return {
    user: userView(db.prepare('SELECT * FROM users WHERE username = ?').get(session.username)),
    cases: db.prepare('SELECT * FROM cases ORDER BY rowid').all().map(row => ({
      ...row,
      price: Number(row.price),
      items: JSON.parse(row.items),
    })),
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
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (Buffer.byteLength(text) > 65536) throw httpError(413, 'Слишком большой запрос');
  }
  if (!text) return {};
  try {
    const body = JSON.parse(text);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return body;
  } catch {
    throw httpError(400, 'Некорректный JSON');
  }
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
  if (!gift) throw httpError(400, 'Неизвестный подарок');
  return gift;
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

  if (method === 'GET' && path === '/api/state') {
    return json(res, 200, stateFor(requireUser(session)));
  }

  if (method === 'POST' && path === '/api/telegram/auth') {
    const body = await readBody(req);
    const telegramUser = telegramUserFromInitData(body.initData);
    const username = upsertTelegramUser(telegramUser);
    return json(res, 200, stateFor({ username }), { 'Set-Cookie': sessionCookie(username) });
  }

  if (method === 'POST' && path === '/api/logout') {
    if (session) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(session.tokenHash);
    return json(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader('', 0) });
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
    const opened = transaction(() => {
      const box = db.prepare('SELECT * FROM cases WHERE id = ?').get(body.caseId);
      const user = currentUser(session);
      if (!box) throw httpError(404, 'Кейс не найден');
      if (user.balance < box.price) throw httpError(400, 'Не хватает звёзд');
      const prizeId = weightedPick(JSON.parse(box.items));
      const inventory = JSON.parse(user.inventory);
      inventory.push(prizeId);
      db.prepare(`
        UPDATE users SET balance = balance - ?, inventory = ?, opened = opened + 1
        WHERE username = ?
      `).run(box.price, JSON.stringify(inventory), session.username);
      return prizeId;
    });
    return json(res, 200, { ...stateFor(session), prizeId: opened });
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
    if (!Array.isArray(body.itemIndexes) || body.itemIndexes.length > 3
      || body.itemIndexes.some(index => !Number.isInteger(index))
      || new Set(body.itemIndexes).size !== body.itemIndexes.length) {
      throw httpError(400, 'Выберите не более трёх разных предметов');
    }
    if (!Number.isSafeInteger(body.balanceAmount) || body.balanceAmount < 0) {
      throw httpError(400, 'Некорректное количество звёзд');
    }
    const target = getGift(body.targetId);
    const result = transaction(() => {
      const user = currentUser(session);
      const inventory = JSON.parse(user.inventory);
      if (body.balanceAmount > user.balance) throw httpError(400, 'Не хватает звёзд');
      if (body.itemIndexes.some(index => index < 0 || index >= inventory.length)) {
        throw httpError(400, 'Предмет уже отсутствует в инвентаре');
      }
      const items = body.itemIndexes.map(index => inventory[index]);
      const stake = items.reduce((sum, id) => sum + getGift(id).v, 0) + body.balanceAmount;
      if (!stake || target.v <= stake) throw httpError(400, 'Цель должна быть дороже ставки');
      const chance = Math.min(0.85, stake / target.v * 0.88);
      const won = randomBytes(7).readUIntBE(0, 6) / 2 ** 48 < chance;
      body.itemIndexes.slice().sort((a, b) => b - a).forEach(index => inventory.splice(index, 1));
      let balance = user.balance - body.balanceAmount;
      let cashback = 0;
      if (won) {
        inventory.push(target.id);
      } else if (stake >= 150) {
        cashback = Math.max(1, Math.floor(stake * 0.02));
        balance += cashback;
      }
      db.prepare(`
        UPDATE users SET balance = ?, inventory = ?,
          upgrades_won = upgrades_won + ?, cashback = cashback + ?
        WHERE username = ?
      `).run(balance, JSON.stringify(inventory), won ? 1 : 0, cashback, session.username);
      return { won, prizeId: won ? target.id : null, itemIds: items, stake, cashback };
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
      const gift = getGift(body.giftId);
      const inventory = JSON.parse(target.inventory);
      inventory.push(gift.id);
      db.prepare('UPDATE users SET inventory = ? WHERE username = ?')
        .run(JSON.stringify(inventory), targetName);
    } else {
      if (typeof body.enabled !== 'boolean') {
        throw httpError(400, 'Не указано новое состояние прав администратора');
      }
      if (!body.enabled && target.telegram_id === process.env.ZOVUP_ADMIN_TELEGRAM_ID) {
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
    if (!name || name.length > 24) throw httpError(400, 'Название кейса: от 1 до 24 символов');
    if (!Number.isSafeInteger(price) || price < 1 || price > MAX_STARS) {
      throw httpError(400, 'Цена кейса должна быть целым числом больше нуля');
    }
    if (!Array.isArray(items) || !items.length || items.length > GIFTS.length) {
      throw httpError(400, 'Выберите от одного до десяти подарков');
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
    db.prepare('INSERT INTO cases (id, name, em, price, items) VALUES (?, ?, ?, ?, ?)')
      .run(id, name, String(body.em || '35').slice(0, 8), price, JSON.stringify(items));
    return json(res, 201, { ...stateFor(session), ok: true });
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
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/client.js', ['client.js', 'text/javascript; charset=utf-8']],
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
if (!adminTelegramId || adminTelegramId === '0') {
  console.warn('No administrator configured. Set ZOVUP_ADMIN_TELEGRAM_ID in the environment.');
}
server.listen(PORT, '0.0.0.0', () => {
  console.log(`ZovUp is available at http://localhost:${PORT}`);
});
configureTelegramBot().catch(error => {
  console.error('Could not configure the Telegram bot:', error);
});
