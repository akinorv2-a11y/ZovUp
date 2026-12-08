let DB = { user: null, cases: [], accounts: [] };
let view = 'cases', cid = null, busy = false, mode = 'login', err = '';
let upS = [], upB = 0, upT = null;
let fx = 0, bv = 0;
let soundEnabled = true, audioContext = null, soundWarningShown = false;

const me = () => DB.user;
const allC = () => DB.cases;
const stake = () => upS.reduce((sum, i) => sum + gm(me().inv[i]).v, 0) + upB;
const upChance = () => upT ? Math.min(.85, stake() / gm(upT).v * .88) : 0;

async function api(path, body) {
  const response = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    credentials: 'same-origin',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('Сервер вернул некорректный ответ');
  }
  if (!response.ok) {
    const error = new Error(data.error || 'Не удалось выполнить запрос');
    error.status = response.status;
    throw error;
  }
  return data;
}

function applyState(data) {
  DB.user = data.user;
  DB.cases = data.cases;
}

async function refreshState() {
  applyState(await api('/api/state'));
}

function toast(text) {
  const element = $('#ts');
  element.textContent = text;
  element.className = 'on';
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => element.className = '', 2600);
}

function playSound(effect) {
  if (!soundEnabled) return;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) {
    if (!soundWarningShown) toast('Браузер не поддерживает звуковые эффекты');
    soundWarningShown = true;
    return;
  }
  const notes = {
    click: [[520, .045]],
    open: [[330, .09], [440, .1], [587, .14]],
    win: [[523, .1], [659, .12], [784, .2]],
    lose: [[370, .12], [294, .22]],
    sale: [[880, .07], [1046, .13]],
    error: [[240, .17]],
  }[effect];
  if (!notes) return;
  try {
    if (!audioContext) audioContext = new AudioContextClass();
    if (audioContext.state === 'suspended') {
      audioContext.resume().catch(error => {
        console.error('Could not resume audio playback:', error);
        toast('Не удалось включить звук');
      });
    }
    let offset = 0;
    for (const [frequency, duration] of notes) {
      const start = audioContext.currentTime + offset;
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(.0001, start);
      gain.gain.exponentialRampToValueAtTime(.08, start + .01);
      gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start(start);
      oscillator.stop(start + duration + .01);
      offset += duration * .72;
    }
  } catch (error) {
    console.error('Could not play sound effect:', error);
    toast('Не удалось воспроизвести звук');
  }
}

function toggleSound() {
  soundEnabled = !soundEnabled;
  render();
  toast(soundEnabled ? 'Звук включён' : 'Звук выключен');
}

document.addEventListener('click', event => {
  if (event.target.closest('button, .cc')) playSound('click');
}, true);

function pc(probability) {
  const value = probability * 100;
  const text = value >= 1 ? value.toFixed(1) : value >= .001 ? value.toFixed(3) : value.toFixed(7);
  return (text.includes('.') ? text.replace(/\.?0+$/, '') : text) + '%';
}

function card(gift, extra = '', classes = '') {
  return `<div class="it r${rar(gift.v)} ${classes}"><div class="e">${ic(gift.id)}</div><div class="n">${gift.n}</div><div class="v">★ ${fmt(gift.v)}</div>${extra}</div>`;
}

function pulse() {
  if (!me()) return;
  const balance = $('.bl');
  if (!balance) return;
  const target = me().b, from = bv, start = performance.now();
  balance.classList.remove('pl');
  void balance.offsetWidth;
  balance.classList.add('pl');
  (function animate(now) {
    const progress = Math.min(1, (now - start) / 700);
    bv = Math.round(from + (target - from) * progress);
    const element = $('#bal');
    if (element) element.textContent = fmt(bv);
    if (progress < 1) requestAnimationFrame(animate);
  })(start);
}

function boom() {
  const canvas = $('#cf'), context = canvas.getContext('2d');
  canvas.width = innerWidth;
  canvas.height = innerHeight;
  const particles = [...Array(140)].map(() => ({
    x: canvas.width / 2, y: canvas.height / 2,
    vx: (Math.random() - .5) * 16, vy: Math.random() * -14 - 3,
    size: 4 + Math.random() * 6, color: `hsl(${Math.random() * 360},90%,60%)`,
  }));
  let frames = 0;
  (function animate() {
    context.clearRect(0, 0, canvas.width, canvas.height);
    particles.forEach(particle => {
      particle.x += particle.vx;
      particle.y += particle.vy;
      particle.vy += .35;
      context.fillStyle = particle.color;
      context.fillRect(particle.x, particle.y, particle.size, particle.size);
    });
    if (++frames < 110) requestAnimationFrame(animate);
    else context.clearRect(0, 0, canvas.width, canvas.height);
  })();
}

async function go(nextView, id) {
  if (busy) return;
  if (nextView === 'adm') {
    try {
      DB.accounts = (await api('/api/admin/accounts')).accounts;
    } catch (error) {
      toast(error.message);
      return;
    }
  }
  fx = 1;
  view = nextView;
  cid = id || null;
  upS = [];
  upB = 0;
  upT = null;
  render();
}

function render() {
  if (!me()) {
    $('#app').innerHTML = authV();
    return;
  }
  if (view === 'adm' && !me().a) view = 'cases';
  const user = me();
  const tabs = [['cases', 'Кейсы'], ['up', 'Апгрейдер'], ['inv', 'Инвентарь'], ['prof', 'Профиль']];
  if (user.a) tabs.push(['adm', 'Админ']);
  const selectedTab = view === 'case' ? 'cases' : view;
  let html = `<header><b class="lg">ZovUp</b><nav>${tabs.map(([id, title]) => `<button class="${id === selectedTab ? 'on' : ''}" onclick="go('${id}')">${title}</button>`).join('')}</nav><div class="bl">★ <span id="bal">${fmt(user.b)}</span></div><button type="button" aria-pressed="${soundEnabled}" onclick="toggleSound()">${soundEnabled ? '🔊 Звук' : '🔇 Звук'}</button></header>`;
  const page = view === 'cases' ? casesV()
    : view === 'case' ? caseV()
      : view === 'up' ? upV()
        : view === 'inv' ? invV()
          : view === 'prof' ? profV() : admV();
  html += `<div class="${fx ? 'vw' : ''}">${page}</div>`;
  fx = 0;
  bv = user.b;
  $('#app').innerHTML = html;
}

function authV() {
  return `<div class="pnl auth"><div class="row" style="justify-content:space-between"><h1 class="lg" style="font-size:32px">ZovUp</h1><button type="button" aria-pressed="${soundEnabled}" onclick="toggleSound()">${soundEnabled ? '🔊 Звук' : '🔇 Звук'}</button></div><p class="mu">Кейсы и апгрейдер с подарками за виртуальные звёзды. Настоящих денег здесь нет.</p>
<div class="tabs"><button class="${mode === 'login' ? 'on' : ''}" onclick="mode='login';err='';render()">Вход</button><button class="${mode === 'reg' ? 'on' : ''}" onclick="mode='reg';err='';render()">Регистрация</button></div>
<label>Логин</label><input id="lu" maxlength="16" autocomplete="username"><label>Пароль</label><input id="lp" type="password" autocomplete="${mode === 'reg' ? 'new-password' : 'current-password'}">
${mode === 'reg' ? '<label>Повторите пароль</label><input id="lp2" type="password" autocomplete="new-password">' : ''}
<div class="err">${esc(err)}</div><button class="pri" style="width:100%;margin-top:6px" onclick="auth()">${mode === 'reg' ? 'Создать аккаунт' : 'Войти'}</button></div>`;
}

async function auth() {
  const username = $('#lu').value.trim(), password = $('#lp').value;
  if (!/^[\p{L}\p{N}_-]{3,16}$/u.test(username)) {
    err = 'Логин: от 3 до 16 букв, цифр, дефисов или подчёркиваний';
    return renderAuthWithValues(username, password);
  }
  if (password.length < 8) {
    err = 'Пароль: минимум 8 символов';
    return renderAuthWithValues(username, password);
  }
  if (mode === 'reg' && $('#lp2').value !== password) {
    err = 'Пароли не совпадают';
    return renderAuthWithValues(username, password);
  }
  try {
    applyState(await api(mode === 'reg' ? '/api/register' : '/api/login', { username, password }));
    err = '';
    view = 'cases';
    render();
    playSound('win');
    toast(mode === 'reg' ? 'Добро пожаловать! Начислено ★ 1 000' : `С возвращением, ${username}`);
  } catch (error) {
    playSound('error');
    err = error.message;
    renderAuthWithValues(username, password);
  }
}

function renderAuthWithValues(username, password) {
  render();
  $('#lu').value = username;
  $('#lp').value = password;
}

function casesV() {
  return `<h2>Кейсы</h2><div class="grid cg">${allC().map(box => {
    const top = [...box.items].map(item => gm(item[0])).sort((a, b) => b.v - a.v).slice(0, 5);
    return `<div class="pnl cc" onclick="go('case','${esc(box.id)}')"><div class="big">${cbox(box, 72)}</div><b>${esc(box.name)}</b><div class="prev">${top.map(gift => ic(gift.id, 26)).join('')}</div><div class="v" style="color:var(--gd)">★ ${fmt(box.price)}</div></div>`;
  }).join('')}</div>`;
}

function caseV() {
  const box = allC().find(item => item.id === cid);
  if (!box) return casesV();
  const totalWeight = box.items.reduce((sum, item) => sum + item[1], 0);
  return `<button onclick="go('cases')">← Назад</button><h2 style="margin-top:12px;display:flex;align-items:center;gap:10px">${cbox(box, 34)} ${esc(box.name)}</h2><div class="cbx" id="cbx">${cbox(box, 96)}</div>
<div class="rl"><div class="tk" id="tk">${[...Array(6)].map(() => card(gm(box.items[0][0]))).join('')}</div></div>
<div class="row"><button class="pri" id="ob" onclick="openC('${esc(box.id)}')">Открыть за ★ ${fmt(box.price)}</button></div>
<h3>Что может выпасть</h3><div class="grid">${[...box.items].sort((a, b) => b[1] - a[1]).map(item => card(gm(item[0]), `<small>${pc(item[1] / totalWeight)}</small>`)).join('')}</div>`;
}

async function openC(id) {
  if (busy) return;
  playSound('open');
  busy = true;
  $('#ob').disabled = true;
  let result;
  try {
    result = await api('/api/cases/open', { caseId: id });
    applyState(result);
    pulse();
  } catch (error) {
    busy = false;
    toast(error.message);
    if (error.status === 401) await endSession();
    else await refreshState().catch(() => {});
    render();
    return;
  }
  const gift = gm(result.prizeId);
  const box = allC().find(item => item.id === id);
  const winnerIndex = 38;
  const track = $('#tk');
  track.style.transition = 'none';
  track.style.transform = 'translateX(0)';
  track.innerHTML = [...Array(46)].map((_, index) =>
    card(index === winnerIndex ? gift : gm(box.items[index % box.items.length][0]))).join('');
  void track.offsetWidth;
  const trackWidth = track.parentElement.clientWidth;
  const offset = winnerIndex * 116 + 58 - trackWidth / 2 + (Math.random() * 70 - 35);
  track.style.transition = 'transform 5.5s cubic-bezier(.1,.75,.12,1)';
  track.style.transform = `translateX(${-offset}px)`;
  $('#cbx').classList.add('shk');
  setTimeout(() => {
    busy = false;
    if ($('#cbx')) $('#cbx').classList.remove('shk');
    playSound('win');
    modal(gift, box.price);
  }, 5700);
}

function modal(gift, price, message) {
  const overlay = document.createElement('div');
  overlay.className = 'ov';
  overlay.innerHTML = `<div class="md r${rar(gift.v)}"><div class="rays"></div><h3 style="margin:0 0 6px">${message || 'Вам выпало'}</h3><div class="e">${ic(gift.id)}</div><b>${gift.n}</b><div class="v" style="color:var(--gd);margin:6px 0 16px">★ ${fmt(gift.v)}</div><div class="row" style="justify-content:center"><button class="pri" id="mk">Забрать</button>${message && message.startsWith('Не') ? '' : '<button id="ms">Продать</button>'}</div></div>`;
  document.body.appendChild(overlay);
  if (gift.v >= 100 || gift.v > price) boom();
  $('#mk').onclick = () => { overlay.remove(); render(); };
  const sellButton = $('#ms');
  if (sellButton) sellButton.onclick = async () => {
    overlay.remove();
    await sell(gift.id);
  };
}

async function sell(id) {
  const index = me().inv.lastIndexOf(id);
  if (index >= 0) await sellI(index);
}

function invV() {
  const user = me();
  if (!user.inv.length) return '<h2>Инвентарь</h2><div class="pnl mu">Пока пусто. Откройте кейс на вкладке «Кейсы».</div>';
  const total = user.inv.reduce((sum, id) => sum + gm(id).v, 0);
  return `<h2>Инвентарь</h2><div class="row" style="margin-bottom:12px"><span class="mu">Всего: ${user.inv.length} шт. на ★ ${fmt(total)}</span><button class="dng" onclick="sellAll()">Продать всё</button></div><div class="grid">${user.inv.map((id, index) => card(gm(id), `<button style="margin-top:6px;padding:6px 10px" onclick="sellI(${index})">Продать</button>`)).join('')}</div>`;
}

async function sellI(index) {
  try {
    const result = await api('/api/items/sell', { index });
    applyState(result);
    pulse();
    playSound('sale');
    toast(`Продано за ★ ${fmt(result.value)}`);
    render();
  } catch (error) {
    toast(error.message);
    await refreshState().catch(() => {});
    render();
  }
}

async function sellAll() {
  try {
    const result = await api('/api/items/sell', { all: true });
    applyState(result);
    pulse();
    playSound('sale');
    toast(`Продано всё за ★ ${fmt(result.value)}`);
    render();
  } catch (error) {
    toast(error.message);
    await refreshState().catch(() => {});
    render();
  }
}

function validT() {
  if (upT && (!stake() || gm(upT).v <= stake())) upT = null;
}

function upV() {
  const user = me(), currentStake = stake(), chance = upChance(), circle = 2 * Math.PI * 80;
  return `<h2>Апгрейдер</h2><div class="up"><div class="pnl"><b>Ваши предметы <span class="mu">${upS.length}/3</span></b><div class="grid" style="margin-top:8px">${user.inv.length ? user.inv.map((id, index) => card(gm(id), '', `clk ${upS.includes(index) ? 'sel' : ''}" onclick="togUp(${index})`)).join('') : '<span class="mu">Нет предметов</span>'}</div>
<label>Добавить звёзды с баланса</label><input type="number" min="0" max="${user.b}" value="${upB}" onchange="setB(this.value)"><div class="row" style="margin-top:8px"><button onclick="addB(10)">+10</button><button onclick="addB(100)">+100</button><button onclick="addB(1000)">+1000</button><button onclick="addB(-1)">Всё</button><button onclick="addB(0)">Сброс</button></div></div>
<div class="pnl wh"><svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="80" fill="none" stroke="var(--pn2)" stroke-width="18"/><circle cx="100" cy="100" r="80" fill="none" stroke="var(--tl)" stroke-width="18" stroke-dasharray="${chance * circle} ${circle}" transform="rotate(-90 100 100)"/><g id="nd"><line x1="100" y1="100" x2="100" y2="14" stroke="var(--gd)" stroke-width="5" stroke-linecap="round"/></g><circle cx="100" cy="100" r="9" fill="var(--gd)"/><text x="100" y="150" text-anchor="middle" fill="var(--tx)" style="font:800 16px Manrope,sans-serif">${chance ? pc(chance) : '—'}</text></svg>
<div class="stk">Ставка: ★ ${fmt(currentStake)}${upT && currentStake ? ` · ×${(gm(upT).v / currentStake).toFixed(2)}` : ''}</div><button class="pri" id="ub" onclick="spin()" ${chance ? '' : 'disabled'}>Апгрейд</button><p class="mu" style="font-size:13px">До 3 предметов плюс звёзды. Проигрыш от ★ 150 возвращает 2% кешбеком.</p></div>
<div class="pnl"><b>Цель</b><div class="grid" style="margin-top:8px">${G.filter(gift => gift.v > currentStake).map(gift => card(gift, '', `clk ${gift.id === upT ? 'sel' : ''}" onclick="selT('${gift.id}')`)).join('')}</div></div></div>`;
}

function togUp(index) {
  if (busy) return;
  const selectedIndex = upS.indexOf(index);
  if (selectedIndex >= 0) upS.splice(selectedIndex, 1);
  else if (upS.length < 3) upS.push(index);
  else { toast('Максимум 3 предмета'); return; }
  validT();
  render();
}

function setB(value) {
  if (busy) return;
  upB = Math.max(0, Math.min(me().b, Math.floor(+value) || 0));
  validT();
  render();
}

function addB(amount) {
  if (busy) return;
  upB = amount < 0 ? me().b : amount === 0 ? 0 : Math.min(me().b, upB + amount);
  validT();
  render();
}

function selT(id) {
  if (busy) return;
  if (!stake()) { toast('Добавьте предметы или звёзды'); return; }
  upT = id;
  render();
}

async function spin() {
  const chance = upChance();
  if (!chance || busy) return;
  const ids = upS.map(index => me().inv[index]);
  const target = gm(upT);
  busy = true;
  playSound('open');
  $('#ub').disabled = true;
  let result;
  try {
    result = await api('/api/upgrades', {
      itemIndexes: upS,
      balanceAmount: upB,
      targetId: target.id,
    });
    applyState(result);
    pulse();
  } catch (error) {
    busy = false;
    playSound('error');
    toast(error.message);
    await refreshState().catch(() => {});
    upS = [];
    upB = 0;
    upT = null;
    render();
    return;
  }
  const angle = result.won
    ? chance * 360 * (.1 + .8 * Math.random())
    : chance * 360 + (1 - chance) * 360 * (.05 + .9 * Math.random());
  void $('#nd').getBoundingClientRect();
  $('#nd').style.transform = `rotate(${360 * 6 + angle}deg)`;
  setTimeout(() => {
    busy = false;
    upS = [];
    upB = 0;
    upT = null;
    if (result.won) {
      playSound('win');
      modal(gm(result.prizeId), 0, 'Апгрейд удался!');
    } else {
      playSound('lose');
      lose(result.itemIds, result.stake, result.cashback);
    }
  }, 4300);
}

function lose(ids, amount, cashback) {
  const overlay = document.createElement('div');
  overlay.className = 'ov';
  overlay.innerHTML = `<div class="md r0 lost"><div class="rays"></div><h3 style="margin:0">Не повезло</h3><div class="burn">${ids.map(id => ic(id, 64)).join('')}</div><p style="margin:4px 0 8px">Сгорело на ★ ${fmt(amount)}</p>${cashback ? `<div class="cb">Кешбек 2%: +★ ${fmt(cashback)}</div><br>` : ''}<button class="pri" id="mk">Понятно</button></div>`;
  document.body.appendChild(overlay);
  $('#mk').onclick = () => { overlay.remove(); render(); };
}

function profV() {
  const user = me();
  return `<h2>Профиль</h2><div class="pnl"><div class="row"><div class="av">${user.av}</div><div><b style="font-size:18px">${esc(user.username)}</b><div class="mu">${user.a ? 'Администратор' : 'Игрок'}</div></div></div>
<div class="avs row" style="margin-top:12px">${['🦊', '🐸', '🐼', '🦁', '👾', '🤖', '🐯', '🦄'].map(avatar => `<button onclick="setAv('${avatar}')">${avatar}</button>`).join('')}</div></div>
<div class="two"><div class="pnl"><b>Статистика</b><p class="mu">Баланс: ★ ${fmt(user.b)}<br>Открыто кейсов: ${user.op}<br>Удачных апгрейдов: ${user.uw}<br>Кешбек получено: ★ ${fmt(user.cb || 0)}<br>Предметов: ${user.inv.length}</p></div>
<div class="pnl"><b>Сменить пароль</b><label>Текущий пароль</label><input id="cpw" type="password" autocomplete="current-password"><label>Новый пароль</label><input id="np" type="password" autocomplete="new-password"><button style="margin-top:8px" onclick="chPw()">Сохранить</button></div></div>
<div class="pnl row"><button class="dng" onclick="logout()">Выйти</button></div>`;
}

async function setAv(avatar) {
  try {
    applyState(await api('/api/profile/avatar', { avatar }));
    render();
  } catch (error) {
    toast(error.message);
  }
}

async function chPw() {
  const currentPassword = $('#cpw').value, newPassword = $('#np').value;
  if (newPassword.length < 8) { toast('Пароль: минимум 8 символов'); return; }
  try {
    await api('/api/profile/password', { currentPassword, newPassword });
    toast('Пароль изменён');
    render();
  } catch (error) {
    toast(error.message);
  }
}

async function logout() {
  try {
    await api('/api/logout', {});
  } catch (error) {
    toast(error.message);
  }
  await endSession();
}

async function endSession() {
  DB.user = null;
  DB.cases = [];
  DB.accounts = [];
  view = 'cases';
  mode = 'login';
  render();
}

function admV() {
  const accounts = DB.accounts || [];
  return `<h2>Админ-панель</h2><div class="pnl"><b>Аккаунты (${accounts.length})</b><label>Поиск аккаунта</label><input id="accountSearch" placeholder="Логин" oninput="filterAccounts()"><div class="account-table-wrap"><table class="account-table" style="width:100%;border-collapse:collapse;min-width:760px;margin-top:8px"><thead><tr><th align="left">Аккаунт</th><th align="left">Баланс</th><th align="left">Предметы</th><th align="left">Кейсы</th><th align="left">Роль</th><th align="left">Операции</th></tr></thead><tbody id="accountRows">${accountRows(accounts)}</tbody></table></div></div>
<div class="pnl"><b>Создать свой кейс</b><div class="two"><div><label>Название</label><input id="cn" maxlength="24" placeholder="Мой кейс"></div><div><label>Цена в ★</label><input id="cp" type="number" min="1" value="100"></div></div>
<label>Цвет коробки</label><select id="ce">${[['Оранжевый', 35], ['Красный', 350], ['Синий', 215], ['Фиолетовый', 275], ['Зелёный', 140], ['Бирюзовый', 175]].map(([name, color]) => `<option value="${color}">${name}</option>`).join('')}</select>
<label>Подарки и вес шанса (чем больше число, тем чаще выпадает)</label>${G.map(gift => `<div class="gr"><input type="checkbox" id="k_${gift.id}"><span style="flex:1;display:flex;align-items:center;gap:8px">${ic(gift.id, 26)} ${gift.n} <span class="mu">★ ${fmt(gift.v)}</span></span><input type="number" min="0.00001" step="any" id="w_${gift.id}" value="10"></div>`).join('')}
<button class="pri" style="margin-top:10px" onclick="mkCase()">Создать кейс</button></div>
<div class="pnl"><b>Свои кейсы</b>${DB.cases.filter(box => box.id !== 'start').length ? DB.cases.filter(box => box.id !== 'start').map(box => `<div class="gr"><span style="flex:1">${cbox(box, 24)} ${esc(box.name)} — ★ ${fmt(box.price)}</span><button class="dng" style="padding:6px 10px" onclick="delC('${esc(box.id)}')">Удалить</button></div>`).join('') : '<p class="mu">Пока нет своих кейсов.</p>'}</div>`;
}

function accountRows(accounts) {
  return accounts.map((account, index) => {
    const roleAction = account.username === me().username ? '' : `<button onclick="setAdmin(this.dataset.user,${!account.is_admin})" data-user="${esc(account.username)}">${account.is_admin ? 'Снять админа' : 'Выдать админа'}</button>`;
    return `<tr data-account-row data-username="${esc(account.username)}" style="border-top:1px solid var(--bd)">
<td data-label="Аккаунт" style="padding:10px 6px">${account.avatar} ${esc(account.username)}</td><td data-label="Баланс">★ ${fmt(account.balance)}</td><td data-label="Предметы">${account.inventory_count}</td><td data-label="Кейсы">${account.opened} / ${account.upgrades_won}</td><td data-label="Роль">${account.is_admin ? 'Администратор' : 'Игрок'}</td>
<td data-label="Операции" style="padding:8px 4px"><div class="row"><input id="stars_${index}" type="number" min="1" max="1000000000" value="1000" style="width:110px"><button onclick="grantStars(this.dataset.user,${index})" data-user="${esc(account.username)}">Зачислить ★</button>
<select id="gift_${index}" style="width:150px">${G.map(gift => `<option value="${gift.id}">${gift.n}</option>`).join('')}</select><button onclick="grantGift(this.dataset.user,${index})" data-user="${esc(account.username)}">Подарок</button>
<input id="password_${index}" type="password" minlength="8" maxlength="128" placeholder="Новый пароль" autocomplete="new-password" style="width:150px"><button onclick="resetPassword(this.dataset.user,${index})" data-user="${esc(account.username)}">Сбросить пароль</button>${roleAction}</div></td></tr>`;
  }).join('');
}

function filterAccounts() {
  const query = $('#accountSearch').value.trim().toLocaleLowerCase();
  document.querySelectorAll('[data-account-row]').forEach(row => {
    row.hidden = !row.dataset.username.toLocaleLowerCase().includes(query);
  });
}

async function adminAction(path, body, successMessage) {
  try {
    const result = await api(path, body);
    if (result.user) applyState(result);
    DB.accounts = (await api('/api/admin/accounts')).accounts;
    render();
    playSound('win');
    toast(successMessage);
  } catch (error) {
    playSound('error');
    toast(error.message);
  }
}

async function grantStars(username, index) {
  const amount = Number($(`#stars_${index}`).value);
  await adminAction(`/api/admin/accounts/${encodeURIComponent(username)}/stars`, { amount }, `Зачислено ★ ${fmt(amount)} аккаунту ${username}`);
}

async function grantGift(username, index) {
  const giftId = $(`#gift_${index}`).value;
  await adminAction(`/api/admin/accounts/${encodeURIComponent(username)}/gift`, { giftId }, `Подарок отправлен аккаунту ${username}`);
}

async function resetPassword(username, index) {
  const newPassword = $(`#password_${index}`).value;
  if (newPassword.length < 8) { toast('Новый пароль: минимум 8 символов'); return; }
  await adminAction(`/api/admin/accounts/${encodeURIComponent(username)}/password`, { newPassword }, `Пароль аккаунта ${username} сброшен; его сессии завершены`);
}

async function setAdmin(username, enabled) {
  const action = enabled ? 'выдать' : 'снять';
  await adminAction(
    `/api/admin/accounts/${encodeURIComponent(username)}/admin`,
    { enabled },
    `Права администратора: ${action} для ${username}`,
  );
}

async function mkCase() {
  const name = $('#cn').value.trim();
  const price = Math.floor(Number($('#cp').value));
  const items = G.filter(gift => $(`#k_${gift.id}`).checked)
    .map(gift => [gift.id, Number($(`#w_${gift.id}`).value)]);
  if (!name) { toast('Введите название'); return; }
  if (!(price > 0)) { toast('Цена должна быть больше нуля'); return; }
  if (!items.length) { toast('Выберите хотя бы один подарок'); return; }
  try {
    applyState(await api('/api/admin/cases', { name, price, em: $('#ce').value, items }));
    DB.accounts = (await api('/api/admin/accounts')).accounts;
    playSound('win');
    toast('Кейс создан — он на вкладке «Кейсы»');
    render();
  } catch (error) {
    playSound('error');
    toast(error.message);
  }
}

async function delC(id) {
  try {
    applyState(await api(`/api/admin/cases/${encodeURIComponent(id)}`, {}));
    DB.accounts = (await api('/api/admin/accounts')).accounts;
    playSound('sale');
    render();
  } catch (error) {
    playSound('error');
    toast(error.message);
  }
}

async function init() {
  try {
    await refreshState();
  } catch (error) {
    if (error.status !== 401) {
      $('#app').innerHTML = `<div class="pnl auth"><h2>Сервер недоступен</h2><p class="mu">${esc(error.message)}</p><button onclick="init()">Повторить</button></div>`;
      return;
    }
  }
  render();
}

init();
