let DB = { user: null, cases: [], accounts: [], operations: [], bonusClaims: [], online: 0, adminSettings: null, bonuses: { dailyAmount:10, dailyCooldownHours:24, activityAmount:25, inviteAmount:50 } };
let view = 'cases', cid = null, busy = false;
let upS = [], upB = 0, upT = null;
let adminTargetUsername = null, adminGrantType = null, adminSearchQuery = '';
let casePreviewData = null;
let fx = 0, bv = 0;
let soundEnabled = true, audioContext = null, soundWarningShown = false;
const animationDataCache = new Map();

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
  if (Array.isArray(data.gifts)) G = data.gifts;
  if (Array.isArray(data.operations)) DB.operations = data.operations;
  if (Number.isFinite(data.online)) DB.online = data.online;
  if (data.bonuses) DB.bonuses = data.bonuses;
  if (Array.isArray(data.bonusClaims)) DB.bonusClaims = data.bonusClaims;
}

function loadCustomAnimation(element) {
  if (element.dataset.loading) return;
  element.dataset.loading = 'true';
  const url = element.dataset.tgs;
  const staticFrame = element.dataset.static === 'true';
  const reel = element.closest('.tk');
  if (!animationDataCache.has(url)) {
    animationDataCache.set(url, fetch(url, { credentials: 'same-origin' }).then(response => {
      if (!response.ok) throw new Error(`Не удалось загрузить анимацию (${response.status})`);
      if (!window.DecompressionStream) throw new Error('Браузер не поддерживает TGS-анимации');
      return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json();
    }));
  }
  animationDataCache.get(url).then(animationData => {
    if (!element.isConnected) return;
    if (!window.lottie) throw new Error('Не удалось загрузить проигрыватель анимаций');
    element.textContent = '';
    element.player = window.lottie.loadAnimation({
      container: element,
      renderer: 'svg',
      loop: !staticFrame,
      autoplay: !staticFrame && !reel,
      animationData: JSON.parse(JSON.stringify(animationData)),
    });
    if (staticFrame) {
      element.player.addEventListener('DOMLoaded', () => element.player?.goToAndStop(0, true), { once: true });
    } else if (reel) {
      element.player.addEventListener('DOMLoaded', () => {
        const viewport = reel.parentElement.getBoundingClientRect();
        const bounds = element.getBoundingClientRect();
        if (bounds.right >= viewport.left - 120 && bounds.left <= viewport.right + 120) {
          element.player?.play();
        }
      }, { once: true });
    }
  }).catch(error => {
    console.error('Could not render Telegram gift animation:', error);
    element.textContent = '🎁';
    if (!element.dataset.errorShown) {
      element.dataset.errorShown = 'true';
      toast('Не удалось загрузить анимацию подарка');
    }
  });
}

function initCustomAnimations(root = document) {
  const elements = root.querySelectorAll('.tgsticker[data-tgs]');
  if (root.matches?.('.tk') && window.IntersectionObserver) {
    root.animationObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          if (entry.target.player) entry.target.player.play();
          else loadCustomAnimation(entry.target);
        } else {
          entry.target.player?.pause();
        }
      }
    }, { root: root.parentElement, rootMargin: '0px 120px' });
    elements.forEach(element => root.animationObserver.observe(element));
    return;
  }
  elements.forEach(loadCustomAnimation);
}

function stopCustomAnimations(root) {
  root.animationObserver?.disconnect();
  for (const element of root.querySelectorAll('.tgsticker')) {
    element.player?.destroy();
    delete element.player;
  }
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

function formatBalance(stars) {
  const currency = localStorage.getItem('zovup_currency') || 'stars';
  if (currency === 'usd') return '$' + (stars / 10 * 0.13).toFixed(2);
  return '★ ' + fmt(stars);
}

document.addEventListener('click', event => {
  if (event.target.closest('button, .cc')) playSound('click');
}, true);

function pc(probability) {
  const value = probability * 100;
  const text = value >= 1 ? value.toFixed(1) : value >= .001 ? value.toFixed(3) : value.toFixed(7);
  return (text.includes('.') ? text.replace(/\.?0+$/, '') : text) + '%';
}

function card(gift, extra = '', classes = '', animate = true, staticFrame = false) {
  return `<div class="it r${rar(gift.v)} ${classes}"><div class="e">${ic(gift.id, undefined, animate, staticFrame)}</div><div class="n">${esc(gift.n)}</div><div class="v">★ ${fmt(gift.v)}</div>${extra}</div>`;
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
    if (element) element.textContent = formatBalance(bv);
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
      DB.adminSettings = await api('/api/admin/settings');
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
  stopCustomAnimations($('#app'));
  if (!me()) {
    $('#app').innerHTML = telegramOnlyV();
    return;
  }
  if (view === 'adm' && !me().a) view = 'cases';
  const user = me();
  const lang = localStorage.getItem('zovup_lang') || 'ru';
  const tabNames = lang === 'en'
    ? { cases:'Cases', up:'Upgrader', inv:'Inventory', bonus:'Bonuses', prof:'Profile', settings:'Settings', adm:'Admin' }
    : { cases:'Кейсы', up:'Апгрейдер', inv:'Инвентарь', bonus:'Бонусы', prof:'Профиль', settings:'Настройки', adm:'Админ' };
  const tabs = [['cases', tabNames.cases], ['up', tabNames.up], ['inv', tabNames.inv], ['bonus', tabNames.bonus], ['prof', tabNames.prof], ['settings', tabNames.settings]];
  if (user.a) tabs.push(['adm', tabNames.adm]);
  const selectedTab = view === 'case' ? 'cases' : view;
  const telegramPhoto = window.Telegram?.WebApp?.initDataUnsafe?.user?.photo_url;
  const accountIcon = telegramPhoto
    ? `<img src="${esc(telegramPhoto)}" alt="" style="width:38px;height:38px;border-radius:50%;object-fit:cover;border:2px solid #25D995">`
    : `<span style="font-size:30px" title="${esc(user.name || user.username)}">${esc(user.av)}</span>`;
  let html = `<header><div><b class="lg">ZovUp</b><div class="mu" style="font-size:11px">● ${fmt(DB.online || 0)} онлайн</div></div><nav>${tabs.map(([id, title]) => `<button class="${id === selectedTab ? 'on' : ''}" onclick="go('${id}')">${title}</button>`).join('')}</nav><div class="bl"><span id="bal">${formatBalance(user.b)}</span></div><button type="button" class="av" style="width:46px;height:46px;border-radius:50%;padding:0" onclick="go('prof')" title="Аккаунт Telegram">${accountIcon}</button></header>`;
  const page = view === 'cases' ? casesV()
    : view === 'case' ? caseV()
      : view === 'up' ? upV()
        : view === 'inv' ? invV()
          : view === 'prof' ? profV()
            : view === 'bonus' ? bonusV()
              : view === 'settings' ? settingsV()
                : view === 'promo' ? promoV() : admV();
  html += `<div class="${fx ? 'vw' : ''}">${page}</div>`;
  fx = 0;
  bv = user.b;
  $('#app').innerHTML = html;
  initCustomAnimations($('#app'));
  if (view === 'adm') filterAccounts();
}

function telegramOnlyV(message = 'Откройте ZovUp через Telegram-бота. Логин и пароль не нужны.') {
  return `<div class="pnl auth"><h1 class="lg" style="font-size:32px">ZovUp</h1><p class="mu">${esc(message)}</p></div>`;
}

function casesV() {
  const operations = (DB.operations || []).map(operation => {
    const time = new Date(operation.created_at).toLocaleTimeString(localStorage.getItem('zovup_lang') || 'ru-RU', { hour:'2-digit', minute:'2-digit' });
    const action = operation.type === 'case' ? 'выбил' : (operation.won ? 'улучшил предмет' : 'не улучшил предмет');
    return `<div class="gr" style="background:var(--pn2);border-radius:12px;padding:8px 10px"><span style="font-size:20px">${operation.won ? '✦' : '◈'}</span><span style="flex:1"><b>${esc(operation.display_name)}</b> ${action}: ${esc(operation.gift_name)}<small class="mu" style="display:block">★ ${fmt(operation.value)} · ${time}</small></span></div>`;
  }).join('');
  return `<h2>Кейсы</h2><div class="grid cg">${allC().map(box => {
    const top = [...box.items].map(item => gm(item[0])).sort((a, b) => b.v - a.v).slice(0, 5);
    return `<div class="pnl cc" onclick="go('case','${esc(box.id)}')"><div class="big">${caseArtwork(box, 72)}</div><b>${esc(box.name)}</b><div class="prev">${top.map(gift => ic(gift.id, 26)).join('')}</div><div class="v" style="color:var(--gd)">★ ${fmt(box.price)}</div></div>`;
  }).join('')}</div>
  <h3>Последние операции</h3><div class="pnl"><div class="two">${operations || '<span class="mu">Операций пока нет</span>'}</div></div>`;
}

function caseV() {
  const box = allC().find(item => item.id === cid);
  if (!box) return casesV();
  const totalWeight = box.items.reduce((sum, item) => sum + item[1], 0);
  const reel = weightedVisualGifts(box.items, 46);
  const staticGiftIds = new Set();
  const reelHtml = reel.map(gift => {
    const staticFrame = gift.custom && !staticGiftIds.has(gift.id);
    if (staticFrame) staticGiftIds.add(gift.id);
    return card(gift, '', '', false, staticFrame);
  }).join('');
  return `<button onclick="go('cases')">← Назад</button><h2 style="margin-top:12px;display:flex;align-items:center;gap:10px">${caseArtwork(box, 34)} ${esc(box.name)}</h2><div class="cbx" id="cbx">${caseArtwork(box, 96)}</div>
<div class="rl"><div class="tk" id="tk">${reelHtml}</div></div>
<div class="row"><button class="pri" id="ob" onclick="openC('${esc(box.id)}')">Открыть за ★ ${fmt(box.price)}</button></div>
<h3>Что может выпасть</h3><div class="grid">${[...box.items].sort((a, b) => b[1] - a[1]).map(item => card(gm(item[0]), `<small>${pc(item[1] / totalWeight)}</small>`, '', false, gm(item[0]).custom)).join('')}</div>`;
}

function weightedVisualGifts(items, count) {
  const gifts = items.slice(0, count).map(([id]) => gm(id));
  while (gifts.length < count) gifts.push(weightedVisualGift(items));
  for (let index = gifts.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [gifts[index], gifts[swapIndex]] = [gifts[swapIndex], gifts[index]];
  }
  return gifts;
}

function weightedVisualGift(items) {
  const total = items.reduce((sum, item) => sum + item[1], 0);
  let choice = Math.random() * total;
  for (const [id, weight] of items) {
    choice -= weight;
    if (choice < 0) return gm(id);
  }
  return gm(items.at(-1)[0]);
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
    if (error.status === 401) {
      await init();
      return;
    }
    await refreshState().catch(() => {});
    render();
    return;
  }
  const gift = gm(result.prizeId);
  const box = allC().find(item => item.id === id);
  const winnerIndex = 38;
  const track = $('#tk');
  stopCustomAnimations(track);
  track.style.transition = 'none';
  track.style.transform = 'translateX(0)';
  const reel = weightedVisualGifts(box.items, 46);
  reel[winnerIndex] = gift;
  track.innerHTML = reel.map(item => card(item, '', '', Boolean(item.custom))).join('');
  initCustomAnimations(track);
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
  overlay.innerHTML = `<div class="md r${rar(gift.v)}"><div class="rays"></div><h3 style="margin:0 0 6px">${esc(message || 'Вам выпало')}</h3><div class="e">${ic(gift.id, 128)}</div><b>${esc(gift.n)}</b><div class="v" style="color:var(--gd);margin:6px 0 16px">★ ${fmt(gift.v)}</div><div class="row" style="justify-content:center"><button class="pri" id="mk">Забрать</button>${message && message.startsWith('Не') ? '' : '<button id="ms">Продать</button>'}</div></div>`;
  document.body.appendChild(overlay);
  initCustomAnimations(overlay);
  if (gift.v >= 100 || gift.v > price) boom();
  $('#mk').onclick = () => { stopCustomAnimations(overlay); overlay.remove(); render(); };
  const sellButton = $('#ms');
  if (sellButton) sellButton.onclick = async () => {
    stopCustomAnimations(overlay);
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
  return `<h2>Апгрейдер</h2><div class="up"><div class="pnl"><b>Ставка <span class="mu">${upS.length}/3 предметов</span></b><p class="mu" style="margin:4px 0 10px;font-size:13px">Выбери до трёх подарков из инвентаря</p><div class="grid" style="margin-top:8px">${user.inv.length ? user.inv.map((id, index) => card(gm(id), '', `clk ${upS.includes(index) ? 'sel' : ''}" onclick="togUp(${index})`)).join('') : '<span class="mu">Инвентарь пока пуст</span>'}</div>
<label>Добавить звёзды · баланс ★ ${fmt(user.b)}</label><input type="number" min="0" max="${user.b}" value="${upB}" onchange="setB(this.value)"><div class="row" style="margin-top:8px"><button onclick="addB(10)">+10</button><button onclick="addB(100)">+100</button><button onclick="addB(1000)">+1000</button><button onclick="addB(-1)">Всё</button><button onclick="addB(0)">Сброс</button></div></div>
<div class="pnl wh"><div class="mu" style="font-size:12px;text-transform:uppercase">Шанс апгрейда</div><svg viewBox="0 0 200 200" aria-label="Шанс апгрейда ${chance ? pc(chance) : '0%'}"><circle cx="100" cy="100" r="80" fill="none" stroke="var(--pn2)" stroke-width="18"/><circle cx="100" cy="100" r="80" fill="none" stroke="var(--tl)" stroke-width="18" stroke-dasharray="${chance * circle} ${circle}" transform="rotate(-90 100 100)"/><g id="nd"><line x1="100" y1="100" x2="100" y2="14" stroke="var(--gd)" stroke-width="5" stroke-linecap="round"/></g><circle cx="100" cy="100" r="9" fill="var(--gd)"/><text x="100" y="150" text-anchor="middle" fill="var(--tx)" style="font:800 16px Manrope,sans-serif">${chance ? pc(chance) : '—'}</text></svg>
<div class="stk">Ставка ★ ${fmt(currentStake)}${upT && currentStake ? ` · цель ×${(gm(upT).v / currentStake).toFixed(2)}` : ''}</div><button class="pri" id="ub" onclick="spin()" ${chance ? '' : 'disabled'}>Апгрейд</button><p class="mu" style="font-size:12px;margin-bottom:0">При проигрыше от ★ 150 вернётся 2% кешбеком</p></div>
<div class="pnl"><b>Выбери подарок</b><p class="mu" style="margin:4px 0 10px;font-size:13px">Цель должна быть дороже ставки</p><div class="grid" style="margin-top:8px">${G.filter(gift => gift.v > currentStake && gift.upgradeEnabled !== false).map(gift => card(gift, '', `clk ${gift.id === upT ? 'sel' : ''}" onclick="selT('${gift.id}')`)).join('') || '<span class="mu">Нет доступных целей для этой ставки</span>'}</div></div></div>`;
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
  initCustomAnimations(overlay);
  $('#mk').onclick = () => { stopCustomAnimations(overlay); overlay.remove(); render(); };
}

function bonusRemaining(type, cooldownHours) {
  const claim = (DB.bonusClaims || []).find(row => row.type === type);
  if (!claim) return 0;
  const remaining = cooldownHours * 3600000 - (Date.now() - new Date(claim.claimed_at).getTime());
  return Math.max(0, remaining);
}

function formatRemaining(milliseconds) {
  if (!milliseconds) return '';
  const seconds = Math.ceil(milliseconds / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${hours}ч ${minutes}м`;
}

function bonusV() {
  const bonuses = DB.bonuses || {};
  const cards = [
    ['daily', 'Ежедневный бонус', 'Награда за ежедневный вход', bonuses.dailyAmount || 10, bonuses.dailyCooldownHours || 24],
    ['activity', 'Бонус за активность', 'Награда за участие и апгрейды', bonuses.activityAmount || 25, 24],
    ['invite', 'Бонус за приглашение', 'Демонстрационная награда за друга', bonuses.inviteAmount || 50, 24],
  ];
  return `<h2>Бонусы</h2><div class="grid cg">${cards.map(([type, name, text, amount, cooldown]) => {
    const remaining = bonusRemaining(type, cooldown);
    return `<div class="pnl"><div class="cbx" style="height:90px"><span style="font-size:54px">${type === 'daily' ? '☀️' : type === 'activity' ? '⚡' : '🎁'}</span></div><h3>${name}</h3><p class="mu">${text}</p><div class="stk">+★ ${fmt(amount)}</div><button class="pri" style="width:100%" onclick="claimBonus('${type}')">${remaining ? `Через ${formatRemaining(remaining)}` : 'Получить бонус'}</button></div>`;
  }).join('')}</div>`;
}

async function claimBonus(type) {
  try {
    applyState(await api('/api/bonuses/claim', { type }));
    playSound('win');
    toast('Бонус получен');
    render();
  } catch (error) {
    playSound('error');
    toast(error.message);
  }
}

function settingsV() {
  const language = localStorage.getItem('zovup_lang') || 'ru';
  const currency = localStorage.getItem('zovup_currency') || 'stars';
  return `<h2>Настройки</h2><div class="pnl"><div class="two"><div><label for="languageSelect">Язык</label><select id="languageSelect" onchange="saveSettings()"><option value="ru" ${language === 'ru' ? 'selected' : ''}>Русский</option><option value="en" ${language === 'en' ? 'selected' : ''}>English</option></select></div><div><label for="currencySelect">Валюта баланса</label><select id="currencySelect" onchange="saveSettings()"><option value="stars" ${currency === 'stars' ? 'selected' : ''}>Telegram Stars</option><option value="usd" ${currency === 'usd' ? 'selected' : ''}>Доллары США</option></select></div></div><p class="mu" style="margin-top:14px">Курс: 10 ★ = 0.13 $</p></div>`;
}

function saveSettings() {
  const language = $('#languageSelect')?.value || 'ru';
  const currency = $('#currencySelect')?.value || 'stars';
  localStorage.setItem('zovup_lang', language);
  localStorage.setItem('zovup_currency', currency);
  document.documentElement.lang = language;
  render();
  toast(language === 'ru' ? 'Настройки сохранены' : 'Settings saved');
}

function profV() {
  const user = me();
  const telegramName = user.telegramUsername ? `@${user.telegramUsername}` : `ID ${user.telegramId}`;
  const telegramPhoto = window.Telegram?.WebApp?.initDataUnsafe?.user?.photo_url;
  const profileIcon = telegramPhoto ? `<img src="${esc(telegramPhoto)}" alt="" style="width:84px;height:84px;border-radius:50%;object-fit:cover;border:3px solid #25D995">` : `<div class="av">${user.av}</div>`;
  return `<h2>Профиль</h2><div class="pnl"><div class="row">${profileIcon}<div><b style="font-size:18px">${esc(user.name || user.username)}</b><div class="mu">${user.a ? 'Администратор' : 'Игрок'} · ${esc(telegramName)}</div></div></div>
<div class="avs row" style="margin-top:12px">${['🦊', '🐸', '🐼', '🦁', '👾', '🤖', '🐯', '🦄'].map(avatar => `<button onclick="setAv('${avatar}')">${avatar}</button>`).join('')}</div></div>
<div class="pnl"><b>Статистика</b><p class="mu">Баланс: ${formatBalance(user.b)}<br>Открыто кейсов: ${user.op}<br>Удачных апгрейдов: ${user.uw}<br>Кешбек получено: ★ ${fmt(user.cb || 0)}<br>Предметов: ${user.inv.length}</p><p class="mu">Telegram ID: ${esc(user.telegramId)}</p></div>
<div class="pnl row"><button onclick="refreshApp()">Обновить</button></div>
<div class="pnl row"><button class="dng" onclick="logout()">Закрыть приложение</button></div>`;
}

async function refreshApp() {
  try {
    await refreshState();
    if (me().a) DB.accounts = (await api('/api/admin/accounts')).accounts;
    render();
    toast('Данные обновлены');
  } catch (error) {
    toast(`Не удалось обновить: ${error.message}`);
  }
}

function promoV() {
  return `<h2>Промокод</h2><div class="pnl"><p class="mu">Активируйте одноразовый промокод. Он предназначен для аккаунта @pudw_pudw.</p><form class="two" onsubmit="event.preventDefault();redeemPromo()"><div><label for="promoCode">Код</label><input id="promoCode" type="text" maxlength="128" autocomplete="off" placeholder="Введите промокод"></div><div style="display:flex;align-items:end"><button id="promoSubmit" class="pri" type="submit" style="width:100%">Активировать</button></div></form></div>`;
}

async function setAv(avatar) {
  try {
    applyState(await api('/api/profile/avatar', { avatar }));
    render();
  } catch (error) {
    toast(error.message);
  }
}

function logout() {
  window.Telegram?.WebApp?.close();
}

async function saveAdminSettings() {
  const body = {
    online: Number($('#adminOnline').value),
    dailyAmount: Number($('#adminDailyAmount').value),
    dailyCooldownHours: Number($('#adminDailyHours').value),
    activityAmount: Number($('#adminActivityAmount').value),
    inviteAmount: Number($('#adminInviteAmount').value),
  };
  if (Object.values(body).some(value => !Number.isFinite(value) || value < 0)) {
    toast('Введите корректные значения');
    return;
  }
  try {
    applyState(await api('/api/admin/settings', body));
    DB.adminSettings = await api('/api/admin/settings');
    render();
    toast('Настройки платформы сохранены');
  } catch (error) {
    toast(error.message);
  }
}

function admV() {
  const accounts = DB.accounts || [];
  const selected = accounts.find(account => account.username === adminTargetUsername);
  const grantPanel = selected ? `<div class="pnl"><div class="row"><button onclick="backGrant()">← Назад к аккаунтам</button><b>${esc(selected.display_name || selected.username)}${selected.telegram_username ? ` (@${esc(selected.telegram_username)})` : ''}</b></div>
${adminGrantType ? `<h3>${adminGrantType === 'stars' ? 'Выдать звёзды' : 'Выдать подарок'}</h3>
${adminGrantType === 'stars'
    ? '<label for="grantAmount">Сколько звёзд выдать</label><input id="grantAmount" type="number" min="1" max="1000000000" value="1000">'
    : `<label for="grantGiftId">Какой подарок выдать</label><select id="grantGiftId">${G.map(gift => `<option value="${gift.id}">${esc(gift.n)} — ★ ${fmt(gift.v)}</option>`).join('')}</select><label for="grantCount">Количество</label><input id="grantCount" type="number" min="1" max="1000" value="1">`}
<div class="row" style="margin-top:12px"><button class="pri" onclick="confirmGrant()">Подтвердить выдачу</button><button onclick="adminGrantType=null;render()">Назад</button></div>`
    : '<h3>Что выдать аккаунту?</h3><div class="row"><button class="pri" data-grant-type="stars" onclick="chooseGrantType(this.dataset.grantType)">Выдать звёзды</button><button class="pri" data-grant-type="gift" onclick="chooseGrantType(this.dataset.grantType)">Выдать подарок</button></div>'}
</div>` : '';
  const settings = DB.adminSettings || DB.bonuses;
  return `<div class="row" style="justify-content:space-between"><h2>Админ-панель</h2><button onclick="go('cases')">← Назад</button></div>
${grantPanel}
<div class="pnl"><b>Настройки платформы и бонусов</b><div class="grid" style="grid-template-columns:repeat(5,minmax(120px,1fr));margin-top:10px">
<div><label>Онлайн</label><input id="adminOnline" type="number" min="0" value="${esc(settings.online ?? DB.online)}"></div>
<div><label>Ежедневный бонус ★</label><input id="adminDailyAmount" type="number" min="0" value="${esc(settings.dailyAmount ?? 10)}"></div>
<div><label>Интервал часов</label><input id="adminDailyHours" type="number" min="1" value="${esc(settings.dailyCooldownHours ?? 24)}"></div>
<div><label>Бонус активности ★</label><input id="adminActivityAmount" type="number" min="0" value="${esc(settings.activityAmount ?? 25)}"></div>
<div><label>Бонус приглашения ★</label><input id="adminInviteAmount" type="number" min="0" value="${esc(settings.inviteAmount ?? 50)}"></div>
</div><button class="pri" style="margin-top:12px" onclick="saveAdminSettings()">Сохранить настройки</button></div>
<div class="pnl"><b>Аккаунты (${accounts.length})</b><label>Поиск по имени или Telegram username</label><input id="accountSearch" value="${esc(adminSearchQuery)}" placeholder="Например, username" oninput="adminSearchQuery=this.value;filterAccounts()"><div class="account-table-wrap"><table class="account-table" style="width:100%;border-collapse:collapse;min-width:760px;margin-top:8px"><thead><tr><th align="left">Аккаунт</th><th align="left">Баланс</th><th align="left">Предметы</th><th align="left">Кейсы</th><th align="left">Роль</th><th align="left">Операции</th></tr></thead><tbody id="accountRows">${accountRows(accounts)}</tbody></table></div></div>
<div class="pnl"><b>Создать свой кейс</b><div class="two"><div><label>Название</label><input id="cn" maxlength="24" placeholder="Мой кейс"></div><div><label>Цена в ★</label><input id="cp" type="number" min="1" value="100"></div></div>
<label for="casePreviewFile">Изображение превью кейса (PNG, JPG или WebP, до 2 МБ)</label><input id="casePreviewFile" type="file" accept="image/png,image/jpeg,image/webp" onchange="previewCaseImage(this)"><div id="casePreviewSample" class="case-upload-preview"></div>
<label>Цвет коробки</label><select id="ce">${[['Оранжевый', 35], ['Красный', 350], ['Синий', 215], ['Фиолетовый', 275], ['Зелёный', 140], ['Бирюзовый', 175]].map(([name, color]) => `<option value="${color}">${name}</option>`).join('')}</select>
<label>Подарки и вес шанса (чем больше число, тем чаще выпадает)</label>${G.map(gift => `<div class="gr"><input type="checkbox" id="k_${gift.id}"><span style="flex:1;display:flex;align-items:center;gap:8px">${ic(gift.id, 26)} ${esc(gift.n)} <span class="mu">★ ${fmt(gift.v)}</span></span><input type="number" min="0.00001" step="any" id="w_${gift.id}" value="10"></div>`).join('')}
<button class="pri" style="margin-top:10px" onclick="mkCase()">Создать кейс</button></div>
<div class="pnl"><b>Добавить Telegram-подарок</b><label>Ссылка на коллекционный подарок</label><input id="customGiftUrl" type="url" placeholder="https://t.me/nft/PlushPepe-1"><div class="two"><div><label>Стоимость в ★</label><input id="customGiftValue" type="number" min="1" max="1000000000" value="100"></div><div style="display:flex;align-items:end"><button class="pri" style="width:100%;margin-bottom:0" onclick="addCustomGift()">Добавить подарок</button></div></div><p class="mu">Добавленный подарок и его анимация станут доступны всем игрокам и появятся в списке выше.</p></div>
${G.some(gift => gift.custom) ? `<div class="pnl"><b>Подарки в апгрейдере</b><p class="mu">Включайте или выключайте пользовательские подарки как цель для апгрейда.</p>${G.filter(gift => gift.custom).map(gift => `<label class="gr"><input type="checkbox" ${gift.upgradeEnabled !== false ? 'checked' : ''} onchange="setGiftUpgrade('${gift.id}',this.checked,this)"><span style="display:flex;align-items:center;gap:8px">${ic(gift.id, 32)} ${esc(gift.n)} — ★ ${fmt(gift.v)}</span></label>`).join('')}</div>` : ''}
<div class="pnl"><b>Свои кейсы</b>${DB.cases.length ? DB.cases.map(box => `<div class="gr"><span style="flex:1">${caseArtwork(box, 24)} ${esc(box.name)} — ★ ${fmt(box.price)}</span><button class="dng" style="padding:6px 10px" onclick="delC('${esc(box.id)}')">Удалить</button></div>`).join('') : '<p class="mu">Пока нет своих кейсов.</p>'}</div>`;
}

function accountRows(accounts) {
  return accounts.map(account => {
    const roleAction = account.username === me().username ? '' : `<button onclick="setAdmin(this.dataset.user,${!account.is_admin})" data-user="${esc(account.username)}">${account.is_admin ? 'Снять админа' : 'Выдать админа'}</button>`;
    const accountLabel = `${account.display_name || account.username}${account.telegram_username ? ` (@${account.telegram_username})` : ''}`;
    return `<tr data-account-row data-username="${esc(`${account.username} ${accountLabel}`)}" style="border-top:1px solid var(--bd)">
<td data-label="Аккаунт" style="padding:10px 6px">${account.avatar} ${esc(accountLabel)}</td><td data-label="Баланс">★ ${fmt(account.balance)}</td><td data-label="Предметы">${account.inventory_count}</td><td data-label="Кейсы">${account.opened} / ${account.upgrades_won}</td><td data-label="Роль">${account.is_admin ? 'Администратор' : 'Игрок'}</td>
<td data-label="Операции" style="padding:8px 4px"><div class="row"><button onclick="selectGrantUser(this.dataset.user)" data-user="${esc(account.username)}">Выдать</button>
${roleAction}</div></td></tr>`;
  }).join('');
}

function filterAccounts() {
  const input = $('#accountSearch');
  if (input) adminSearchQuery = input.value;
  const query = adminSearchQuery.trim().toLocaleLowerCase();
  document.querySelectorAll('[data-account-row]').forEach(row => {
    row.hidden = !row.dataset.username.toLocaleLowerCase().includes(query);
  });
}

function selectGrantUser(username) {
  adminTargetUsername = username;
  adminGrantType = null;
  render();
}

function backGrant() {
  adminTargetUsername = null;
  adminGrantType = null;
  render();
}

function chooseGrantType(type) {
  adminGrantType = type;
  render();
}

async function setGiftUpgrade(id, enabled, control) {
  const previous = !enabled;
  control.disabled = true;
  try {
    await api(`/api/admin/gifts/${encodeURIComponent(id)}/active`, { enabled });
    const gift = gm(id);
    if (gift) gift.upgradeEnabled = enabled;
    toast(enabled ? 'Подарок добавлен в апгрейдер' : 'Подарок убран из апгрейдера');
  } catch (error) {
    control.checked = previous;
    toast(error.message);
  } finally {
    control.disabled = false;
  }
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

async function confirmGrant() {
  const username = adminTargetUsername;
  if (!username || !adminGrantType) return;
  let path, body, successMessage;
  if (adminGrantType === 'stars') {
    const amount = Number($('#grantAmount').value);
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1_000_000_000) {
      toast('Введите количество звёзд от 1 до 1000000000');
      return;
    }
    path = `/api/admin/accounts/${encodeURIComponent(username)}/stars`;
    body = { amount };
    successMessage = `Выдано ★ ${fmt(amount)} аккаунту ${username}`;
  } else {
    const giftId = $('#grantGiftId').value;
    const count = Number($('#grantCount').value);
    if (!Number.isSafeInteger(count) || count < 1 || count > 1000) {
      toast('Укажите количество подарков от 1 до 1000');
      return;
    }
    path = `/api/admin/accounts/${encodeURIComponent(username)}/gift`;
    body = { giftId, count };
    const gift = gm(giftId);
    successMessage = `Выдано ${count} × ${gift.n} аккаунту ${username}`;
  }
  try {
    await api(path, body);
    DB.accounts = (await api('/api/admin/accounts')).accounts;
    backGrant();
    playSound('win');
    toast(successMessage);
  } catch (error) {
    playSound('error');
    toast(error.message);
  }
}

async function setAdmin(username, enabled) {
  const action = enabled ? 'выдать' : 'снять';
  await adminAction(
    `/api/admin/accounts/${encodeURIComponent(username)}/admin`,
    { enabled },
    `Права администратора: ${action} для ${username}`,
  );
}

async function redeemPromo() {
  if (busy) return;
  const code = $('#promoCode').value.trim();
  if (!code) { toast('Введите промокод'); return; }
  busy = true;
  $('#promoSubmit').disabled = true;
  try {
    applyState(await api('/api/promo/redeem', { code }));
    playSound('win');
    toast('Промокод активирован — теперь ты администратор');
  } catch (error) {
    playSound('error');
    toast(error.message);
  } finally {
    busy = false;
    render();
  }
}

async function mkCase() {
  const name = $('#cn').value.trim();
  const price = Math.floor(Number($('#cp').value));
  if ($('#casePreviewFile').files?.length && !casePreviewData) {
    toast('Дождитесь загрузки изображения превью');
    return;
  }
  const items = G.filter(gift => $(`#k_${gift.id}`).checked)
    .map(gift => [gift.id, Number($(`#w_${gift.id}`).value)]);
  if (!name) { toast('Введите название'); return; }
  if (!(price > 0)) { toast('Цена должна быть больше нуля'); return; }
  if (!items.length) { toast('Выберите хотя бы один подарок'); return; }
  try {
    applyState(await api('/api/admin/cases', {
      name, price, em: $('#ce').value, items, preview: casePreviewData,
    }));
    DB.accounts = (await api('/api/admin/accounts')).accounts;
    casePreviewData = null;
    playSound('win');
    toast('Кейс создан — он на вкладке «Кейсы»');
    render();
  } catch (error) {
    playSound('error');
    toast(error.message);
  }
}

function previewCaseImage(input) {
  const file = input.files?.[0];
  const sample = $('#casePreviewSample');
  casePreviewData = null;
  sample.replaceChildren();
  if (!file) return;
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    input.value = '';
    toast('Выберите PNG, JPG или WebP');
    return;
  }
  if (file.size > 2 * 1024 * 1024) {
    input.value = '';
    toast('Изображение должно быть не больше 2 МБ');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    if (typeof reader.result !== 'string') {
      toast('Не удалось прочитать изображение');
      return;
    }
    casePreviewData = reader.result;
    const image = document.createElement('img');
    image.src = reader.result;
    image.alt = 'Превью кейса';
    sample.replaceChildren(image);
  };
  reader.onerror = () => toast('Не удалось прочитать изображение');
  reader.readAsDataURL(file);
}

async function addCustomGift() {
  const url = $('#customGiftUrl').value.trim();
  const value = Math.floor(Number($('#customGiftValue').value));
  if (!url) { toast('Вставьте ссылку на подарок Telegram'); return; }
  if (!Number.isSafeInteger(value) || value < 1 || value > 1_000_000_000) {
    toast('Стоимость должна быть целым числом от 1 до 1000000000');
    return;
  }
  try {
    const result = await api('/api/admin/gifts', { url, value });
    G.push(result.gift);
    playSound('win');
    toast('Подарок добавлен — он доступен всем игрокам');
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
  const telegram = window.Telegram?.WebApp;
  if (!telegram?.initData) {
    $('#app').innerHTML = telegramOnlyV();
    return;
  }
  telegram.ready?.();
  telegram.expand?.();
  try {
    applyState(await api('/api/telegram/auth', { initData: telegram.initData }));
  } catch (error) {
    $('#app').innerHTML = telegramOnlyV(error.message || 'Не удалось войти через Telegram.');
    return;
  }
  render();
}

init();

setInterval(() => {
  if (view === 'bonus') render();
}, 30000);
