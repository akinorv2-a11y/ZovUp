const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const ITEMS = [
  { id:'teddy', name:'Мишка', value:15, rarity:'Обычный', category:'Предметы', emoji:'🧸', collection:'Winter' },
  { id:'heart', name:'Сердце', value:25, rarity:'Необычный', category:'Коллекции', emoji:'💝', collection:'Love' },
  { id:'rose', name:'Роза', value:50, rarity:'Редкий', category:'Коллекции', emoji:'🌹', collection:'Love' },
  { id:'cake', name:'Торт', value:75, rarity:'Редкий', category:'Предметы', emoji:'🎂', collection:'Party' },
  { id:'diamond', name:'Алмаз', value:100, rarity:'Эпический', category:'Коллекции', emoji:'💎', collection:'Royal' },
  { id:'rocket', name:'Ракета', value:150, rarity:'Эпический', category:'Предметы', emoji:'🚀', collection:'Neon' },
  { id:'trophy', name:'Кубок', value:250, rarity:'Легендарный', category:'Коллекции', emoji:'🏆', collection:'Royal' },
  { id:'ring', name:'Кольцо', value:500, rarity:'Легендарный', category:'Коллекции', emoji:'💍', collection:'Royal' },
  { id:'champ', name:'Шампанское', value:1000, rarity:'Мифический', category:'Предметы', emoji:'🍾', collection:'Party' },
  { id:'pepe', name:'Редкий Пепе', value:5000000, rarity:'Мифический', category:'Коллекции', emoji:'🐸', collection:'Rare' }
];

const RARITY_COLORS = {
  'Обычный':'#9DA8C7', 'Необычный':'#25D995', 'Редкий':'#39C9FF',
  'Эпический':'#7652FF', 'Легендарный':'#FFC83D', 'Мифический':'#FF526B'
};
const format = value => Number(value).toLocaleString('ru-RU');
const USD_PER_STAR = 0.013;
const UPGRADE_WHEEL_CONFIG = Object.freeze({
  rotations:5,
  durationMs:4500,
  resultPauseMs:500,
  minArcDegrees:3,
  radius:116,
  colors:{
    track:'#222845',
    ticks:'#3a4166',
    majorTicks:'#626b93',
    win:'#f5c542',
    winEnd:'#ffb800',
    pointer:'#f5c542',
    loss:'#ff526b',
    glow:'rgba(245,197,66,.72)',
  },
});
const MAX_CHANCE = 80;
function upgradeHouseEdge() {
  return useUpgrader().config?.houseEdge ?? 0.05;
}
function upgradeRawChance(stake, targetValue) {
  if (!stake || !targetValue || targetValue <= stake) return 0;
  return stake / targetValue * 100 * (1 - upgradeHouseEdge());
}
function upgradeMaxBalanceBet() {
  const target = itemById(state.targetId);
  if (!target) return 0;
  const itemsSum = selectedSourceEntries().reduce((sum, entry) => sum + entry.item.value, 0);
  const capByChance = (MAX_CHANCE / 100) * target.value / (1 - upgradeHouseEdge()) - itemsSum;
  return Math.max(0, Math.min(state.balance, Math.floor(capByChance)));
}
function clampBalanceBetToMax() {
  const maxBet = upgradeMaxBalanceBet();
  if (state.upgradeBalance > maxBet) {
    state.upgradeBalance = maxBet;
    return true;
  }
  return false;
}
function setBalanceBetPercent(percent) {
  if (useUpgrader().locked) return;
  if (!itemById(state.targetId)) { toast('Сначала выберите цель'); return; }
  const maxBet = upgradeMaxBalanceBet();
  const amount = percent === 'max' ? maxBet : percent === 'reset' ? 0 : Math.floor(maxBet * percent / 100);
  setUpgradeBalance(amount, true, true);
}
function withoutGiftSerial(name) {
  const original = String(name).trim();
  return original.replace(/\s*(?:#|№|no\.?|nº)\s*\d+(?:\s*\/\s*\d+)?\s*$/iu, '').trim() || original;
}

function formatPrice(stars) {
  if (state.currency === 'usd') return '$' + (Number(stars) * USD_PER_STAR).toFixed(2);
  return '★ ' + format(stars);
}
function formatBalance(stars) {
  return formatPrice(stars);
}
function currencyInputToStars(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return NaN;
  const stars = state.currency === 'usd' ? Math.round(amount / USD_PER_STAR) : amount;
  return Number.isSafeInteger(stars) ? stars : NaN;
}
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39'}[char]));
function allItems() {
  const catalog = new Map(ITEMS.map(item => [item.id, item]));
  for (const gift of state.gifts || []) {
    const existing = catalog.get(gift.id);
    catalog.set(gift.id, {
      ...(existing || {}),
      id:gift.id,
      name:gift.custom ? withoutGiftSerial(gift.n) : gift.n,
      value:gift.v,
      rarity:existing?.rarity || (gift.v >= 100000 ? 'Мифический' : gift.v >= 1000 ? 'Легендарный' : gift.v >= 100 ? 'Эпический' : gift.v >= 50 ? 'Редкий' : 'Обычный'),
      category:existing?.category || 'Предметы',
      collection:existing?.collection || 'Подарки',
      emoji:existing?.emoji || '🎁',
      custom:Boolean(gift.custom),
    });
  }
  return [...catalog.values()];
}
const itemById = id => allItems().find(item => item.id === id);
const targetIsEnabled = item => item && state.gifts.find(gift => gift.id === item.id)?.upgradeEnabled !== false;
const selectedSourceItems = () => state.sourceIndexes.map(index => itemById(state.sourceInventory[index])).filter(Boolean);
const sourceValue = () => selectedSourceItems().reduce((sum,item) => sum + item.value, 0);
const upgradeStake = () => sourceValue() + state.upgradeBalance;

const saved = (() => {
  try {
    const settings = JSON.parse(localStorage.getItem('zovup-settings') || localStorage.getItem('zovup-demo') || '{}');
    localStorage.removeItem('zovup-demo');
    return settings;
  }
  catch { return {}; }
})();

const state = {
  view:'home', balance:0,
  sourceIndexes:[],
  targetId: saved.targetId ?? null,
  sourceInventory:[],
  upgradeBalance:0,
  upgraderConfig:null, recentUpgrades:[], upgradeRequestId:null, targetLimit:0, sourceSort:'default',
  chance:0, category:'Предметы', profileMenu:false, previewing:false, upgradeRolling:false,
  lastUpgradeResult:null, sellingIndex:null, spinChance:null, upgradeOutcome:null, pointerRotation:0,
  online:0,
  bonuses:{dailyAmount:10,dailyCooldownHours:24,activityAmount:25,inviteAmount:50},
  maintenanceMode:false, maintenanceSaving:false,
  isAdmin:false, adminAccounts:[], grantAccount:'',
  language: saved.language ?? 'ru',
  currency: saved.currency ?? 'stars',
  realCases: [], gifts: [], operations: [], apiReady:false, authResolved:false, authError:'',
  opening:false, casePreviewData:null, selectedCaseId:null, caseQuantity:1, quickSpin:false,
  soundEnabled:saved.soundEnabled !== false
};

function persist() {
  localStorage.setItem('zovup-settings', JSON.stringify({
    targetId:state.targetId,
    language:state.language, currency:state.currency, soundEnabled:state.soundEnabled
  }));
}

let soundContext;
const SOUND_SEQUENCES = {
  tap:[[660,0,.07,'sine']],
  select:[[520,0,.08,'triangle'],[780,.055,.09,'sine']],
  nav:[[440,0,.08,'sine'],[660,.06,.1,'sine']],
  sell:[[620,0,.1,'triangle'],[830,.075,.1,'triangle'],[1100,.15,.16,'sine']],
  upgrade:[[392,0,.12,'triangle'],[523,.1,.12,'triangle'],[784,.2,.2,'sine']],
  caseOpen:[[330,0,.08,'triangle'],[440,.07,.08,'triangle'],[587,.14,.08,'triangle'],[784,.21,.16,'sine']],
  win:[[523,0,.16,'triangle'],[659,.12,.16,'triangle'],[784,.24,.16,'triangle'],[1047,.36,.32,'sine']],
  lose:[[392,0,.14,'triangle'],[330,.12,.16,'triangle'],[262,.27,.25,'sine']]
};

function playSound(name) {
  if (!state.soundEnabled) return;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;
  soundContext ||= new AudioContextClass();
  if (soundContext.state === 'suspended') {
    soundContext.resume().catch(error => console.warn('ZovUp: audio playback unavailable', error));
  }
  const now = soundContext.currentTime;
  for (const [frequency, delay, duration, type] of SOUND_SEQUENCES[name] || SOUND_SEQUENCES.tap) {
    const oscillator = soundContext.createOscillator();
    const volume = soundContext.createGain();
    const start = now + delay;
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    volume.gain.setValueAtTime(.0001, start);
    volume.gain.exponentialRampToValueAtTime(.035, start + .012);
    volume.gain.exponentialRampToValueAtTime(.0001, start + duration);
    oscillator.connect(volume);
    volume.connect(soundContext.destination);
    oscillator.start(start);
    oscillator.stop(start + duration);
  }
}

async function api(path, body) {
  const response = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    credentials:'same-origin',
    headers: body === undefined ? {} : {'Content-Type':'application/json'},
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data;
  try { data = await response.json(); } catch { throw new Error('Сервер вернул некорректный ответ'); }
  if (!response.ok) {
    if (data.maintenanceMode === true && !state.isAdmin) {
      state.maintenanceMode = true;
      render();
    }
    throw new Error(data.error || 'Не удалось выполнить запрос');
  }
  return data;
}

function applyServerState(data) {
  if (typeof data.maintenanceMode === 'boolean') state.maintenanceMode = data.maintenanceMode;
  if (data.user) {
    state.balance = data.user.b;
    state.isAdmin = Boolean(data.user.a);
    state.sourceInventory = data.user.inv;
    state.account = data.user;
    state.sourceIndexes = state.sourceIndexes.filter(index => Number.isInteger(index) && index >= 0 && index < state.sourceInventory.length).slice(0,3);
  }
  if (Array.isArray(data.cases)) state.realCases = data.cases;
  if (Array.isArray(data.gifts)) state.gifts = data.gifts.map(gift =>
    gift.custom ? {...gift,n:withoutGiftSerial(gift.n)} : gift);
  if (Array.isArray(data.operations)) state.operations = data.operations.map(operation => ({
    id:operation.id, type:operation.type, username:operation.username, display_name:operation.display_name,
    gift_id:operation.gift_id, gift_name:withoutGiftSerial(operation.gift_name), value:operation.value,
    won:Boolean(operation.won), upgrade_target_id:operation.upgrade_target_id,
    target_value:operation.target_value, created_at:operation.created_at,
  }));
  if (Array.isArray(data.recentUpgrades)) state.recentUpgrades = data.recentUpgrades.map(operation => ({
    id:operation.id, type:operation.type, username:operation.username, display_name:operation.display_name,
    gift_id:operation.gift_id, gift_name:withoutGiftSerial(operation.gift_name), value:operation.value,
    won:Boolean(operation.won), upgrade_target_id:operation.upgrade_target_id,
    target_value:operation.target_value, created_at:operation.created_at,
  }));
  if (data.upgraderConfig) state.upgraderConfig = data.upgraderConfig;
  if (Number.isFinite(data.online)) state.online = data.online;
  if (data.bonuses) state.bonuses = data.bonuses;
  persist();
}

const tgsCache = new Map();

function customGiftVisual(gift, size = 64) {
  if (!gift?.custom) return '';
  return `<span class="tgsticker" data-tgs="/api/gifts/${encodeURIComponent(gift.id)}/animation" aria-label="${escapeHtml(gift.n || gift.name || 'Подарок')}" style="width:${size}px;height:${size}px"></span>`;
}

function giftVisual(gift, size = 64) {
  if (gift?.custom) return customGiftVisual(gift,size);
  if (gift && window.ZOVUP_GIFT_ICON) return window.ZOVUP_GIFT_ICON(gift.id,size,false,true);
  return `<span class="gift-emoji" style="font-size:${Math.round(size*.75)}px">${escapeHtml(itemById(gift?.id)?.emoji || '🎁')}</span>`;
}

function initCustomGifts(root = document) {
  if (!window.lottie) return;
  root.querySelectorAll('.tgsticker[data-tgs]').forEach(async element => {
    if (element.dataset.loaded) return;
    element.dataset.loaded = 'true';
    const url = element.dataset.tgs;
    try {
      if (!tgsCache.has(url)) {
        tgsCache.set(url, fetch(url, {credentials:'same-origin'}).then(async response => {
          if (!response.ok) throw new Error(`TGS ${response.status}`);
          return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json();
        }));
      }
      const animationData = await tgsCache.get(url);
      element.textContent = '';
      window.lottie.loadAnimation({
        container:element,
        renderer:'svg',
        loop:true,
        autoplay:true,
        animationData:JSON.parse(JSON.stringify(animationData)),
      });
    } catch {
      element.textContent = '🎁';
    }
  });
}

function toast(message) {
  let stack = $('.toast-stack');
  if (!stack) {
    stack = document.createElement('div');
    stack.className = 'toast-stack';
    document.body.appendChild(stack);
  }
  const item = document.createElement('div');
  item.className = 'toast';
  item.textContent = message;
  stack.appendChild(item);
  setTimeout(() => item.remove(), 2800);
}

function rarityChip(item) {
  return `<span><i class="rarity-dot" style="--rarity:${RARITY_COLORS[item.rarity]}"></i>${item.rarity}</span>`;
}

function itemCard(item, options = {}) {
  const selected = options.selected ? ' selected' : '';
  const action = options.action ? `<button class="select-btn" onclick="${options.action}">Выбрать</button>` : '';
  const gift = (state.gifts || []).find(candidate => candidate.id === item.id);
  const visual = giftVisual(gift || item,72);
  return `<article class="item-card${selected}" style="--rarity:${RARITY_COLORS[item.rarity]}" ${options.click ? `onclick="${options.click}"` : ''}>
    <div class="item-visual">${visual}</div>
    <b class="item-name">${escapeHtml(item.name)}</b>
    <div class="item-meta">${rarityChip(item)}<span class="item-price">${formatPrice(item.value)}</span></div>
    ${action}
  </article>`;
}

function inventoryInstanceCard(item,index,{selected=false,actions=false}={}) {
  const gift = state.gifts.find(candidate=>candidate.id===item.id);
  return `<article class="item-card inventory-instance${selected?' selected':''}" style="--rarity:${RARITY_COLORS[item.rarity]}" ${actions?`onclick="openInventoryPreview(${index})"`:`onclick="toggleSourceIndex(${index})"`}>
    <div class="item-visual">${giftVisual(gift || item,136)}</div>
    <b class="item-name">${escapeHtml(item.name)}</b>
    <div class="item-meta">${rarityChip(item)}<span class="item-price">${formatPrice(item.value)}</span></div>
    <div class="inventory-item-actions${actions?' has-item-actions':''}">
      ${actions
        ? `<button onclick="event.stopPropagation();upgradeInventoryItem(${index})">Улучшить</button><button class="sell-action" title="Продать за ${formatPrice(item.value)}" aria-label="Продать за ${formatPrice(item.value)}" onclick="event.stopPropagation();sellInventoryItem(${index})" ${state.sellingIndex===index?'disabled':''}>${state.sellingIndex===index?'Продаём…':'Продать'}</button><button type="button" class="withdraw-action" title="Вывод" onclick="event.stopPropagation()">Вывод</button>`
        : `<button onclick="event.stopPropagation();toggleSourceIndex(${index})">${selected?'Убрать из ставки':'Добавить в ставку'}</button>`}
    </div>
  </article>`;
}

function header() {
  const tabs = [
    ['home','Главная'],['upgrader','Апгрейдер'],['inventory','Инвентарь'],['cases','Кейсы'],['settings','Настройки'],
    ...(state.isAdmin ? [['admin','Админ']] : [])
  ];
  return `<header class="header">
    <div class="brand">
      <div class="brand-mark">ZV</div>
      <div><div class="brand-name">ZovUp</div><div class="online"><i></i><span>${format(state.online)} онлайн</span></div></div>
    </div>
    <nav class="nav">${tabs.map(([id,label]) => `<button class="${state.view === id || (id==='cases'&&state.view==='case-detail') ? 'active':''}" onclick="navigate('${id}')">${label}</button>`).join('')}</nav>
    <div class="header-actions">
      <div class="balance"><strong id="headerBalance">${formatBalance(state.balance)}</strong></div>
      <button class="avatar-btn" title="Профиль" onclick="toggleProfileMenu()">${window.Telegram?.WebApp?.initDataUnsafe?.user?.photo_url ? `<img src="${escapeHtml(window.Telegram.WebApp.initDataUnsafe.user.photo_url)}" alt="" style="width:44px;height:44px;border-radius:13px;object-fit:cover">` : '🦊'}</button>
    </div>
    ${state.profileMenu ? `<div class="profile-menu"><button onclick="navigate('profile')">Профиль</button><button onclick="navigate('inventory')">Мои предметы</button><button onclick="navigate('settings')">Настройки</button></div>` : ''}
  </header>`;
}

function homePage() {
  const operations = state.operations.filter(operation => operation.won).slice(0,4);
  return `<main class="main page-enter">
    <section class="hero">
      <div class="hero-copy">
        <div class="eyebrow">Игровая платформа ZovUp</div>
        <h1>Улучши свою коллекцию</h1>
        <p>Открывайте кейсы и улучшайте предметы из своей коллекции.</p>
        <button class="primary" onclick="navigate('upgrader')">Перейти к апгрейдеру</button>
      </div>
      <div class="hero-art" aria-hidden="true">
        <div class="hero-item one"><span>💎</span></div>
        <div class="hero-item two"><span>👑</span></div>
        <div class="hero-item three"><span>⚔️</span></div>
      </div>
    </section>
    <div class="section-head"><h2>Последние операции</h2><button onclick="navigate('upgrader')">Все операции →</button></div>
    <section class="operations">${operations.length ? operations.map((operation,index) => `<article class="operation">
      ${(() => {
        const gift = state.gifts.find(item => item.id === operation.gift_id);
        const item = itemById(operation.gift_id);
        const icon = gift ? giftVisual(gift,38) : item ? giftVisual(item,38) : (operation.won ? '✦' : '◈');
        return `<div class="mini-avatar">${icon}</div>`;
      })()}
      <div class="operation-main"><b>${escapeHtml(operation.gift_name)}</b><span>${escapeHtml(operation.display_name || operation.user)} · ${operation.type === 'case' ? 'выбил из кейса' : (operation.won ? 'улучшил предмет' : 'неудачный апгрейд')}</span></div>
      <div class="operation-price">${formatPrice(operation.value)}</div>
    </article>`).join('') : `<div class="operation"><div class="mini-avatar">◈</div><div class="operation-main"><b>Операций пока нет</b><span>Результаты кейсов и апгрейдов появятся здесь</span></div></div>`}    </section>
    <div class="section-head"><h2>Разделы платформы</h2></div>
    <section class="home-games">
      <article class="home-game" onclick="navigate('cases')"><img src="/cases.png" alt="Кейсы"><div class="home-game-overlay"><span>Кейсы</span><b>Открывай предметы</b></div></article>
      <article class="home-game" onclick="navigate('upgrader')"><img src="/upgrader.png" alt="Апгрейдер"><div class="home-game-overlay"><span>Апгрейдер</span><b>Улучши предмет</b></div></article>
    </section>
  </main>`;
}

function navigate(view) {
  if ((state.previewing || state.upgradeRolling) && view !== 'upgrader') { toast('Дождитесь завершения апгрейдера'); return; }
  state.view = view;
  state.profileMenu = false;
  closeModal();
  render();
  if (view === 'admin' && state.isAdmin && !state.adminAccounts.length) loadAdminAccounts();
  window.scrollTo({ top:0, behavior:'smooth' });
}

function clearUpgradeOutcome() {
  state.upgradeOutcome = null;
  state.spinChance = null;
  state.pointerRotation = 0;
  $('.chance-wheel')?.classList.remove('success','failure');
  const pointer=$('#wheelPointer');
  if(pointer){
    pointer.style.transition='none';
    pointer.style.transform='rotate(0deg)';
    void pointer.offsetWidth;
    pointer.style.removeProperty('transition');
  }
  const label = $('.wheel-core span');
  if (label) label.textContent = 'ШАНС';
}

async function loadAdminAccounts() {
  try {
    const result = await api('/api/admin/accounts');
    state.adminAccounts = result.accounts || [];
    if (!state.previewing && !state.upgradeRolling) render();
  } catch (error) { toast(error.message); }
}

function toggleProfileMenu() {
  if (state.previewing || state.upgradeRolling) return;
  state.profileMenu = !state.profileMenu;
  render();
}

function useUpgrader() {
  const config = state.upgraderConfig;
  const target = itemById(state.targetId);
  const stake = upgradeStake();
  const chance = !stake || !target || target.value <= stake ? 0
    : Math.min(config.maxChance, Math.max(config.minChance,
      Number((stake / target.value * 100 * (1 - config.houseEdge)).toFixed(2))));
  return {config,target,stake,chance,locked:state.previewing || state.upgradeRolling};
}

function updateChance() {
  if ((state.upgradeRolling || state.upgradeOutcome) && Number.isFinite(state.spinChance)) {
    state.chance = state.spinChance;
    return;
  }
  state.chance = useUpgrader().chance;
}

function upgraderWheel() {
  updateChance();
  const chance = state.chance || 0;
  const arcWidth = chance > 0 ? Math.max(3, Math.min(chance, MAX_CHANCE) * 3.6) : 0;
  const ticks = Array.from({length:72},(_,index) => {
    const major = index % 6 === 0;
    const r1 = major ? 176 : 181;
    return `<line x1="200" y1="${200-r1}" x2="200" y2="10" transform="rotate(${index*5} 200 200)" class="${major?'wheel-tick major':'wheel-tick'}"/>`;
  }).join('');
  const outcomeClass = state.upgradeOutcome ? ` ${state.upgradeOutcome}` : '';
  const label = state.upgradeOutcome === 'success' ? 'ПОБЕДА' : state.upgradeOutcome === 'failure' ? 'ПРОИГРЫШ' : 'ШАНС';
  const parts = wheelChanceParts(chance);
  const thinSpace = String.fromCharCode(8201);
  const promptTargetRaw = itemById(state.targetId);
  const promptTarget = promptTargetRaw && promptTargetRaw.value > useUpgrader().stake ? promptTargetRaw : null;
  return `<div class="upgrader-wheel-wrap">
    <div class="chance-wheel${state.upgradeRolling?' spinning':''}${outcomeClass}${chance<=0&&!state.upgradeRolling?' is-idle':''}">
      <div class="wheel-scale">
        <svg class="wheel-svg" viewBox="0 0 400 400" aria-label="Шанс улучшения ${formatWheelChance(chance)}">
          <defs>
            <radialGradient id="wheelGlowGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0" stop-color="#5b6cff" stop-opacity="0.18"/>
              <stop offset="1" stop-color="#5b6cff" stop-opacity="0"/>
            </radialGradient>
            <radialGradient id="wheelInnerGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0" stop-color="#141936"/>
              <stop offset="1" stop-color="#0c1022"/>
            </radialGradient>
            <linearGradient id="wheelArcGold" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stop-color="#ffd34d"/>
              <stop offset="1" stop-color="#ffb000"/>
            </linearGradient>
            <linearGradient id="wheelTailArcGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stop-color="#f5c542" stop-opacity="0"/>
              <stop offset="1" stop-color="#f5c542" stop-opacity="0.85"/>
            </linearGradient>
            <filter id="wheelArcGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur in="SourceAlpha" stdDeviation="5" result="blur"/>
              <feFlood flood-color="#f5c542" flood-opacity="0.6" result="color"/>
              <feComposite in="color" in2="blur" operator="in" result="glow"/>
              <feMerge><feMergeNode in="glow"/><feMergeNode in="SourceGraphic"/></feMerge>
            </filter>
          </defs>
          <circle cx="200" cy="200" r="190" fill="url(#wheelGlowGrad)"/>
          <g>${ticks}</g>
          <circle class="wheel-track" cx="200" cy="200" r="150" fill="none" stroke="#222845" stroke-width="18"/>
          <circle cx="200" cy="200" r="150" fill="none" stroke="rgba(255,255,255,0.05)" stroke-width="1"/>
          <circle cx="200" cy="200" r="128" fill="url(#wheelInnerGrad)" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>
          <path class="wheel-success" d="${arcWidth ? wheelArcPath(arcWidth) : ''}" data-arc-width="${arcWidth}" fill="none" stroke="url(#wheelArcGold)" stroke-width="18" stroke-linecap="round" filter="url(#wheelArcGlow)"/>
          <g class="wheel-pointer" id="wheelPointer" style="transform:rotate(${state.pointerRotation||0}deg)">
            <path d="M200 36 L190 58 L210 58 Z" fill="#ffffff" stroke="#ffffff" stroke-width="1.5" stroke-linejoin="round"/>
          </g>
          <text class="wheel-number${chance<=0?' is-zero':''}" id="wheelChance" x="200" y="196" text-anchor="middle" dominant-baseline="central" font-size="${parts.size}">${parts.number}<tspan class="wheel-percent" font-size="28">${thinSpace}%</tspan></text>
          <text class="wheel-caption${chance<=0?' is-zero':''}" x="201.5" y="236" text-anchor="middle">${escapeHtml(label)}</text>
        </svg>
      </div>
      <div class="wheel-center-prompt">${promptTarget?`<b>${escapeHtml(promptTarget.name)}</b><small>${formatPrice(promptTarget.value)}</small>`:`<span class="wheel-center-plus">+</span><b>Выберите цель</b>`}</div>
    </div>
    <div class="wheel-chance-caption">Шанс улучшения <b id="wheelChanceCaption">${formatWheelChance(chance)}</b></div>
  </div>`;
}

function wheelArcWidth(chance) {
  return chance>0?Math.max(UPGRADE_WHEEL_CONFIG.minArcDegrees,chance*3.6):0;
}

function formatWheelChance(chance) {
  return chance>0?`${Number(chance).toFixed(2).replace('.',',')} %`:'0 %';
}

function wheelChanceParts(chance) {
  const number = chance > 0 ? Number(chance).toFixed(2).replace('.', ',') : '0';
  const visible = `${number} %`;
  const size = visible.length > 7 ? 34 : visible.length > 6 ? 40 : 46;
  return {number, size};
}

function wheelArcPath(arcWidth) {
  const point = angle => ({
    x: (200 + 150 * Math.sin(angle * Math.PI / 180)).toFixed(2),
    y: (200 - 150 * Math.cos(angle * Math.PI / 180)).toFixed(2)
  });
  const start = point(180 - arcWidth / 2);
  const end = point(180 + arcWidth / 2);
  const largeArc = arcWidth > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A 150 150 0 ${largeArc} 1 ${end.x} ${end.y}`;
}

function wheelTailPath(lengthDegrees) {
  const point = angle => ({
    x: (200 + 150 * Math.sin(angle * Math.PI / 180)).toFixed(2),
    y: (200 - 150 * Math.cos(angle * Math.PI / 180)).toFixed(2)
  });
  const start = point(-lengthDegrees);
  const end = point(0);
  return `M ${start.x} ${start.y} A 150 150 0 0 1 ${end.x} ${end.y}`;
}

function animateWheelArc(pathEl, chance) {
  if (!pathEl) return;
  const targetArc = chance > 0 ? Math.max(UPGRADE_WHEEL_CONFIG.minArcDegrees, Math.min(chance, MAX_CHANCE) * 3.6) : 0;
  if (targetArc <= 0) {
    if (pathEl._arcRaf) cancelAnimationFrame(pathEl._arcRaf);
    pathEl._arcRaf = null;
    pathEl.setAttribute('d', '');
    pathEl.dataset.arcWidth = '0';
    return;
  }
  const from = Number(pathEl.dataset.arcWidth || 0);
  if (from === targetArc) { pathEl.setAttribute('d', wheelArcPath(targetArc)); return; }
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const duration = reducedMotion ? 0 : 350;
  if (pathEl._arcRaf) cancelAnimationFrame(pathEl._arcRaf);
  const startedAt = performance.now();
  const step = now => {
    const t = duration ? Math.min(1, (now - startedAt) / duration) : 1;
    const eased = 1 - Math.pow(1 - t, 3);
    const current = from + (targetArc - from) * eased;
    pathEl.setAttribute('d', wheelArcPath(current));
    pathEl.dataset.arcWidth = current.toFixed(2);
    if (t < 1) {
      pathEl._arcRaf = requestAnimationFrame(step);
    } else {
      pathEl._arcRaf = null;
      pathEl.dataset.arcWidth = String(targetArc);
      pathEl.setAttribute('d', wheelArcPath(targetArc));
    }
  };
  pathEl._arcRaf = requestAnimationFrame(step);
}

function upgraderBet() {
  const {locked, stake} = useUpgrader();
  const selected = selectedSourceEntries();
  return `<section class="upgrader-card upgrader-bet">
    <div class="upgrader-card-head"><span>Ваша ставка</span><span class="bet-count">${selected.length}/3</span></div>
    <div class="bet-items">
      ${selected.length ? selected.map(({item, index}) => `<div class="bet-item">
        ${giftVisual(item, 44)}
        <div><b>${escapeHtml(item.name)}</b><small style="color:#f5c542;font-weight:800;font-size:11px">${formatPrice(item.value)}</small></div>
        <button class="bet-remove" aria-label="Убрать ${escapeHtml(item.name)}" onclick="removeSourceIndex(${index})" ${locked?'disabled':''}>×</button>
      </div>`).join('') : `<div class="bet-empty">Выберите предметы или сумму с баланса</div>`}
    </div>
    <div class="bet-total">Сумма ставки <b class="bet-total-value upgrader-bet-total">${formatPrice(stake)}</b></div>
    <button class="bet-clear" onclick="resetBet()" ${locked||(!selected.length&&!state.upgradeBalance)?'disabled':''}>Убрать ставку</button>
  </section>`;
}

function upgraderTarget() {
  const {target, locked, stake} = useUpgrader();
  const selectedTarget = target && target.value > stake ? target : null;
  if (!selectedTarget) {
    return `<section class="upgrader-card upgrader-target">
      <div class="upgrader-card-head"><span>Цель апгрейда</span></div>
      <div class="target-empty">Выберите цель</div>
      <button class="bet-clear" disabled>Убрать цель</button>
    </section>`;
  }
  return `<section class="upgrader-card upgrader-target">
    <div class="upgrader-card-head"><span>Цель апгрейда</span></div>
    <div class="target-selected">
      ${giftVisual(selectedTarget, 96)}
      <b>${escapeHtml(selectedTarget.name)}</b>
      <span class="target-price">${formatPrice(selectedTarget.value)}</span>
      <span class="rarity-badge" style="--rarity:${RARITY_COLORS[selectedTarget.rarity]||'#9DA8C7'}">${escapeHtml(selectedTarget.rarity||'')}</span>
    </div>
    <button class="bet-clear" onclick="clearTarget()" ${locked?'disabled':''}>Убрать цель</button>
  </section>`;
}

function upgraderControls() {
  const {locked, stake, chance, config} = useUpgrader();
  const target = itemById(state.targetId);
  const edge = config?.houseEdge ?? upgradeHouseEdge();
  const chanceOverMax = Boolean(target && stake > 0 && stake / target.value * 100 * (1 - edge) > MAX_CHANCE);
  const eligible = stake > 0 && !chanceOverMax && targetIsEnabled(target) && target && target.value > stake && state.upgradeBalance <= state.balance;
  const maxBalanceBet = upgradeMaxBalanceBet();
  if (state.upgradeBalance > maxBalanceBet) state.upgradeBalance = maxBalanceBet;
  const balanceBlocked = locked || !target;
  const displayAmount = state.currency === 'usd' ? (state.upgradeBalance * USD_PER_STAR).toFixed(2) : state.upgradeBalance;
  const maxAmount = state.currency === 'usd' ? (maxBalanceBet * USD_PER_STAR).toFixed(2) : maxBalanceBet;
  const inputStep = state.currency === 'usd' ? '.01' : '1';
  const progress = maxBalanceBet ? Math.min(100, state.upgradeBalance / maxBalanceBet * 100) : 0;
  const atMaxChance = chance >= MAX_CHANCE;
  const buttonText = state.previewing ? 'ИГРАЕМ…' : state.upgradeRolling ? 'ПРОКРУТКА…' : eligible ? `Улучшить · ${chance.toFixed(2)}%` : 'Улучшить · 0 %';
  return `<section class="upgrader-controls">
    <div class="control-balance${balanceBlocked ? ' is-blocked' : ''}">
      <div class="balance-top-row">
        <label for="upgradeBalanceInput">Сумма баланса</label>
        <span class="balance-pos-max">макс. ${formatBalance(maxBalanceBet)}</span>
      </div>
      ${!target ? `<div class="balance-hint">Сначала выберите цель</div>` : ''}
      <div class="balance-input-row"><input id="upgradeBalanceInput" type="number" min="0" max="${maxAmount}" step="${inputStep}" value="${displayAmount}" oninput="setUpgradeBalance(this.value,false)" onchange="setUpgradeBalance(this.value,true)" ${balanceBlocked?'disabled':''}><span>${state.currency==='usd'?'$':'★'}</span></div>
      <input class="upg-slider balance-slider" id="upgradeBalanceSlider" type="range" min="0" max="${maxBalanceBet}" step="1" value="${state.upgradeBalance}" style="--slider-progress:${progress}%" oninput="setUpgradeBalance(this.value,false,true)" aria-label="Сумма ставки с баланса" ${balanceBlocked?'disabled':''}>
      <div class="balance-scale"><span>0</span><span>${formatPrice(maxBalanceBet)}</span></div>
      <div class="balance-chips">
        <button onclick="setBalanceBetPercent(10)" ${balanceBlocked?'disabled':''}>+10%</button>
        <button onclick="setBalanceBetPercent(25)" ${balanceBlocked?'disabled':''}>+25%</button>
        <button onclick="setBalanceBetPercent(50)" ${balanceBlocked?'disabled':''}>50%</button>
        <button onclick="setBalanceBetPercent('max')" ${balanceBlocked?'disabled':''}>Макс</button>
        <button onclick="setBalanceBetPercent('reset')" ${balanceBlocked?'disabled':''}>Сброс</button>
      </div>
      <div class="control-total${atMaxChance ? ' is-max' : ''}">Общая ставка: <b class="control-total-value upgrader-bet-total">${formatPrice(stake)}</b> · шанс <b class="control-chance">${chance ? chance.toFixed(2) + '%' : '0%'}</b>${atMaxChance ? ' <span class="max-badge">МАКС</span>' : ''} · с баланса: <b class="balance-current">${formatPrice(state.upgradeBalance)}</b></div>
      ${chanceOverMax ? `<div class="upgrade-warning" role="alert">Шанс не может быть выше 80%. Уберите предмет или выберите цель дороже</div>` : ''}
    </div>
    <div class="control-action">
      <button class="upgrade-btn primary preview-btn" onclick="previewUpgrade()" ${locked||!eligible?'disabled':''}>${buttonText}</button>
      <small>${eligible ? 'Результат определяется сервером' : `Выберите ставку и цель дороже неё (шанс до ${MAX_CHANCE}%)`}</small>
    </div>
    <div class="control-quick">
      <span>Быстрый выбор цели</span>
      <div class="quick-buttons">
        <button onclick="quickMaxTarget()" aria-label="Самый дорогой предмет" ${locked?'disabled':''}>макс</button>
        <button onclick="setMultiplier(2)" ${locked?'disabled':''}>×2</button>
        <button onclick="setMultiplier(4)" ${locked?'disabled':''}>×4</button>
        <button onclick="setMultiplier(8)" ${locked?'disabled':''}>×8</button>
        <button onclick="setChance(35)" ${locked?'disabled':''}>35%</button>
        <button onclick="setChance(55)" ${locked?'disabled':''}>55%</button>
        <button onclick="setChance(75)" ${locked?'disabled':''}>75%</button>
      </div>
    </div>
  </section>`;
}

function upgraderRecent() {
  const upgrades = (state.recentUpgrades || []).slice(0, 10);
  return `<aside class="upgrader-card upgrader-recent">
    <div class="upgrader-card-head"><span>Последние апгрейды</span></div>
    <div class="upgrader-recent-list">
      ${upgrades.length ? upgrades.map(recentCard).join('') : '<div class="empty-state">Последних апгрейдов пока нет</div>'}
    </div>
  </aside>`;
}

function recentCard(operation) {
  const targetId = operation.upgrade_target_id || operation.gift_id;
  const item = itemById(targetId);
  const gift = state.gifts.find(entry => entry.id === targetId) || item;
  const visual = gift ? giftVisual(gift, 36) : '◈';
  const isMine = operation.username && operation.username === (state.account?.username || state.username);
  const price = operation.target_value || (item ? item.value : operation.value);
  return `<article class="upgrader-recent-item ${operation.won ? 'is-win' : 'is-loss'}">
    <div class="recent-visual">${visual}</div>
    <div class="recent-info">
      <b>${escapeHtml(item ? item.name : operation.gift_name)}</b>
      <span class="recent-price">${formatPrice(price)}</span>
    </div>
    ${isMine ? '<span class="recent-you">Вы</span>' : ''}
  </article>`;
}

function upgraderSourceEntries() {
  const query = ($('#upgSourceSearch')?.value || '').trim().toLowerCase();
  const sort = $('#upgSourceSort')?.value || 'default';
  const entries = state.sourceInventory.map((id, index) => ({item: itemById(id), index}))
    .filter(entry => entry.item && (!query || entry.item.name.toLowerCase().includes(query)));
  if (sort === 'priceAsc') entries.sort((a, b) => a.item.value - b.item.value);
  if (sort === 'priceDesc') entries.sort((a, b) => b.item.value - a.item.value);
  return entries;
}

function upgraderInventory() {
  const total = state.sourceInventory.map(id => itemById(id)).filter(Boolean).length;
  const entries = upgraderSourceEntries();
  return `<article class="upgrader-card">
    <div class="list-head"><h2>Мои предметы</h2><span>${total} доступно</span></div>
    <div class="list-tools">
      <input type="text" id="upgSourceSearch" placeholder="Поиск по названию" oninput="upgraderFilterSource()">
      <select id="upgSourceSort" onchange="upgraderFilterSource()"><option value="default">Без сортировки</option><option value="priceAsc">Цена по возрастанию</option><option value="priceDesc">Цена по убыванию</option></select>
    </div>
    <div class="item-grid" id="upgSourceGrid">${entries.length ? entries.map(({item, index}) => inventoryCardUpg(item, index)).join('') : `<div class="empty-state">${total ? 'Ничего не найдено' : 'У вас нет предметов'}</div>`}</div>
  </article>`;
}

function upgraderFilterSource() {
  const grid = $('#upgSourceGrid');
  if (!grid) return;
  const entries = upgraderSourceEntries();
  grid.innerHTML = entries.length ? entries.map(({item, index}) => inventoryCardUpg(item, index)).join('') : '<div class="empty-state">Ничего не найдено</div>';
}

function inventoryCardUpg(item, index) {
  const selected = state.sourceIndexes.includes(index);
  return `<article class="item-card-upg${selected ? ' selected' : ''}" style="--rarity:${RARITY_COLORS[item.rarity]||'#9DA8C7'}" onclick="toggleSourceIndex(${index})">
    <div class="visual">${giftVisual(item, 56)}</div>
    <b>${escapeHtml(item.name)}</b>
    <span class="price">${formatPrice(item.value)}</span>
  </article>`;
}

function upgraderTargetItems() {
  const query = ($('#upgTargetSearch')?.value || '').trim().toLowerCase();
  const minimumInput = $('#upgTargetMin')?.value;
  const maximumInput = $('#upgTargetMax')?.value;
  const minimum = minimumInput ? currencyInputToStars(minimumInput) : 0;
  const maximum = maximumInput ? currencyInputToStars(maximumInput) : Infinity;
  const sort = $('#upgTargetSort')?.value || 'default';
  const stake = useUpgrader().stake;
  const minByChance = stake > 0 ? stake * (1 - upgradeHouseEdge()) / (MAX_CHANCE / 100) : 0;
  const items = allItems().filter(item => targetIsEnabled(item) && item.value > stake && item.value >= minByChance && item.value >= minimum && item.value <= maximum && item.name.toLowerCase().includes(query));
  if (sort === 'asc') items.sort((a, b) => a.value - b.value);
  if (sort === 'desc') items.sort((a, b) => b.value - a.value);
  return items;
}

function upgraderCatalog() {
  const items = upgraderTargetItems();
  return `<article class="upgrader-card">
    <div class="list-head"><h2>Выберите цель</h2><span id="upgTargetCount">${items.length} предметов</span></div>
    <div class="list-tools">
      <input type="text" id="upgTargetSearch" placeholder="Поиск по названию" oninput="upgraderFilterTargets()">
      <label>от <input type="number" id="upgTargetMin" min="0" step="0.01" placeholder="0" oninput="upgraderFilterTargets()"></label>
      <label>до <input type="number" id="upgTargetMax" min="0" step="0.01" placeholder="без лимита" oninput="upgraderFilterTargets()"></label>
      <select id="upgTargetSort" onchange="upgraderFilterTargets()"><option value="default">Сортировка</option><option value="asc">Дешевле</option><option value="desc">Дороже</option></select>
    </div>
    <div class="item-grid" id="upgTargetGrid">${items.length ? items.map(targetCardUpg).join('') : '<div class="empty-state">Ничего не найдено</div>'}</div>
  </article>`;
}

function upgraderFilterTargets() {
  const grid = $('#upgTargetGrid');
  if (!grid) return;
  const items = upgraderTargetItems();
  grid.innerHTML = items.length ? items.map(targetCardUpg).join('') : '<div class="empty-state">Ничего не найдено</div>';
  const count = $('#upgTargetCount');
  if (count) count.textContent = `${items.length} предметов`;
}

function targetCardUpg(item) {
  const selected = item.id === state.targetId;
  return `<article class="item-card-upg${selected ? ' selected' : ''}" style="--rarity:${RARITY_COLORS[item.rarity]||'#9DA8C7'}" onclick="selectTarget('${escapeHtml(item.id)}')">
    <div class="visual">${giftVisual(item, 56)}</div>
    <b>${escapeHtml(item.name)}</b>
    <span class="price">${formatPrice(item.value)}</span>
  </article>`;
}

function quickMaxTarget() {
  const {locked, stake, config} = useUpgrader();
  if (locked) return;
  if (!stake || stake <= 0) { toast('Сначала выберите ставку'); return; }
  const houseEdge = config?.houseEdge ?? 0.05;
  const candidates = allItems().filter(item => targetIsEnabled(item) && item.value > stake)
    .filter(item => (stake / item.value) * 100 * (1 - houseEdge) >= 0.01 && upgradeRawChance(stake, item.value) <= MAX_CHANCE);
  if (!candidates.length) { toast('Нет доступной цели'); return; }
  candidates.sort((a, b) => b.value - a.value);
  selectTarget(candidates[0].id);
}

function filteredTargetItems() {
  const query = ($('#targetSearch')?.value || '').trim().toLowerCase();
  const minimumInput = $('#targetMinPrice')?.value;
  const maximumInput = $('#targetMaxPrice')?.value;
  const minimum = minimumInput ? currencyInputToStars(minimumInput) : 0;
  const maximum = maximumInput ? currencyInputToStars(maximumInput) : Infinity;
  const sort = $('#targetSort')?.value || 'default';
  const stake = useUpgrader().stake;
  const minByChance = stake > 0 ? stake * (1 - upgradeHouseEdge()) / (MAX_CHANCE / 100) : 0;
  const items = allItems().filter(item => targetIsEnabled(item) && item.value > stake && item.value >= minByChance && item.value >= minimum && item.value <= maximum && item.name.toLowerCase().includes(query));
  if (sort === 'asc') items.sort((a, b) => a.value - b.value);
  if (sort === 'desc') items.sort((a, b) => b.value - a.value);
  return items;
}

function InventoryGrid() {
  const entries = state.sourceInventory.map((id, index) => ({item: itemById(id), index})).filter(entry => entry.item);
  return `<article class="inventory-panel upgrader-inventory-panel">
    <div class="inventory-head"><h2>Мои предметы</h2><span>${entries.length} доступно</span></div>
    <div class="tools"><input class="search" id="sourceSearch" placeholder="Поиск по названию" oninput="filterInventory()"><select class="filter" id="sourceSort" onchange="state.sourceSort=this.value;filterInventory()"><option value="default" ${state.sourceSort==='default'?'selected':''}>Без сортировки</option><option value="priceAsc" ${state.sourceSort==='priceAsc'?'selected':''}>Цена: по возрастанию</option><option value="priceDesc" ${state.sourceSort==='priceDesc'?'selected':''}>Цена: по убыванию</option></select></div>
    <div class="inventory-grid upgrader-item-grid" id="sourceGrid">${entries.length ? entries.map(({item, index}) => inventoryInstanceCard(item, index, {selected: state.sourceIndexes.includes(index)})).join('') : '<div class="empty-state">У вас нет предметов</div>'}</div>
  </article>`;
}

function TargetCatalog() {
  if (!state.targetLimit) state.targetLimit = useUpgrader().config.targetPageSize;
  const items = filteredTargetItems();
  const visible = items.slice(0, state.targetLimit);
  return `<article class="inventory-panel upgrader-catalog-panel">
    <div class="inventory-head"><h2>Выберите цель</h2><span>${items.length} предметов</span></div>
    <div class="target-filters">
      <input class="search" id="targetSearch" placeholder="Поиск по названию" oninput="filterTargets()">
      <label>от <input class="filter" id="targetMinPrice" type="number" min="0" placeholder="0" oninput="filterTargets()"></label>
      <label>до <input class="filter" id="targetMaxPrice" type="number" min="0" placeholder="без лимита" oninput="filterTargets()"></label>
      <select class="filter" id="targetSort" onchange="filterTargets()"><option value="default">Сортировка</option><option value="asc">Дешевле</option><option value="desc">Дороже</option></select>
    </div>
    <div class="inventory-grid upgrader-item-grid" id="targetGrid">${visible.length ? visible.map(item => itemCard(item, {selected: item.id === state.targetId, click: `selectTarget('${escapeHtml(item.id)}')`})).join('') : '<div class="empty-state">Подходящих целей нет</div>'}</div>
    ${items.length > visible.length ? `<button class="catalog-more" onclick="loadMoreTargets()">Показать ещё (${items.length - visible.length})</button>` : ''}
  </article>`;
}

function inventoryPanels() {
  return `<section class="inventory-layout">${InventoryGrid()}${TargetCatalog()}</section>`;
}

function formatUSD(stars) {
  return '$' + (Number(stars) * USD_PER_STAR).toFixed(2);
}

function selectedSourceEntries() {
  return state.sourceIndexes.map(index => ({item: itemById(state.sourceInventory[index]), index}))
    .filter(entry => entry.item);
}

function ResultModal(won,item,result) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `<div class="modal result-modal upgrader-result-modal" role="dialog" aria-modal="true">
    <div class="result-content"><div class="result-emblem ${won?'won':'lost'}">${won?'✦':'◈'}</div>
      <span class="result-kicker">${won?'ZOVUP · ПОБЕДА':'ZOVUP · АПГРЕЙД'}</span>
      <h2>${won?'Победа!':'Не повезло'}</h2>
      ${won&&item?`<div class="result-gift-visual">${giftVisual(state.gifts.find(entry=>entry.id===item.id)||item,100)}</div><h3>+ ${escapeHtml(item.name)}</h3><p class="win">${formatPrice(item.value)}</p>`:`<p class="lose">Ставка не сыграла · ${formatPrice(result.stake)}</p>${result.cashback?`<p class="cashback-result">Кешбек +${formatPrice(result.cashback)}</p>`:''}`}
      <p class="result-roll">Ролл ${Number(result.roll).toFixed(2)} · шанс ${Number(result.chance).toFixed(2)}%</p>
      <button class="primary" onclick="closeModal()">Продолжить</button>
    </div>
  </div>`;
  document.body.appendChild(backdrop);
  backdrop.onclick = event=>{if(event.target===backdrop)closeModal();};
  initCustomGifts(backdrop);
}

function upgraderPage() {
  return `<main class="main page-enter upgrader-page">
    <div class="upgrader-page-header">
      <div><h1>ZovUp · Апгрейдер</h1><p>Соберите ставку и испытайте удачу</p></div>
      <div class="upgrader-page-balance"><b>${formatBalance(state.balance)}</b></div>
    </div>
    <div class="upgrader-top">
      ${upgraderRecent()}
      ${upgraderBet()}
      ${upgraderWheel()}
      ${upgraderTarget()}
    </div>
    ${upgraderControls()}
    <section class="upgrader-lists">
      ${upgraderInventory()}
      ${upgraderCatalog()}
    </section>
  </main>`;
}

function setChance(chance) {
  const stake = upgradeStake();
  if (!stake) { toast('Сначала выберите предметы или добавьте звёзды'); return; }
  const config = useUpgrader().config;
  const target = allItems().filter(item=>targetIsEnabled(item)&&item.value>stake&&upgradeRawChance(stake,item.value)<=MAX_CHANCE)
    .sort((left,right)=>Math.abs(calcUpgradeChance(stake,left.value,config)-chance)
      -Math.abs(calcUpgradeChance(stake,right.value,config)-chance))[0];
  if (!target) { toast('В каталоге нет подходящей цели'); return; }
  clearUpgradeOutcome();
  state.targetId = target.id; state.upgradeRequestId = null; clampBalanceBetToMax(); persist(); render();
  toast(`Подобрана цель с шансом ${state.chance.toFixed(2)}%`);
}

function setMultiplier(multiplier) {
  const stake = upgradeStake();
  if (!stake) { toast('Сначала выберите предметы или добавьте звёзды'); return; }
  const target = allItems().filter(item=>targetIsEnabled(item)&&item.value>stake&&upgradeRawChance(stake,item.value)<=MAX_CHANCE)
    .sort((a,b)=>Math.abs(a.value-stake*multiplier)-Math.abs(b.value-stake*multiplier))[0];
  if (!target) { toast('Для этого множителя нет подходящей цели'); return; }
  clearUpgradeOutcome();
  state.targetId = target.id; state.upgradeRequestId = null; clampBalanceBetToMax(); persist(); render();
  toast(`Подобрана цель ×${multiplier}: ${target.name}`);
}

function calcUpgradeChance(stake,targetValue,config=useUpgrader().config) {
  if (!stake||!targetValue||targetValue<=stake) return 0;
  return Math.min(config.maxChance,Math.max(config.minChance,
    Number((stake/targetValue*100*(1-config.houseEdge)).toFixed(2))));
}

function setUpgradeBalance(value, repaint=true, rawStars=false) {
  const previousTargetId=state.targetId;
  const amount = rawStars ? Number(value) : Number(value)===0 ? 0 : currencyInputToStars(value);
  if (value===''||value===null) {
    state.upgradeBalance=0;
  } else if (!Number.isSafeInteger(amount)||amount<0||amount>state.balance) {
    toast('Введите сумму в пределах доступного баланса');
    if (repaint) render();
    return;
  } else {
    state.upgradeBalance=amount;
  }
  clearUpgradeOutcome();
  state.upgradeRequestId=null;
  if (itemById(state.targetId)?.value<=upgradeStake()) state.targetId=null;
  state.chance=useUpgrader().chance;
  persist();
  if (repaint||previousTargetId!==state.targetId) {
    render();
    return;
  }
  refreshUpgraderControls();
}

function addUpgradeBalance(amount) {
  if (useUpgrader().locked) return;
  const next = amount < 0 ? state.balance : amount === 0 ? 0 : Math.min(state.balance, state.upgradeBalance + amount);
  setUpgradeBalance(next,true,true);
}

function resetUpgrade() {
  resetBet();
  clearTarget();
  toast('Параметры сброшены');
}

function resetBet() {
  if (useUpgrader().locked) return;
  clearUpgradeOutcome();
  state.sourceIndexes = [];
  state.upgradeBalance = 0;
  state.upgradeRequestId=null;
  state.chance = 0;
  if (itemById(state.targetId)?.value<=upgradeStake()) state.targetId=null;
  persist();
  render();
}

function clearTarget() {
  if (useUpgrader().locked) return;
  state.targetId=null;
  state.upgradeRequestId=null;
  clearUpgradeOutcome();
  persist();
  render();
}

async function previewUpgrade() {
  if (state.previewing || state.upgradeRolling) return;
  if (!state.sourceIndexes.length && !state.upgradeBalance) { toast('Выберите предметы или добавьте звёзды'); return; }
  if (!state.targetId) { toast('Выберите целевой предмет'); return; }
  if (!state.apiReady) { toast('Откройте приложение через Telegram'); return; }
  const target = itemById(state.targetId);
  if (!target || state.sourceIndexes.some(index=>!itemById(state.sourceInventory[index]))) { toast('Исходный предмет больше не находится в инвентаре'); return; }
  if (!targetIsEnabled(target)) { toast('Этот подарок сейчас выключен в апгрейдере'); return; }
  if (target.value <= upgradeStake()) { toast('Цель должна быть дороже ставки'); return; }
  clearUpgradeOutcome();
  state.profileMenu = false;
  state.upgradeRequestId ||= crypto.randomUUID();
  state.previewing = true;
  render();
  try {
    const result = await api('/api/upgrades', {
      itemIds:state.sourceIndexes.map(index=>state.sourceInventory[index]),
      targetId:target.id,
      balanceAmount:state.upgradeBalance,
      requestId:state.upgradeRequestId,
    });
    applyServerState(result);
    const won = result.win;
    if (typeof won!=='boolean'||!Number.isFinite(result.chance)||!Number.isFinite(result.roll)
      ||result.chance<0||result.chance>100||result.roll<0||result.roll>=100) {
      throw new Error('Сервер вернул неполный результат апгрейда');
    }
    state.previewing = false;
    state.upgradeRolling = true;
    state.spinChance = result.chance;
    state.chance = state.spinChance;
    state.upgradeOutcome = null;
    state.sourceIndexes = [];
    state.upgradeBalance = 0;
    state.targetId=null;
    render();
    const prize = won ? itemById(result.prizeId) : null;
    const arcWidth=wheelArcWidth(result.chance);
    const finalAngle=(180-arcWidth/2+result.roll*3.6)%360;
    state.pointerRotation = await animateUpgradePointer(finalAngle);
    state.upgradeOutcome = won ? 'success' : 'failure';
    playSound(won ? 'win' : 'lose');
    persist();
    render();
    await new Promise(resolve=>window.setTimeout(resolve,UPGRADE_WHEEL_CONFIG.resultPauseMs));
    state.upgradeRolling=false;
    state.upgradeRequestId=null;
    render();
    ResultModal(won,prize,result);
  } catch (error) {
    state.previewing = false;
    state.upgradeRolling = false;
    state.spinChance = null;
    state.upgradeOutcome = null;
    render();
    toast(error.name==='TypeError'?'Сервер не ответил. Нажмите «Улучшить» ещё раз, чтобы безопасно повторить запрос.':error.message||'Не удалось выполнить апгрейд');
  }
}

async function animateUpgradePointer(finalAngle) {
  const pointer = $('#wheelPointer');
  if (!pointer) throw new Error('Не найдена стрелка апгрейдера');
  const currentRotation=state.pointerRotation;
  const currentAngle=((currentRotation%360)+360)%360;
  const total=currentRotation+360*UPGRADE_WHEEL_CONFIG.rotations
    +((finalAngle-currentAngle+360)%360);
  const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const duration=reducedMotion?0:UPGRADE_WHEEL_CONFIG.durationMs;
  const tail=pointer.querySelector('.wheel-tail');
  let tailRaf=null;
  const stopTail=()=>{
    if(tailRaf)cancelAnimationFrame(tailRaf);
    tailRaf=null;
    if(tail){
      tail.style.opacity='0';
      tail.setAttribute('d',wheelTailPath(40));
    }
  };
  if(tail && duration>0){
    const tailStartedAt=performance.now();
    tail.style.opacity='0.9';
    tail.setAttribute('d',wheelTailPath(40));
    const shrinkStart=duration*0.55;
    const stepTail=now=>{
      const elapsed=now-tailStartedAt;
      if(elapsed>=duration){ stopTail(); return; }
      if(elapsed>shrinkStart){
        const factor=Math.max(0,1-(elapsed-shrinkStart)/(duration-shrinkStart));
        const length=40*factor;
        tail.style.opacity=String(0.9*factor);
        tail.setAttribute('d',length>0.5?wheelTailPath(length):'');
      }
      tailRaf=requestAnimationFrame(stepTail);
    };
    tailRaf=requestAnimationFrame(stepTail);
  } else if(tail){
    tail.style.opacity='0';
  }
  pointer.style.transition=`transform ${duration}ms cubic-bezier(0.12, 0.8, 0.2, 1)`;
  pointer.style.transformBox='view-box';
  pointer.style.transformOrigin='200px 200px';
  void pointer.getBoundingClientRect();
  await new Promise(resolve => {
    let finished=false;
    const finish = event => {
      if(event&&(event.target!==pointer||event.propertyName!=='transform'))return;
      if(finished)return;
      finished=true;
      clearTimeout(timer);
      pointer.removeEventListener('transitionend',finish);
      resolve();
    };
    const timer = setTimeout(finish,duration+100);
    pointer.addEventListener('transitionend',finish);
    pointer.style.transform = `rotate(${total}deg)`;
  });
  stopTail();
  return total;
}

async function sellUpgradePrize(index,button) {
  if (!Number.isInteger(index) || index < 0 || state.sellingIndex !== null) return;
  if (button) button.disabled = true;
  state.sellingIndex = index;
  try {
    const item = itemById(state.sourceInventory[index]);
    if (!item) throw new Error('Подарок не найден в инвентаре');
    applyServerState(await api('/api/items/sell',{index}));
    state.sellingIndex = null;
    closeModal();
    render();
    toast(`Продано за ${formatPrice(item.value)}`);
  } catch (error) {
    state.sellingIndex = null;
    if (button) button.disabled = false;
    toast(error.message);
  }
}

function toggleSourceIndex(index) {
  if (useUpgrader().locked) return;
  if (!Number.isInteger(index) || index < 0 || index >= state.sourceInventory.length) { toast('Предмет отсутствует в инвентаре'); return; }
  clearUpgradeOutcome();
  if (state.sourceIndexes.includes(index)) {
    state.sourceIndexes = state.sourceIndexes.filter(selected=>selected!==index);
  } else {
    if (state.sourceIndexes.length >= useUpgrader().config.maxItems) { toast(`Можно выбрать не более ${useUpgrader().config.maxItems} предметов`); return; }
    state.sourceIndexes.push(index);
  }
  if (itemById(state.targetId)?.value <= upgradeStake()) state.targetId = null;
  clampBalanceBetToMax();
  state.upgradeRequestId=null;
  persist();
  render();
}

function removeSourceIndex(index) {
  if (useUpgrader().locked) return;
  clearUpgradeOutcome();
  state.sourceIndexes = state.sourceIndexes.filter(selected=>selected!==index);
  if (itemById(state.targetId)?.value <= upgradeStake()) state.targetId = null;
  clampBalanceBetToMax();
  state.upgradeRequestId=null;
  persist();
  render();
}

function selectTarget(id) {
  if (useUpgrader().locked) return;
  const item = itemById(id);
  if (!targetIsEnabled(item)) { toast('Этот подарок сейчас выключен в апгрейдере'); return; }
  if (item && item.value <= upgradeStake()) {
    toast('Цель должна быть дороже общей ставки');
    return;
  }
  clearUpgradeOutcome();
  state.upgradeRequestId=null;
  state.targetId = id; clampBalanceBetToMax(); persist(); render();
  toast(`Цель выбрана: ${item.name}`);
}

function filterInventory() {
  const query = ($('#sourceSearch')?.value || '').toLowerCase();
  const sort = $('#sourceSort')?.value||state.sourceSort;
  let items = state.sourceInventory.map((id,index)=>({item:itemById(id),index})).filter(entry=>entry.item?.name.toLowerCase().includes(query));
  if (sort === 'priceAsc') items.sort((a,b)=>a.item.value-b.item.value);
  if (sort === 'priceDesc') items.sort((a,b)=>b.item.value-a.item.value);
  const grid=$('#sourceGrid');
  if(grid)grid.innerHTML=items.length?items.map(({item,index})=>inventoryInstanceCard(item,index,{selected:state.sourceIndexes.includes(index)})).join(''):'<div class="empty-state">Нет предметов по запросу</div>';
}

function filterTargets() {
  const grid=$('#targetGrid');
  if(!grid)return;
  const items=filteredTargetItems();
  const visible=items.slice(0,state.targetLimit);
  grid.innerHTML=visible.length?visible.map(item=>itemCard(item,{selected:item.id===state.targetId,click:`selectTarget('${escapeHtml(item.id)}')`})).join():'<div class="empty-state">Подходящих целей нет</div>';
  const more=$('.catalog-more');
  if(more)more.remove();
  if(items.length>visible.length)grid.insertAdjacentHTML('afterend',`<button class="catalog-more" onclick="loadMoreTargets()">Показать ещё (${items.length-visible.length})</button>`);
}

function loadMoreTargets() {
  state.targetLimit+=useUpgrader().config.targetPageSize;
  filterTargets();
}

function refreshUpgraderControls() {
  const {stake,chance,target,locked,config}=useUpgrader();
  const amount=state.currency==='usd'?(state.upgradeBalance*USD_PER_STAR).toFixed(2):state.upgradeBalance;
  const input=$('#upgradeBalanceInput');
  if(input&&document.activeElement!==input)input.value=amount;
  const slider=$('#upgradeBalanceSlider');
  if(slider){slider.max=upgradeMaxBalanceBet();slider.value=state.upgradeBalance;}
  const maxBet=upgradeMaxBalanceBet(); const progress=maxBet?Math.min(100,state.upgradeBalance/maxBet*100):0;
  if(slider)slider.style.setProperty('--slider-progress',`${progress}%`);
  const balanceLabel=$('.balance-current');
  if(balanceLabel)balanceLabel.textContent=formatPrice(state.upgradeBalance);
  $$('.upgrader-bet-total').forEach(element=>element.textContent=formatPrice(stake));
  const chanceLabel=$('#wheelChance');
  if(chanceLabel){
    const parts=wheelChanceParts(chance);
    chanceLabel.setAttribute('font-size',parts.size);
    if(chanceLabel.firstChild)chanceLabel.firstChild.textContent=parts.number;
    chanceLabel.classList.toggle('is-zero',chance<=0);
    const caption=$('.wheel-caption');
    if(caption)caption.classList.toggle('is-zero',chance<=0);
    const chanceCaption=$('#wheelChanceCaption');
    if(chanceCaption)chanceCaption.textContent=formatWheelChance(chance);
  }
  const wheel=$('.chance-wheel');
  if(wheel)wheel.classList.toggle('is-idle',chance<=0);
  const svg=$('.wheel-svg');
  if(svg)svg.setAttribute('aria-label',`Шанс улучшения ${formatWheelChance(chance)}`);
  const arc=$('.wheel-success');
  if(arc)animateWheelArc(arc,chance);
  const button=$('.preview-btn');
  if(button){
    const eligible=stake>0&&targetIsEnabled(target)&&target?.value>stake&&state.upgradeBalance<=state.balance&&!(target&&stake/target.value*100*(1-(config?.houseEdge??0.05))>MAX_CHANCE);
    button.disabled=locked||!eligible;
    button.textContent=eligible?`Улучшить · ${chance.toFixed(2)}%`:'Выберите ставку';
  }
  if (typeof upgraderFilterTargets === 'function') upgraderFilterTargets();
  filterTargets();
}

function calcUpgradeChance(stake,targetValue,config=useUpgrader().config) {
  if (!stake||!targetValue||targetValue<=stake) return 0;
  const maxChance=Math.min(MAX_CHANCE, config?.maxChance ?? MAX_CHANCE);
  const minChance=config?.minChance ?? 0.01;
  const edge=config?.houseEdge ?? 0.05;
  return Math.min(maxChance,Math.max(minChance, Number((stake/targetValue*100*(1-edge)).toFixed(2))));
}

function setUpgradeBalance(value, repaint=true, rawStars=false) {
  const previousTargetId=state.targetId;
  const amount = rawStars ? Number(value) : Number(value)===0 ? 0 : currencyInputToStars(value);
  if (value===''||value===null) {
    state.upgradeBalance=0;
  } else if (!Number.isSafeInteger(amount)||amount<0||amount>state.balance) {
    toast('Введите сумму в пределах доступного баланса');
    if (repaint) render();
    return;
  } else if (amount>0 && !itemById(state.targetId)) {
    toast('Сначала выберите цель');
    if (repaint) render();
    return;
  } else if (amount>upgradeMaxBalanceBet()) {
    state.upgradeBalance=upgradeMaxBalanceBet();
    toast('Максимальный шанс 80%');
  } else {
    state.upgradeBalance=amount;
  }
  clearUpgradeOutcome();
  state.upgradeRequestId=null;
  if (itemById(state.targetId)?.value<=upgradeStake()) state.targetId=null;
  clampBalanceBetToMax();
  state.chance=useUpgrader().chance;
  persist();
  if (repaint||previousTargetId!==state.targetId) { render(); return; }
  refreshUpgraderControls();
}

function stopWinConfetti(backdrop) {
  if (!backdrop) return;
  if (backdrop._confettiRaf) cancelAnimationFrame(backdrop._confettiRaf);
  if (backdrop._confettiTimer) clearTimeout(backdrop._confettiTimer);
  backdrop._confettiRaf=null;
  backdrop._confettiTimer=null;
  backdrop.querySelector('.win-confetti-canvas')?.remove();
}

function launchWinConfetti(backdrop) {
  if (!backdrop||window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  stopWinConfetti(backdrop);
  const canvas=document.createElement('canvas');
  canvas.className='win-confetti-canvas';
  backdrop.appendChild(canvas);
  const ctx=canvas.getContext('2d');
  if (!ctx) { canvas.remove(); return; }
  const dpr=Math.min(2,window.devicePixelRatio||1);
  canvas.width=window.innerWidth*dpr;
  canvas.height=window.innerHeight*dpr;
  ctx.setTransform(dpr,0,0,dpr,0,0);
  const colors=['#f5c542','#ffd34d','#5b6cff','#2ee59d','#ffffff'];
  const small=window.innerWidth<600;
  const particles=[];
  const spawn=(count,power=1)=>{
    for(let i=0;i<count;i++){
      const left=i%2===0;
      particles.push({type:'confetti',x:left?window.innerWidth*0.06:window.innerWidth*0.94,y:window.innerHeight*0.97,vx:(left?1:-1)*(1.5+Math.random()*5)*power,vy:-(10+Math.random()*7)*power,size:5+Math.random()*6,color:colors[(Math.random()*colors.length)|0],circle:Math.random()<0.35,rot:Math.random()*Math.PI*2,vr:(Math.random()-0.5)*0.3,sway:Math.random()*Math.PI*2,life:0,maxLife:180+Math.random()*60});
    }
  };
  const spawnSparks=count=>{
    const cx=window.innerWidth/2;
    const cy=window.innerHeight/2;
    for(let i=0;i<count;i++){
      particles.push({type:'spark',x:cx+(Math.random()-0.5)*Math.min(560,window.innerWidth*0.85),y:cy+(Math.random()-0.5)*Math.min(440,window.innerHeight*0.65),size:3+Math.random()*5,phase:Math.random()*Math.PI*2,life:0,maxLife:150+Math.random()*90,color:'#f5c542'});
    }
  };
  spawn(small?60:120);
  spawnSparks(small?15:30);
  backdrop._confettiTimer=setTimeout(()=>{ if(document.body.contains(backdrop)) spawn(small?20:40,0.75); },700);
  let last=performance.now();
  const frame=now=>{
    const dt=Math.min(3,(now-last)/16.7);
    last=now;
    ctx.clearRect(0,0,window.innerWidth,window.innerHeight);
    let alive=false;
    for(const p of particles){
      if(p.life>=p.maxLife) continue;
      alive=true;
      p.life+=dt;
      const fade=Math.max(0,Math.min(1,(p.maxLife-p.life)/30));
      if(p.type==='confetti'){
        p.vy+=0.32*dt;
        p.sway+=0.08*dt;
        p.x+=(p.vx+Math.sin(p.sway)*1.2)*dt;
        p.y+=p.vy*dt;
        p.rot+=p.vr*dt;
        ctx.save();
        ctx.globalAlpha=fade;
        ctx.translate(p.x,p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle=p.color;
        if(p.circle){ ctx.beginPath(); ctx.arc(0,0,p.size/2,0,Math.PI*2); ctx.fill(); }
        else ctx.fillRect(-p.size/2,-p.size/3,p.size,p.size*0.66);
        ctx.restore();
      } else {
        const twinkle=0.35+0.65*Math.abs(Math.sin(p.phase+p.life*0.08));
        ctx.save();
        ctx.globalAlpha=fade*twinkle;
        ctx.fillStyle=p.color;
        ctx.translate(p.x,p.y);
        const s=p.size;
        ctx.beginPath();
        ctx.moveTo(0,-s);
        ctx.lineTo(s*0.28,-s*0.28);
        ctx.lineTo(s,0);
        ctx.lineTo(s*0.28,s*0.28);
        ctx.lineTo(0,s);
        ctx.lineTo(-s*0.28,s*0.28);
        ctx.lineTo(-s,0);
        ctx.lineTo(-s*0.28,-s*0.28);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
    if(alive){
      backdrop._confettiRaf=requestAnimationFrame(frame);
    } else {
      backdrop._confettiRaf=null;
      canvas.remove();
    }
  };
  backdrop._confettiRaf=requestAnimationFrame(frame);
}

function startWinPriceCounter(backdrop) {
  const el=backdrop.querySelector('.win-price');
  if (!el||!el.isConnected) return;
  const finalValue=Number(el.dataset.price||0);
  const finalText=formatPrice(finalValue);
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent=finalText; return; }
  const duration=800;
  let startedAt=null;
  const step=now=>{
    if(startedAt===null) startedAt=now;
    const t=Math.min(1,(now-startedAt)/duration);
    const eased=1-Math.pow(1-t,3);
    el.textContent=formatPrice(Math.round(finalValue*eased));
    if(t<1&&el.isConnected) requestAnimationFrame(step);
    else el.textContent=finalText;
  };
  requestAnimationFrame(step);
}

function closeWinResult(el) {
  const backdrop=el?.classList?.contains('modal-backdrop')?el:el?.closest?.('.modal-backdrop');
  if (!backdrop||backdrop.classList.contains('closing')) return;
  stopWinConfetti(backdrop);
  if (backdrop._winKeyHandler) document.removeEventListener('keydown',backdrop._winKeyHandler);
  backdrop.classList.add('closing');
  setTimeout(()=>{
    backdrop.remove();
    if (!document.querySelector('.win-result-backdrop')) document.body.classList.remove('result-open');
  },250);
}

function ResultModal(won,item,result) {
  const backdrop=document.createElement('div');
  backdrop.className='modal-backdrop win-result-backdrop';
  const roll=Number(result?.roll||0).toFixed(2);
  const chance=Number(result?.chance||0).toFixed(2);
  backdrop.innerHTML=won?`<div class="result-modal upgrader-result-modal win-result-card" role="dialog" aria-modal="true" aria-label="Победа">
    <div class="result-emblem won">★</div>
    <div class="result-kicker">ZOVUP · ПОБЕДА</div>
    <h2 class="win-title" data-text="Победа!">Победа!</h2>
    <div class="win-item-wrap"><div class="win-rays"></div><div class="result-gift-visual win-item" style="--rarity:${RARITY_COLORS[item?.rarity]||'#f5c542'}">${item?giftVisual(item,124):'✦'}</div></div>
    <h3 class="win-name">+ ${escapeHtml(item?.name||'')}</h3>
    ${item?`<span class="rarity-badge" style="--rarity:${RARITY_COLORS[item.rarity]||'#f5c542'}">${escapeHtml(item.rarity||'')}</span>`:''}
    <div class="win-price" data-price="${item?item.value:0}">$0.00</div>
    <div class="result-roll">Ролл ${roll} · шанс ${chance}%</div>
    <button class="primary win-continue" onclick="closeWinResult(this)">Продолжить</button>
  </div>`:`<div class="result-modal upgrader-result-modal loss-result-card" role="dialog" aria-modal="true" aria-label="Не повезло">
    <div class="result-emblem lost">✕</div>
    <div class="result-kicker loss">ZOVUP · НЕ ПОВЕЗЛО</div>
    <h2>Не повезло</h2>
    <div class="result-gift-visual loss-item">${item?giftVisual(item,104):'🔒'}</div>
    <p class="loss-text">Ставка сгорела</p>
    <div class="result-roll">Ролл ${roll} · шанс ${chance}%</div>
    <button class="primary win-continue" onclick="closeWinResult(this)">Попробовать снова</button>
  </div>`;
  document.body.appendChild(backdrop);
  document.body.classList.add('result-open');
  backdrop.onclick=event=>{ if(event.target===backdrop) closeWinResult(backdrop); };
  const onKey=event=>{ if(event.key==='Escape') closeWinResult(backdrop); };
  backdrop._winKeyHandler=onKey;
  document.addEventListener('keydown',onKey);
  initCustomGifts(backdrop);
  backdrop.querySelector('.win-continue')?.focus({preventScroll:true});
  if(won){
    setTimeout(()=>startWinPriceCounter(backdrop),600);
    launchWinConfetti(backdrop);
  }
}

const __origApplyServerState = applyServerState;
const __origPersist = persist;
let __serverGiftsById = new Map();
let __serverCasesById = new Map();
const LOCAL_CATALOG_KEY = 'zovup:local-catalog:v1';
function __loadLocalCatalog() {
  try {
    const parsed = JSON.parse(localStorage.getItem(LOCAL_CATALOG_KEY) || 'null');
    return {gifts: Array.isArray(parsed?.gifts) ? parsed.gifts : [], cases: Array.isArray(parsed?.cases) ? parsed.cases : []};
  } catch { return {gifts: [], cases: []}; }
}
function __saveLocalCatalog(gifts, cases) {
  try { localStorage.setItem(LOCAL_CATALOG_KEY, JSON.stringify({gifts, cases})); } catch {}
}
function __divergedItems(items, serverById) {
  if (!Array.isArray(items)) return [];
  return items.filter(item => {
    if (!item?.id) return false;
    const serverItem = serverById.get(item.id);
    if (!serverItem) return true;
    try { return JSON.stringify(item) !== JSON.stringify(serverItem); } catch { return true; }
  });
}
function __mergeLocalCatalog(items, candidates) {
  if (!Array.isArray(items) || !candidates.length) return items;
  const byId = new Map(items.filter(item => item?.id).map(item => [item.id, item]));
  for (const candidate of candidates) if (candidate?.id) byId.set(candidate.id, candidate);
  const merged = items.map(item => byId.get(item.id) || item);
  const existing = new Set(items.map(item => item?.id));
  for (const candidate of candidates) if (candidate?.id && !existing.has(candidate.id)) merged.push(candidate);
  return merged;
}
function __collectPreserved(items, serverById, savedItems) {
  const currentById = new Map((Array.isArray(items) ? items : []).filter(item => item?.id).map(item => [item.id, item]));
  const preserved = new Map();
  for (const saved of savedItems || []) if (saved?.id && currentById.has(saved.id)) preserved.set(saved.id, currentById.get(saved.id));
  for (const diverged of __divergedItems(items, serverById)) preserved.set(diverged.id, diverged);
  return [...preserved.values()];
}
applyServerState = function(data) {
  const beforeGifts = Array.isArray(state.gifts) ? [...state.gifts] : [];
  const beforeCases = Array.isArray(state.cases) ? [...state.cases] : [];
  const saved = __loadLocalCatalog();
  const giftCandidates = [...saved.gifts, ...(__serverGiftsById.size ? __divergedItems(beforeGifts, __serverGiftsById) : [])];
  const caseCandidates = [...saved.cases, ...(__serverCasesById.size ? __divergedItems(beforeCases, __serverCasesById) : [])];
  __origApplyServerState(data);
  if (Array.isArray(data?.gifts)) __serverGiftsById = new Map(data.gifts.filter(item => item?.id).map(item => [item.id, item]));
  if (Array.isArray(data?.cases)) __serverCasesById = new Map(data.cases.filter(item => item?.id).map(item => [item.id, item]));
  if (Array.isArray(state.gifts)) state.gifts = __mergeLocalCatalog(state.gifts, giftCandidates);
  if (Array.isArray(state.cases)) state.cases = __mergeLocalCatalog(state.cases, caseCandidates);
  __saveLocalCatalog(__collectPreserved(state.gifts, __serverGiftsById, giftCandidates), __collectPreserved(state.cases, __serverCasesById, caseCandidates));
};
persist = function() {
  const saved = __loadLocalCatalog();
  __saveLocalCatalog(__collectPreserved(state.gifts, __serverGiftsById, saved.gifts), __collectPreserved(state.cases, __serverCasesById, saved.cases));
  return __origPersist();
};

const __origAdminPage = adminPage;
const ADMIN_GIFT_COLLECTIONS = [
  ['algorithmcup','Algorithm Cups'],['artisanbrick','Artisan Bricks'],['astralshard','Astral Shards'],['bdaycandle','B-Day Candles'],['berrybox','Berry Boxes'],['bigyear','Big Years'],['blingbinky','Bling Binkies'],['bondedring','Bonded Rings'],['bowtie','Bow Ties'],['bunnymuffin','Bunny Muffins'],
  ['candycane','Candy Canes'],['chillflame','Chill Flames'],['cloverpin','Clover Pins'],['cookieheart','Cookie Hearts'],['crystalball','Crystal Balls'],['cupidcharm','Cupid Charms'],['deskcalendar','Desk Calendars'],['diamondring','Diamond Rings'],['durovscap','Durov’s Caps'],['durovsglasses','Durov’s Glasses'],
  ['easteregg','Easter Eggs'],['electricskull','Electric Skulls'],['eternalcandle','Eternal Candles'],['eternalrose','Eternal Roses'],['evileye','Evil Eyes'],['faithamulet','Faith Amulets'],['finepen','Fine Pens'],['flyingbroom','Flying Brooms'],['freshsocks','Fresh Socks'],['gemsignet','Gem Signets'],
  ['genielamp','Genie Lamps'],['gingercookie','Ginger Cookies'],['hangingstar','Hanging Stars'],['happybrownie','Happy Brownies'],['heartlocket','Heart Lockets'],['heroichelmet','Heroic Helmets'],['hexpot','Hex Pots'],['hoarsehorse','Hoarse Horses'],['holidaydrink','Holiday Drinks'],['homemadecake','Homemade Cakes'],
  ['hypnolollipop','Hypno Lollipops'],['icecream','Ice Creams'],['inputkey','Input Keys'],['instantramen','Instant Ramens'],['intelligencecup','Intelligence Cups'],['iongem','Ion Gems'],['ionicdryer','Ionic Dryers'],['jackinthebox','Jacks-in-the-Box'],['jellybunny','Jelly Bunnies'],['jesterhat','Jester Hats'],
  ['jinglebells','Jingle Bells'],['jollychimp','Jolly Chimps'],['joyfulbundle','Joyful Bundles'],['khabibspapakha','Khabib’s Papakhas'],['kissedfrog','Kissed Frogs'],['libertyfigure','Liberty Figures'],['lightsword','Light Swords'],['lolpop','Lol Pops'],['lootbag','Loot Bags'],['lovecandle','Love Candles'],
  ['lovepotion','Love Potions'],['lowrider','Low Riders'],['luckylocket','Lucky Lockets'],['lunarsnake','Lunar Snakes'],['lushbouquet','Lush Bouquets'],['madpumpkin','Mad Pumpkins'],['magicpotion','Magic Potions'],['mightyarm','Mighty Arms'],['minioscar','Mini Oscars'],['miragelamp','Mirage Lamps'],
  ['moneypot','Money Pots'],['moodpack','Mood Packs'],['moonpendant','Moon Pendants'],['moussecake','Mousse Cakes'],['mythmask','Myth Masks'],['nailbracelet','Nail Bracelets'],['nekohelmet','Neko Helmets'],['partysparkler','Party Sparklers'],['perfumebottle','Perfume Bottles'],['petsnake','Pet Snakes'],
  ['plushpepe','Plush Pepes'],['poolfloat','Pool Floats'],['preciouspeach','Precious Peaches'],['prettyposy','Pretty Posies'],['rarebird','Rare Birds'],['recordplayer','Record Players'],['resistancedog','Resistance Dogs'],['restlessjar','Restless Jars'],['sakuraflower','Sakura Flowers'],['santahat','Santa Hats'],
  ['scaredcat','Scared Cats'],['sharptongue','Sharp Tongues'],['signetring','Signet Rings'],['skullflower','Skull Flowers'],['skystilettos','Sky Stilettos'],['sleighbell','Sleigh Bells'],['snakebox','Snake Boxes'],['snoopcigar','Snoop Cigars'],['snoopdogg','Snoop Doggs'],['snowglobe','Snow Globes'],
  ['snowmittens','Snow Mittens'],['spicedwine','Spiced Wines'],['springbasket','Spring Baskets'],['spyagaric','Spy Agarics'],['starnotepad','Star Notepads'],['stellarrocket','Stellar Rockets'],['surgeboard','Surge Boards'],['swagbag','Swag Bags'],['swisswatch','Swiss Watches'],['tamagadget','Tama Gadgets'],
  ['timelessbook','Timeless Books'],['tophat','Top Hats'],['toybear','Toy Bears'],['trappedheart','Trapped Hearts'],['ufcstrike','UFC Strikes'],['valentinebox','Valentine Boxes'],['vicecream','Vice Creams'],['victorymedal','Victory Medals'],['vintagecigar','Vintage Cigars'],['voodoodoll','Voodoo Dolls'],
  ['westsidesign','Westside Signs'],['whipcupcake','Whip Cupcakes'],['winterwreath','Winter Wreaths'],['witchhat','Witch Hats'],['xmasstocking','Xmas Stockings']
];
const ADMIN_SNOOP_MODELS = ['Iconic Dude','Black Diamond','Emerald','King Ruby','Club Dawg','Cold Topaz','Silver','Chrome','Groove Pup','Super Bowl','Beanie','Green Light','Huggy Bear','Fish Hat','Chill Homie','Peach Mode','Olympics','Black Gold','Double G','Barks Lightyear','Team USA','Sapphire','Purple Hoodie','Funky Homie','Long Beach','Shower Cap','Woofee','Barks A Locks','Bollywood','Label Lord','Old School','Streetwise','Bow Wizzle','Blonde','AI Dogg','Yap Yap','Chow Wow','Y2K Skin','Captain Mack','Afro Disco','Retro Vibe','Dapper Doggo','Backspin','Doberman','Red Fur Coat','Goldizzle','Horseman','Plastic Beach','Doggfather','King Snoop'];
const ADMIN_PEPE_MODELS = ['Spectrum','Eggplant','Hue Jester','Polka Dots','Cold Heart','Aqua Plush','Gummy Frog','Poison Dart','Yellow Hug','Pumpkin','Tropical','Pepemint','Red Menace','Pink Galaxy','Amalgam','Birmingham','Red Pepple','Sunset','Stripes','Yellow Purp','Barcelona','Princess','Two Face','Pepe La Rana','Emo Boi','Hothead','Christmas','Milano','Pink Latex','Toading...','X-Ray','Kung Fu Pepe','Marble','Frozen','Santa Pepe','Bavaria','Sketchy','Midas Pepe','Donatello','Ninja Mike','Puppy Pug','Raphael','Steel Frog','Gucci Leap','Magnate','Emerald Plush','Fifty Shades','Leonardo','Louis Vuittoad','Cozy Galaxy'];

function adminGiftCatalogHtml() {
  const gifts = Array.isArray(state.gifts) ? state.gifts : [];
  const custom = gifts.filter(gift => gift && (gift.custom || gift.isCustom || gift.model || gift.pattern || gift.backdrop || gift.animation || gift.tgs || gift.documentId || gift.type === 'custom' || gift.kind === 'custom'));
  const customSource = custom.length ? custom : gifts;
  const customCards = customSource.map(gift => {
    const search = [gift.id, gift.name, gift.model, gift.pattern, gift.backdrop, gift.rarity].filter(Boolean).join(' ').toLowerCase();
    const attrs = [gift.model ? `Модель: ${gift.model}` : '', gift.pattern ? `Узор: ${gift.pattern}` : '', gift.backdrop ? `Фон: ${gift.backdrop}` : ''].filter(Boolean).join(' · ');
    return `<article class="admin-gift-card" data-search="${escapeHtml(search)}"><div class="admin-gift-visual">${giftVisual(gift, 64)}</div><div class="admin-gift-meta"><b>${escapeHtml(gift.name || gift.id)}</b>${attrs ? `<small>${escapeHtml(attrs)}</small>` : ''}<small>${escapeHtml(gift.id)} · ${formatPrice(gift.value || 0)}${gift.rarity ? ` · ${escapeHtml(gift.rarity)}` : ''}</small></div></article>`;
  }).join('');
  const customTitle = custom.length ? 'Кастомные подарки в приложении' : 'Подарки в приложении';
  const collectionCards = ADMIN_GIFT_COLLECTIONS.map(([slug, name]) => {
    const alias = slug === 'snoopdogg' ? ' snoop dogg' : slug === 'plushpepe' ? ' plush pepe pepe frog' : '';
    return `<article class="admin-collection-card" data-search="${slug} ${name.toLowerCase()}${alias}" onclick="openAdminCollection('${slug}','${escapeHtml(name).replace(/'/g, "\\'")}')"><img loading="lazy" src="https://fragment.com/file/gifts/${slug}/thumb.webp" alt="${escapeHtml(name)}"><span>${escapeHtml(name)}</span><small>${slug}</small><a href="https://fragment.com/gifts/${slug}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">Fragment ↗</a></article>`;
  }).join('');
  return `<section class="admin-gift-catalog">
    <div class="admin-gift-catalog-head"><h2>Каталог кастомных подарков</h2><p>Нажмите на коллекцию — откроются её модели, затем узоры каждой модели: цена, анимация и кнопка «Добавить в кейс».</p></div>
    <input class="admin-gift-search" type="search" placeholder="Поиск: snoop, pepe, iconic dude, spectrum…" oninput="filterAdminGiftCatalog(this.value)">
    <div class="admin-gift-count" id="adminGiftCount"></div>
    <h3>${customTitle} (${customSource.length})</h3>
    <div class="admin-gift-grid">${customCards || '<p class="admin-gift-empty">Подарки не найдены</p>'}</div>
    <h3>Все коллекции Fragment (125)</h3>
    <div class="admin-collection-grid">${collectionCards}</div>
    <div id="adminCollectionViewer"></div>
  </section>`;
}

function filterAdminGiftCatalog(value) {
  const query = String(value || '').trim().toLowerCase();
  let visible = 0;
  document.querySelectorAll('.admin-gift-catalog [data-search]').forEach(element => {
    const show = !query || element.dataset.search.includes(query);
    element.style.display = show ? '' : 'none';
    if (show) visible += 1;
  });
  const counter = $('#adminGiftCount');
  if (counter) counter.textContent = query ? `Найдено: ${visible}` : '';
}

adminPage = function() {
  const html = __origAdminPage();
  if (typeof html !== 'string') {
    setTimeout(() => {
      const main = document.querySelector('main.main') || document.querySelector('main');
      if (main && !main.querySelector('.admin-gift-catalog')) main.insertAdjacentHTML('beforeend', adminGiftCatalogHtml());
    }, 0);
    return html;
  }
  const section = adminGiftCatalogHtml();
  return html.includes('</main>') ? html.replace(/<\/main>\s*$/, `${section}</main>`) : html + section;
};

function __adminJsString(value) {
  return `'${String(value ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

function __parseFragmentAttrs(html, kind) {
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const found = new Map();
    doc.querySelectorAll(`img[src*="/${kind}."]`).forEach(img => {
      const box = img.closest('a') || img.parentElement;
      const lines = (box?.textContent || '').split('\n').map(text => text.trim()).filter(Boolean);
      const name = lines.find(text => text && text !== 'Select All' && !/^\d{1,3}(,\d{3})*$/.test(text));
      const rawSrc = img.getAttribute('src') || '';
      const absoluteSrc = rawSrc.startsWith('http') ? rawSrc : `https://fragment.com${rawSrc.startsWith('/') ? '' : '/'}${rawSrc}`;
      if (name && !found.has(name)) found.set(name, absoluteSrc);
    });
    return [...found.entries()].map(([name, src]) => ({name, src}));
  } catch { return []; }
}

async function openAdminCollection(slug, name) {
  const viewer = $('#adminCollectionViewer');
  if (!viewer) return;
  window.__adminViewerState = {slug, name, model: null, modelSrc: ''};
  viewer.innerHTML = `<div class="admin-viewer-panel"><h3>${escapeHtml(name)}</h3><p class="admin-viewer-hint">Загружаю модели с Fragment…</p></div>`;
  viewer.scrollIntoView({behavior: 'smooth', block: 'start'});
  let models = [];
  let patterns = [];
  let backdrops = [];
  const cache = window.__adminCollectionCache;
  if (cache && cache.slug === slug) {
    models = cache.models;
    patterns = cache.patterns;
    backdrops = cache.backdrops;
  } else {
    try {
      const response = await fetch(`https://fragment.com/gifts/${slug}`);
      if (!response.ok) throw new Error('bad response');
      const html = await response.text();
      models = __parseFragmentAttrs(html, 'model');
      patterns = __parseFragmentAttrs(html, 'pattern');
      backdrops = __parseFragmentAttrs(html, 'backdrop');
    } catch {}
    if (!models.length && slug === 'snoopdogg') models = ADMIN_SNOOP_MODELS.map(modelName => ({name: modelName, src: ''}));
    if (!models.length && slug === 'plushpepe') models = ADMIN_PEPE_MODELS.map(modelName => ({name: modelName, src: ''}));
    window.__adminCollectionCache = {slug, models, patterns, backdrops};
  }
  if (!models.length) {
    viewer.innerHTML = `<div class="admin-viewer-panel"><h3>${escapeHtml(name)}</h3><p class="admin-viewer-hint">Не удалось загрузить модели с Fragment (сеть/CORS). Откройте коллекцию напрямую: <a href="https://fragment.com/gifts/${slug}" target="_blank" rel="noopener noreferrer">Fragment ↗</a></p></div>`;
    return;
  }
  viewer.innerHTML = `<div class="admin-viewer-panel"><h3>${escapeHtml(name)} — модели (${models.length})</h3><p class="admin-viewer-hint">Нажмите на модель, чтобы увидеть её узоры.</p><div class="admin-model-grid">${models.map(model => `<button type="button" class="admin-model-card" onclick="openAdminModel('${slug}',${__adminJsString(model.name)},${__adminJsString(model.src || '')})">${model.src ? `<img loading="lazy" src="${escapeHtml(model.src)}" alt="${escapeHtml(model.name)}">` : '<span class="admin-model-fallback">🎁</span>'}<span>${escapeHtml(model.name)}</span></button>`).join('')}</div><div id="adminModelViewer"></div></div>`;
}

function openAdminModel(slug, model, modelSrc) {
  const box = $('#adminModelViewer');
  if (!box) return;
  const cache = window.__adminCollectionCache && window.__adminCollectionCache.slug === slug ? window.__adminCollectionCache : {patterns: [], backdrops: []};
  const usePatterns = Array.isArray(cache.patterns) && cache.patterns.length;
  const patterns = usePatterns ? cache.patterns : (cache.backdrops || []);
  window.__adminViewerState = {...(window.__adminViewerState || {}), slug, model, modelSrc: modelSrc || ''};
  if (!patterns.length) {
    box.innerHTML = `<div class="admin-viewer-panel"><h3>${escapeHtml(model)}</h3><p class="admin-viewer-hint">Узоры этой коллекции не загрузились автоматически. Откройте её на Fragment: <a href="https://fragment.com/gifts/${slug}" target="_blank" rel="noopener noreferrer">Fragment ↗</a></p></div>`;
    box.scrollIntoView({behavior: 'smooth', block: 'start'});
    return;
  }
  box.innerHTML = `<div class="admin-viewer-panel admin-patterns-panel"><h3>${escapeHtml(model)} — ${usePatterns ? 'узоры' : 'фоны'} (${patterns.length})</h3><div class="admin-pattern-grid">${patterns.map((pattern, index) => {
    const priceId = `adminPatternPrice-${index}`;
    const preview = pattern.src ? `<img loading="lazy" src="${escapeHtml(pattern.src)}" alt="${escapeHtml(pattern.name)}">` : (modelSrc ? `<img loading="lazy" src="${escapeHtml(modelSrc)}" alt="${escapeHtml(model)}">` : '<span class="admin-model-fallback">🎁</span>');
    return `<article class="admin-pattern-card"><div class="admin-pattern-visual">${preview}</div><b>${escapeHtml(pattern.name)}</b><small>Модель: ${escapeHtml(model)}</small><label class="admin-pattern-price">Самая низкая цена на рынке<input id="${priceId}" type="number" min="0" step="0.01" placeholder="$0.00"></label><button type="button" class="admin-add-to-case-btn" onclick="selectAdminPattern('${slug}',${__adminJsString(model)},${__adminJsString(modelSrc || '')},${__adminJsString(pattern.name)},'${priceId}')">Добавить в кейс</button></article>`;
  }).join('')}</div><div id="adminCasePicker"></div></div>`;
  box.scrollIntoView({behavior: 'smooth', block: 'start'});
}

function __adminPriceToStars(price) {
  return state.currency === 'usd' ? Math.round(Number(price || 0) * 100) : Math.round(Number(price || 0));
}

function selectAdminPattern(slug, model, modelSrc, pattern, priceId) {
  const price = Number(document.getElementById(priceId)?.value || 0);
  window.__adminSelectedPattern = {slug, model, modelSrc, pattern, price};
  const picker = $('#adminCasePicker');
  if (!picker) return;
  const cases = Array.isArray(state.cases) ? state.cases : [];
  const caseButtons = cases.map(box => `<button type="button" class="admin-case-choice" onclick="addAdminSelectedToCase(${__adminJsString(box.id)})">${typeof caseArtwork === 'function' ? caseArtwork(box, 44) : '🎁'}<span><b>${escapeHtml(box.name || box.id)}</b><small>${formatPrice(box.price ?? box.value ?? 0)}</small></span></button>`).join('');
  picker.innerHTML = `<div class="admin-viewer-panel admin-case-picker"><h3>Выберите кейс</h3><p class="admin-viewer-hint">${escapeHtml(model)} · ${escapeHtml(pattern)}${price ? ` · цена: ${formatPrice(__adminPriceToStars(price))}` : ''}</p><div class="admin-case-choices">${caseButtons || '<p class="admin-viewer-hint">Кейсов пока нет — создайте новый ниже.</p>'}</div><div class="admin-new-case-form"><h4>Новый кейс</h4><input id="adminNewCaseName" type="text" placeholder="Название кейса"><input id="adminNewCaseAvatar" type="text" maxlength="8" placeholder="Ава (эмодзи)"><input id="adminNewCasePrice" type="number" min="0" step="1" placeholder="Цена кейса (звёзды)"><button type="button" class="admin-add-to-case-btn" onclick="createAdminCaseAndAdd()">Создать и добавить</button></div></div>`;
  picker.scrollIntoView({behavior: 'smooth', block: 'start'});
}

function addAdminSelectedToCase(caseId) {
  const selected = window.__adminSelectedPattern;
  const box = (Array.isArray(state.cases) ? state.cases : []).find(item => item.id === caseId);
  if (!selected || !box) { toast('Сначала выберите узор и кейс'); return; }
  const slugify = text => String(text || '').toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '-').replace(/^-+|-+$/g, '');
  const giftId = `${selected.slug}-${slugify(selected.model)}-${slugify(selected.pattern)}`;
  const stars = __adminPriceToStars(selected.price);
  const gift = {id: giftId, name: selected.model, model: selected.model, pattern: selected.pattern, collection: selected.slug, value: stars, price: stars, custom: true, rarity: 'Обычный'};
  if (Array.isArray(state.gifts) && !state.gifts.some(item => item.id === giftId)) state.gifts.push(gift);
  const field = ['gifts', 'items', 'giftIds', 'pool', 'contents'].find(name => Array.isArray(box[name]));
  if (field) { if (!box[field].includes(giftId)) box[field].push(giftId); }
  else box.gifts = [giftId];
  persist();
  toast(`«${selected.model} · ${selected.pattern}» добавлен в кейс «${box.name || box.id}»`);
  const viewerState = window.__adminViewerState;
  render();
  if (viewerState?.slug) {
    openAdminCollection(viewerState.slug, viewerState.name || viewerState.slug).then(() => {
      if (viewerState.model) openAdminModel(viewerState.slug, viewerState.model, viewerState.modelSrc || '');
    });
  }
}

function createAdminCaseAndAdd() {
  const name = $('#adminNewCaseName')?.value.trim();
  if (!name) { toast('Введите название кейса'); return; }
  const avatar = ($('#adminNewCaseAvatar')?.value || '').trim() || '🎁';
  const price = Math.round(Number($('#adminNewCasePrice')?.value || 0));
  const box = {id: `case-${Date.now()}`, name, price, value: price, em: avatar, emoji: avatar, gifts: []};
  if (!Array.isArray(state.cases)) state.cases = [];
  state.cases.push(box);
  addAdminSelectedToCase(box.id);
}

function openSelector(kind) {
  const isSource = kind === 'source';
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `<div class="modal">
    <div class="modal-head"><h2>${isSource?'Выберите исходный предмет':'Выберите целевой предмет'}</h2><button class="modal-close" onclick="closeModal()">×</button></div>
    <div class="modal-tools">
      <input class="search" id="modalSearch" placeholder="Поиск предмета" oninput="filterModal('${kind}')">
      <select class="filter" id="modalRarity" onchange="filterModal('${kind}')"><option value="">Редкость</option>${Object.keys(RARITY_COLORS).map(rarity=>`<option>${rarity}</option>`).join('')}</select>
      <select class="filter" id="modalSort" onchange="filterModal('${kind}')"><option value="default">Сортировка по стоимости</option><option value="asc">По возрастанию</option><option value="desc">По убыванию</option></select>
    </div>
    <div class="modal-grid" id="modalGrid">${isSource
      ? state.sourceInventory.map((id,index)=>({item:itemById(id),index})).filter(entry=>entry.item).map(({item,index})=>inventoryInstanceCard(item,index,{selected:state.sourceIndexes.includes(index)})).join('')
      : allItems().filter(item=>targetIsEnabled(item)&&item.category===state.category&&item.value > upgradeStake()).map(item => itemCard(item,{selected:item.id===state.targetId,click:`selectFromModal('${kind}','${item.id}')`})).join('')}</div>
  </div>`;
  document.body.appendChild(backdrop);
  backdrop.onclick = event => { if(event.target === backdrop) closeModal(); };
  setTimeout(()=>$('#modalSearch')?.focus(),50);
}

function filterModal(kind) {
  const isSource = kind === 'source';
  const query = ($('#modalSearch')?.value || '').toLowerCase();
  const rarity = $('#modalRarity')?.value || '';
  const sort = $('#modalSort')?.value;
  const minimumValue = upgradeStake();
  if (isSource) {
    let entries = state.sourceInventory.map((id,index)=>({item:itemById(id),index})).filter(entry=>entry.item?.name.toLowerCase().includes(query) && (!rarity || entry.item.rarity===rarity));
    if(sort==='asc') entries.sort((a,b)=>a.item.value-b.item.value);
    if(sort==='desc') entries.sort((a,b)=>b.item.value-a.item.value);
    $('#modalGrid').innerHTML = entries.length ? entries.map(({item,index})=>inventoryInstanceCard(item,index,{selected:state.sourceIndexes.includes(index)})).join('') : `<div class="empty-state">Ничего не найдено</div>`;
    return;
  }
  let items = allItems().filter(item=>targetIsEnabled(item)&&item.category===state.category&&item.value > minimumValue&&item.name.toLowerCase().includes(query) && (!rarity || item.rarity===rarity));
  if(sort==='asc') items.sort((a,b)=>a.value-b.value);
  if(sort==='desc') items.sort((a,b)=>b.value-a.value);
  $('#modalGrid').innerHTML = items.length ? items.map(item=>itemCard(item,{selected:item.id===state.targetId,click:`selectFromModal('${kind}','${item.id}')`})).join('') : `<div class="empty-state">Ничего не найдено</div>`;
}

function selectFromModal(kind,id) {
  if (kind === 'source') return;
  const target = itemById(id);
  if (!targetIsEnabled(target)) { toast('Этот подарок сейчас выключен в апгрейдере'); return; }
  if (upgradeStake() && target?.value <= upgradeStake()) {
    toast('Цель должна быть дороже общей ставки');
    return;
  }
  clearUpgradeOutcome();
  state.targetId=id;
  persist();
  closeModal();
  render();
  toast(`${itemById(id).name} выбран`);
}

function closeModal() {
  $$('.modal-backdrop').forEach(modal => modal.remove());
}

function inventoryPage() {
  const items = state.sourceInventory.map((id,index)=>({item:itemById(id),index})).filter(entry=>entry.item);
  return `<main class="main page-enter">
    <div class="page-title"><div><h1>Инвентарь</h1><p>Ваши предметы</p></div><div class="balance-chip"><b>${items.length} предметов</b></div></div>
    <section class="inventory-panel"><div class="inventory-head"><h2>Мои предметы</h2><span>Коллекция ZovUp</span></div>
      <div class="tools"><input class="search" id="fullInvSearch" placeholder="Поиск предмета" oninput="filterFullInventory()"><select class="filter" id="fullInvSort" onchange="filterFullInventory()"><option value="default">Сортировка</option><option value="asc">По возрастанию цены</option><option value="desc">По убыванию цены</option></select></div>
      <div class="inventory-grid" id="fullInventoryGrid">${items.length ? items.map(({item,index})=>inventoryInstanceCard(item,index,{actions:true})).join('') : `<div class="empty-state">Инвентарь пока пуст</div>`}</div>
    </section>
  </main>`;
}

function filterFullInventory() {
  const query = ($('#fullInvSearch')?.value || '').toLowerCase();
  const sort = $('#fullInvSort')?.value;
  let items = state.sourceInventory.map((id,index)=>({item:itemById(id),index})).filter(entry=>entry.item?.name.toLowerCase().includes(query));
  if(sort==='asc') items.sort((a,b)=>a.item.value-b.item.value);
  if(sort==='desc') items.sort((a,b)=>b.item.value-a.item.value);
  $('#fullInventoryGrid').innerHTML = items.length ? items.map(({item,index})=>inventoryInstanceCard(item,index,{actions:true})).join('') : `<div class="empty-state">Предметов нет</div>`;
}

function openInventoryPreview(index) {
  const item = itemById(state.sourceInventory[index]);
  if (!item) { toast('Предмет уже отсутствует в инвентаре'); return; }
  const gift = state.gifts.find(candidate=>candidate.id===item.id);
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop inventory-preview-backdrop';
  backdrop.innerHTML = `<div class="modal inventory-preview-modal">
    <div class="modal-head"><h2>Предмет в инвентаре</h2><button class="modal-close" onclick="closeModal()">×</button></div>
    <div class="inventory-preview-content">
      <div class="inventory-preview-visual">${giftVisual(gift || item,240)}</div>
      <b class="item-name">${escapeHtml(item.name)}</b>
      <div class="item-meta">${rarityChip(item)}</div>
      <div class="inventory-item-actions has-item-actions">
        <button onclick="closeModal();upgradeInventoryItem(${index})">Улучшить</button>
        <button class="sell-action" title="Продать за ${formatPrice(item.value)}" onclick="sellInventoryItem(${index})" ${state.sellingIndex===index?'disabled':''}>Продать за ${formatPrice(item.value)}</button>
        <button type="button" class="withdraw-action" title="Вывод" onclick="event.stopPropagation()">Вывод</button>
      </div>
    </div>
  </div>`;
  document.body.appendChild(backdrop);
  backdrop.onclick = event => { if(event.target === backdrop) closeModal(); };
  initCustomGifts(backdrop);
}

function upgradeInventoryItem(index) {
  if (!state.sourceInventory[index]) { toast('Предмет уже отсутствует в инвентаре'); return; }
  state.sourceIndexes = [index];
  state.targetId = null;
  state.upgradeBalance = 0;
  state.view = 'upgrader';
  render();
  window.scrollTo({top:0,behavior:'smooth'});
}

async function sellInventoryItem(index) {
  const item = itemById(state.sourceInventory[index]);
  if (!item || state.sellingIndex !== null) { toast('Предмет уже отсутствует в инвентаре'); return; }
  state.sellingIndex = index;
  render();
  try {
    applyServerState(await api('/api/items/sell',{index}));
    state.sourceIndexes = [];
    state.sellingIndex = null;
    render();
    toast(`Продано за ${formatPrice(item.value)}`);
  } catch (error) {
    state.sellingIndex = null;
    render();
    toast(error.message);
  }
}

function profilePage() {
  const wins = state.account?.uw || 0;
  const telegramUser = window.Telegram?.WebApp?.initDataUnsafe?.user;
  const avatar = telegramUser?.photo_url
    ? `<img src="${escapeHtml(telegramUser.photo_url)}" alt="" style="width:82px;height:82px;border-radius:24px;object-fit:cover;border:1px solid rgba(255,255,255,.10)">`
    : `<div class="profile-avatar">🦊</div>`;
  const name = state.account?.name || (telegramUser?.first_name ? `${telegramUser.first_name}${telegramUser.last_name ? ' '+telegramUser.last_name : ''}` : state.account?.username || 'Игрок');
  const operations = state.operations.filter(operation => operation.username === state.account?.username).slice(0,8);
  return `<main class="main page-enter">
    <div class="page-title"><div><h1>Профиль</h1><p>Личный кабинет игрока</p></div></div>
    <section class="profile-grid">
      <article class="profile-card"><div class="profile-main">${avatar}<div><div class="profile-name">${escapeHtml(name)}</div><div class="profile-id">ID ${telegramUser?.id || state.account?.telegramId || '—'} · Игрок ZovUp</div></div></div>
        <div class="stats-grid"><div class="stat"><span>Баланс</span><strong>${formatBalance(state.balance)}</strong></div><div class="stat"><span>Предметов</span><strong>${state.sourceInventory.length}</strong></div><div class="stat"><span>Побед</span><strong>${wins}</strong></div></div>
        <button class="primary" style="width:100%;margin-top:16px" onclick="navigate('settings')">Настройки</button>
      </article>
      <article class="history-card"><div class="inventory-head"><h2>История операций</h2><span>${operations.length}</span></div>${operations.map(operation=>`<div class="history-row"><div class="history-icon">${operation.won?'✦':'◈'}</div><div><b>${escapeHtml(operation.gift_name)}</b><br><small>${escapeHtml(operation.display_name || 'Игрок')}</small></div><b class="${operation.won?'win':'lose'}">${operation.type==='case'?'Кейс':operation.won?'Успех':'Неудача'} · ${formatPrice(operation.value)}</b></div>`).join('')}
        ${operations.length ? '' : '<div class="empty-state">История операций пока пуста</div>'}
      </article>
    </section>
  </main>`;
}

function casesPage() {
  const cases = state.realCases;
  return `<main class="main page-enter"><div class="page-title"><div><h1>Кейсы</h1><p>Выбирайте кейс и получайте виртуальный предмет</p></div></div>
  ${cases.length ? `<section class="popular-grid">${cases.map(box => `<article class="item-card" style="--rarity:#7652FF;cursor:pointer" onclick="openCaseDetail('${box.id}')"><div class="item-visual">${box.hasPreview ? `<img src="/api/cases/${encodeURIComponent(box.id)}/preview" alt="" style="width:100px;height:100px;object-fit:contain">` : '🎁'}</div><b class="item-name">${escapeHtml(box.name)}</b><div class="item-meta"><span>Кейс</span><span class="item-price">${formatPrice(box.price)}</span></div></article>`).join('')}</section>` : `<section class="empty-state" style="height:260px">Кейсов пока нет. Администратор может создать кейс в админ-панели.</section>`}</main>`;
}

function openCaseDetail(id) {
  state.selectedCaseId = id;
  state.view = 'case-detail';
  render();
  window.scrollTo({top:0,behavior:'smooth'});
}

function caseDetailPage() {
  const box = state.realCases.find(item => item.id === state.selectedCaseId);
  if (!box) return `<main class="main page-enter"><button class="select-btn" onclick="navigate('cases')">← К кейсам</button><div class="empty-state">Кейс не найден</div></main>`;
  const totalWeight = box.items.reduce((sum, [,weight]) => sum + Number(weight), 0);
  const drops = box.items.map(([id,weight]) => ({
    gift:state.gifts.find(item => item.id === id),
    item:itemById(id),
    chance:totalWeight ? Number(weight) / totalWeight * 100 : 0,
  })).filter(drop => drop.gift && drop.item);
  const lastPrizes = state.lastCasePrizes || [];
  const affordable = state.balance >= box.price * state.caseQuantity;
  return `<main class="main page-enter">
    <button class="case-back" onclick="navigate('cases')">← Все кейсы</button>
    <section class="case-detail">
      <div class="case-detail-cover">${box.hasPreview ? `<img src="/api/cases/${encodeURIComponent(box.id)}/preview" alt="${escapeHtml(box.name)}">` : '<span>🎁</span>'}</div>
      <div class="case-detail-info">
        <div class="eyebrow">Содержимое кейса</div><h1>${escapeHtml(box.name)}</h1>
        <p>Шанс каждого предмета показан отдельно. Стоимость открытия списывается с баланса.</p>
        <div class="case-price">${formatPrice(box.price)} <small>за кейс</small></div>
        <div class="case-controls">
          <div class="case-quantity"><span>Количество</span><button onclick="setCaseQuantity(1)" class="${state.caseQuantity===1?'active':''}">1</button><button onclick="setCaseQuantity(2)" class="${state.caseQuantity===2?'active':''}">2</button></div>
          <button class="lightning-toggle ${state.quickSpin?'active':''}" aria-pressed="${state.quickSpin}" onclick="toggleQuickSpin()"><span>ϟ</span> Быстрая прокрутка</button>
        </div>
        <button class="primary case-open-button" onclick="openRealCase('${box.id}',${state.caseQuantity})" ${state.opening||!affordable?'disabled':''}>${state.opening?'Открываем…':`Открыть за ${formatPrice(box.price * state.caseQuantity)}`}</button>
        <div class="control-label">${affordable ? `Баланс: ${formatBalance(state.balance)}` : 'Недостаточно средств на балансе'}</div>
      </div>
    </section>
    <div class="section-head"><h2>Шансы выпадения</h2><span class="control-label">${drops.length} предметов</span></div>
    <section class="item-grid case-drops">${drops.map(({gift,item,chance})=>`<article class="item-card" style="--rarity:${RARITY_COLORS[item.rarity]}"><div class="item-visual">${giftVisual(gift || item,72)}</div><b class="item-name">${escapeHtml(item.name)}</b><div class="item-meta"><span>${item.rarity}</span><b class="item-price">${chance.toFixed(2)}%</b></div><div class="case-drop-value">${formatPrice(item.value)}</div></article>`).join('')}</section>
    ${lastPrizes.length ? `<div class="section-head"><h2>Последнее открытие</h2></div><section class="recent-case-prizes">${lastPrizes.map(gift=>`<article class="recent-case-prize">${giftVisual(gift,48)}<div><b>${escapeHtml(gift.n)}</b><small>${formatPrice(gift.v)}</small></div></article>`).join('')}</section>` : ''}
  </main>`;
}

function setCaseQuantity(count) {
  state.caseQuantity = count === 2 ? 2 : 1;
  render();
}

function toggleQuickSpin() {
  state.quickSpin = !state.quickSpin;
  render();
}

async function openRealCase(id, count = state.caseQuantity) {
  if (state.opening) return;
  const box = state.realCases.find(item => item.id === id);
  if (!box) { toast('Кейс не найден'); return; }
  if (!state.apiReady) { toast('Откройте приложение через Telegram'); return; }
  if (!Number.isInteger(count) || count < 1 || count > 2) { toast('Можно открыть не более двух кейсов'); return; }
  if (state.balance < box.price * count) { toast('Недостаточно средств на балансе'); return; }
  state.opening = true;
  render();
  try {
    const result = await api('/api/cases/open', { caseId:id, count });
    applyServerState(result);
    const prizeIds = result.prizeIds || [result.prizeId];
    const prizes = prizeIds.map(prizeId => state.gifts.find(item => item.id === prizeId)).filter(Boolean);
    state.lastCasePrizes = prizes;
    showCaseReel(prizes, box, state.quickSpin);
    await new Promise(resolve => setTimeout(resolve, state.quickSpin ? 1050 : 5000));
    state.opening = false;
    render();
    playSound('win');
    showCaseResultsModal(prizes);
  } catch (error) {
    state.opening = false;
    render();
    toast(error.message);
  }
}

function showCaseReel(prizes, box, quick = false) {
  let pool = (box.items || []).map(([id]) => state.gifts.find(item => item.id === id)).filter(Boolean);
  if (!pool.length) pool = prizes;
  const backdrop = document.createElement('div');
  backdrop.className = `modal-backdrop case-opening ${quick?'quick':''}`;
  backdrop.innerHTML = `<div class="modal case-reel-modal"><div class="modal-head"><h2>${escapeHtml(box.name)} · ${prizes.length} ${prizes.length===1?'открытие':'открытия'}</h2></div>${prizes.map((prize,index)=>{
    const landingIndex = 35;
    const reel = Array.from({length:72},(_,cardIndex)=>cardIndex===landingIndex ? prize : pool[(cardIndex*7+index*3)%pool.length]);
    return `<div class="case-reel-wrap"><div class="case-reel-marker"></div><div class="case-reel-track" data-result="${index}" data-landing="${landingIndex}">${reel.map(item=>`<div class="case-reel-item">${giftVisual(item,70)}<b>${escapeHtml(item.n)}</b><small>${formatPrice(item.v)}</small></div>`).join('')}</div></div>`;
  }).join('')}</div>`;
  document.body.appendChild(backdrop);
  initCustomGifts(backdrop);
  $$('.case-reel-track',backdrop).forEach(track => {
    const reelWrap = track.parentElement;
    const landing = track.children[Number(track.dataset.landing)];
    requestAnimationFrame(() => {
      const offset = landing.offsetLeft + landing.offsetWidth/2 - reelWrap.clientWidth/2;
      track.style.transform = `translateX(${-offset}px)`;
    });
  });
  window.setTimeout(() => backdrop.remove(), quick ? 1100 : 5100);
}

function showCaseResultsModal(prizes) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `<div class="modal"><div class="modal-head"><h2>${prizes.length===1?'Ваш подарок':'Результаты открытия'}</h2><button class="modal-close" onclick="closeModal()">×</button></div><div class="modal-grid">${prizes.map(gift=>`<article class="item-card" style="--rarity:#39C9FF"><div class="item-visual">${giftVisual(gift,72)}</div><b class="item-name">${escapeHtml(gift.n)}</b><div class="item-meta"><span>Получено</span><b class="item-price">${formatPrice(gift.v)}</b></div></article>`).join('')}</div><button class="primary" style="margin:16px" onclick="closeModal()">Продолжить</button></div>`;
  document.body.appendChild(backdrop);
  backdrop.onclick = event => { if(event.target === backdrop) closeModal(); };
  initCustomGifts(backdrop);
}

function settingsPage() {
  return `<main class="main page-enter"><div class="page-title"><div><h1>Настройки</h1><p>Звук, язык и отображение баланса</p></div></div><section class="profile-grid" style="grid-template-columns:1fr">
    <article class="profile-card"><button class="lightning-toggle sound-toggle ${state.soundEnabled?'active':''}" aria-pressed="${state.soundEnabled}" onclick="toggleSounds()"><span>${state.soundEnabled?'🔊':'🔇'}</span> Звуки ${state.soundEnabled?'включены':'выключены'}</button><div class="tools two" style="margin-top:14px"><div><label>Язык</label><select class="filter" id="languageSetting" disabled><option value="ru">Русский</option></select></div><div><label>Валюта баланса</label><select class="filter" id="currencySetting" onchange="saveSettings()"><option value="stars" ${state.currency==='stars'?'selected':''}>Telegram Stars</option><option value="usd" ${state.currency==='usd'?'selected':''}>Доллары США</option></select></div></div><p class="mu" style="margin-top:14px">Курс: 10 ★ = 0.13 $</p></article>
  </section></main>`;
}

function toggleSounds() {
  state.soundEnabled = !state.soundEnabled;
  persist();
  render();
  if (state.soundEnabled) playSound('nav');
}

function saveSettings() {
  state.language = $('#languageSetting')?.value || 'ru';
  state.currency = $('#currencySetting')?.value || 'stars';
  document.documentElement.lang = state.language;
  persist();
  render();
  toast('Настройки сохранены');
}

async function saveAdminSettings() {
  const online = Number($('#adminOnline')?.value);
  const dailyAmount = Number($('#adminDailyAmount')?.value);
  const dailyCooldownHours = Number($('#adminDailyHours')?.value);
  const activityAmount = Number($('#adminActivityAmount')?.value);
  const inviteAmount = Number($('#adminInviteAmount')?.value);
  if (![online,dailyAmount,dailyCooldownHours,activityAmount,inviteAmount].every(Number.isSafeInteger)
    || online < 0 || dailyAmount < 0 || dailyCooldownHours < 1 || activityAmount < 0 || inviteAmount < 0) {
    toast('Проверьте значения настроек');
    return;
  }
  try {
    applyServerState(await api('/api/admin/settings', {online,dailyAmount,dailyCooldownHours,activityAmount,inviteAmount}));
    render();
    toast('Настройки сохранены');
  } catch (error) { toast(error.message); }
}

async function toggleMaintenanceMode() {
  const enabled = !state.maintenanceMode;
  state.maintenanceSaving = true;
  render();
  try {
    applyServerState(await api('/api/admin/maintenance', {enabled}));
    toast(enabled ? 'Технический режим включён' : 'Технический режим выключен');
  } catch (error) {
    toast(error.message);
  } finally {
    state.maintenanceSaving = false;
    render();
  }
}

function adminPage () {
  return `<main class="main page-enter"><div class="page-title"><div><h1>Админ-панель</h1><p>Управление платформой, аккаунтами и кейсами</p></div></div>
  <section class="profile-card maintenance-admin-card"><div class="maintenance-admin-copy"><span class="maintenance-admin-eyebrow">ДОСТУПНО АДМИНИСТРАТОРАМ</span><h2>Технический режим</h2><p>Временно закройте платформу для пользователей. Администраторы смогут продолжить работу.</p><span class="maintenance-status ${state.maintenanceMode?'is-on':''}"><i></i>${state.maintenanceMode?'Техрежим включён':'Платформа работает'}</span></div><button type="button" class="maintenance-toggle ${state.maintenanceMode?'is-on':''}" role="switch" aria-checked="${state.maintenanceMode}" aria-label="${state.maintenanceMode?'Выключить':'Включить'} технический режим" ${state.maintenanceSaving?'disabled':''} onclick="toggleMaintenanceMode()"><span></span></button></section>
  <section class="profile-card"><h2 style="font-size:17px">Основные настройки</h2><div class="tools three"><div><label>Онлайн</label><input class="search" id="adminOnline" type="number" min="0" value="${state.online}"></div><div><label>Ежедневный бонус ★</label><input class="search" id="adminDailyAmount" type="number" min="0" value="${state.bonuses.dailyAmount}"></div><div><label>Таймер часов</label><input class="search" id="adminDailyHours" type="number" min="1" value="${state.bonuses.dailyCooldownHours}"></div></div><div class="tools" style="grid-template-columns:1fr 1fr;margin-top:10px"><div><label>Бонус активности ★</label><input class="search" id="adminActivityAmount" type="number" min="0" value="${state.bonuses.activityAmount}"></div><div><label>Бонус приглашения ★</label><input class="search" id="adminInviteAmount" type="number" min="0" value="${state.bonuses.inviteAmount}"></div></div><button class="primary" style="margin-top:14px" onclick="saveAdminSettings()">Сохранить настройки</button></section>
  <section class="profile-card" style="margin-top:14px"><h2 style="font-size:17px">Выдать пользователю</h2><input class="search" id="grantSearch" placeholder="Поиск аккаунта" oninput="filterAdminAccounts()"><div class="grant-account-list" id="grantAccounts">${adminAccountRows()}</div>
    ${state.grantAccount ? `<p class="control-label">Выбран аккаунт: <b>${escapeHtml(state.adminAccounts.find(account=>account.username===state.grantAccount)?.display_name || state.grantAccount)}</b></p>` : ''}
    <div class="tools three"><select class="filter" id="grantType" onchange="toggleGrantFields()"><option value="stars">Выдать звёзды</option><option value="gift">Выдать подарок</option></select><input class="search" id="grantAmount" type="number" min="1" step="1" placeholder="Количество звёзд"><select class="filter" id="grantGift" style="display:none">${state.gifts.map(gift=>`<option value="${escapeHtml(gift.id)}">${escapeHtml(gift.n)} · ${formatPrice(gift.v)}</option>`).join('')}</select><input class="search" id="grantCount" type="number" min="1" max="1000" value="1" style="display:none" placeholder="Количество подарков"></div>
    <button class="primary" style="margin-top:12px" onclick="issueToAccount()">Выдать</button>
  </section>
  <section class="profile-card" style="margin-top:14px"><h2 style="font-size:17px">Создать кейс</h2><div class="tools"><input class="search" id="adminCaseName" placeholder="Название кейса"><input class="search" id="adminCasePrice" type="number" min="${state.currency==='usd'?'0.01':'1'}" step="${state.currency==='usd'?'0.01':'1'}" placeholder="Цена (${state.currency==='usd'?'$':'★'})"></div><label for="adminCasePreview">Аватарка кейса (PNG, JPG или WebP)</label><input class="search" id="adminCasePreview" type="file" accept="image/png,image/jpeg,image/webp" onchange="previewAdminCase(this)" style="padding:8px"><div id="adminCasePreviewBox" style="margin:8px 0"></div><label>Подарки и вес шанса</label><div class="tools three" style="grid-template-columns:repeat(2,minmax(0,1fr));height:220px;overflow:auto">${state.gifts.map(gift=>`<label class="gr"><input type="checkbox" id="adminGift_${gift.id}"><span style="flex:1">${escapeHtml(gift.n)} · ${formatPrice(gift.v)}</span><input class="search" id="adminWeight_${gift.id}" type="number" min="0.00001" value="10" style="width:90px"></label>`).join('')}</div><button class="primary" style="margin-top:12px" onclick="createAdminCase()">Создать кейс</button></section>
  <section class="profile-card" style="margin-top:14px"><h2 style="font-size:17px">Добавить кастомный подарок</h2><div class="tools"><input class="search" id="adminCustomUrl" placeholder="t.me/nft/название"><input class="search" id="adminCustomValue" type="number" min="${state.currency==='usd'?'0.01':'1'}" step="${state.currency==='usd'?'0.01':'1'}" placeholder="Стоимость (${state.currency==='usd'?'$':'★'})"></div><button class="primary" style="margin-top:12px" onclick="addCustomGift()">Добавить подарок</button></section>
  ${state.realCases.length ? `<section class="profile-card" style="margin-top:14px"><h2 style="font-size:17px">Существующие кейсы</h2>${state.realCases.map(box=>`<div class="gr"><b style="flex:1">${escapeHtml(box.name)} · ${formatPrice(box.price)}</b><button class="dng" onclick="deleteAdminCase('${box.id}')">Удалить</button></div>`).join('')}</section>` : ''}
  </main>`;
}

function adminAccountRows(accounts = state.adminAccounts) {
  if (!accounts.length) return `<div class="empty-state">Аккаунты не найдены</div>`;
  return accounts.slice(0,12).map(account=>`<button class="grant-account" onclick="selectGrantAccount('${escapeHtml(account.username)}')"><b>${escapeHtml(account.display_name || account.username)}</b><small>@${escapeHtml(account.telegram_username || account.username)} · ${formatBalance(account.balance)}</small></button>`).join('');
}

function filterAdminAccounts() {
  const query = ($('#grantSearch')?.value || '').trim().toLowerCase();
  const accounts = state.adminAccounts.filter(account =>
    `${account.username} ${account.display_name} ${account.telegram_username || ''}`.toLowerCase().includes(query));
  $('#grantAccounts').innerHTML = adminAccountRows(accounts);
}

function selectGrantAccount(username) {
  state.grantAccount = username;
  render();
}

function toggleGrantFields() {
  const giftMode = $('#grantType')?.value === 'gift';
  $('#grantAmount').style.display = giftMode ? 'none' : '';
  $('#grantGift').style.display = giftMode ? '' : 'none';
  $('#grantCount').style.display = giftMode ? '' : 'none';
}

async function issueToAccount() {
  if (!state.grantAccount) { toast('Сначала выберите аккаунт'); return; }
  const type = $('#grantType')?.value;
  try {
    if (type === 'gift') {
      const count = Number($('#grantCount')?.value);
      if (!Number.isSafeInteger(count) || count < 1 || count > 1000) { toast('Количество подарков: от 1 до 1000'); return; }
      await api(`/api/admin/accounts/${encodeURIComponent(state.grantAccount)}/gift`, {giftId:$('#grantGift').value,count});
    } else {
      const amount = Number($('#grantAmount')?.value);
      if (!Number.isSafeInteger(amount) || amount < 1) { toast('Введите количество целых звёзд'); return; }
      await api(`/api/admin/accounts/${encodeURIComponent(state.grantAccount)}/stars`, {amount});
    }
    toast('Выдача выполнена');
    await loadAdminAccounts();
  } catch (error) { toast(error.message); }
}

function previewAdminCase(input) {
  const file = input.files?.[0];
  state.casePreviewData = null;
  const box = $('#adminCasePreviewBox');
  if (box) box.innerHTML = '';
  if (!file) return;
  if (!['image/png','image/jpeg','image/webp'].includes(file.type)) { toast('Выберите PNG, JPG или WebP'); input.value=''; return; }
  if (file.size > 2 * 1024 * 1024) { toast('Аватарка не больше 2 МБ'); input.value=''; return; }
  const reader = new FileReader();
  reader.onload = () => {
    state.casePreviewData = reader.result;
    if (box) box.innerHTML = `<img src="${reader.result}" alt="" style="width:110px;height:110px;object-fit:contain;border:1px solid var(--border);border-radius:16px;background:var(--card)">`;
  };
  reader.readAsDataURL(file);
}

async function createAdminCase() {
  const name = $('#adminCaseName')?.value.trim();
  const price = currencyInputToStars($('#adminCasePrice')?.value);
  const items = state.gifts.filter(gift => $(`#adminGift_${gift.id}`)?.checked)
    .map(gift => [gift.id, Number($(`#adminWeight_${gift.id}`)?.value)]);
  if (!name) { toast('Введите название кейса'); return; }
  if (!Number.isSafeInteger(price) || price < 1) { toast('Введите корректную цену'); return; }
  if (!items.length) { toast('Выберите хотя бы один подарок'); return; }
  try {
    applyServerState(await api('/api/admin/cases', {name,price,em:'35',items,preview:state.casePreviewData}));
    toast('Кейс создан'); render();
  } catch (error) { toast(error.message); }
}

async function addCustomGift() {
  const url = $('#adminCustomUrl')?.value.trim();
  const value = currencyInputToStars($('#adminCustomValue')?.value);
  if (!url) { toast('Введите ссылку t.me/nft'); return; }
  if (!Number.isSafeInteger(value) || value < 1) { toast('Введите корректную стоимость'); return; }
  try {
    const result = await api('/api/admin/gifts', {url,value});
    if (result.gift) state.gifts.push({...result.gift,n:withoutGiftSerial(result.gift.n)});
    persist(); toast('Кастомный подарок добавлен'); render();
  } catch (error) { toast(error.message); }
}

async function deleteAdminCase(id) {
  try {
    applyServerState(await api(`/api/admin/cases/${encodeURIComponent(id)}`, {}));
    toast('Кейс удалён'); render();
  } catch (error) { toast(error.message); }
}

function footer() {
  return `<footer class="footer"><span>ZovUp · Игровая платформа</span><span>Виртуальные предметы и операции</span></footer>`;
}

function maintenancePage() {
  return `<main class="maintenance-page"><section class="maintenance-card" role="status" aria-live="polite">
    <div class="maintenance-orbit" aria-hidden="true"><span class="maintenance-spark spark-one"></span><span class="maintenance-spark spark-two"></span><span class="maintenance-tool">🛠️</span></div>
    <span class="maintenance-eyebrow">ZOVUP · СКОРО ВЕРНЁМСЯ</span>
    <h1>Технические работы :(</h1>
    <p>Вернитесь чуть чуть позже</p>
    <div class="maintenance-divider"><span></span><i></i><span></span></div>
    <small>Мы наводим порядок и скоро снова будем онлайн</small>
  </section></main>`;
}

function render() {
  closeModal();
  if (state.maintenanceMode && !state.isAdmin) {
    $('#app').innerHTML = maintenancePage();
    return;
  }
  if (!state.apiReady) {
    const body = !state.authResolved
      ? `<main class="main auth-state"><div class="auth-spinner"></div><h1>Подключаем аккаунт</h1><p>Загружаем баланс, предметы и кейсы.</p></main>`
      : `<main class="main auth-state"><div class="auth-mark">ZV</div><h1>Откройте ZovUp в Telegram</h1><p>${escapeHtml(state.authError || 'Для доступа к балансу и предметам войдите через Telegram Mini App.')}</p></main>`;
    $('#app').innerHTML = `<div class="shell">${body}</div>`;
    return;
  }
  const page = state.view==='home'?homePage():
    state.view==='upgrader'?upgraderPage():
    state.view==='inventory'?inventoryPage():
    state.view==='profile'?profilePage():
    state.view==='cases'?casesPage():
    state.view==='case-detail'?caseDetailPage():
    state.view==='settings'?settingsPage():
    state.view==='admin'&&state.isAdmin?adminPage():homePage();
  $('#app').innerHTML = `<div class="shell">${header()}${page}${footer()}</div>`;
  if(window.lucide) window.lucide.createIcons();
  initCustomGifts($('#app'));
}

window.navigate = navigate;
window.toggleProfileMenu = toggleProfileMenu;
window.setChance = setChance;
window.setMultiplier = setMultiplier;
window.setUpgradeBalance = setUpgradeBalance;
window.addUpgradeBalance = addUpgradeBalance;
window.resetUpgrade = resetUpgrade;
window.resetBet = resetBet;
window.clearTarget = clearTarget;
window.previewUpgrade = previewUpgrade;
window.sellUpgradePrize = sellUpgradePrize;
window.toggleSourceIndex = toggleSourceIndex;
window.removeSourceIndex = removeSourceIndex;
window.selectTarget = selectTarget;
window.filterInventory = filterInventory;
window.filterTargets = filterTargets;
window.loadMoreTargets = loadMoreTargets;
window.openSelector = openSelector;
window.filterModal = filterModal;
window.selectFromModal = selectFromModal;
window.closeModal = closeModal;
window.filterFullInventory = filterFullInventory;
window.openInventoryPreview = openInventoryPreview;
window.upgradeInventoryItem = upgradeInventoryItem;
window.sellInventoryItem = sellInventoryItem;
window.openRealCase = openRealCase;
window.openCaseDetail = openCaseDetail;
window.setCaseQuantity = setCaseQuantity;
window.toggleQuickSpin = toggleQuickSpin;
window.previewAdminCase = previewAdminCase;
window.createAdminCase = createAdminCase;
window.addCustomGift = addCustomGift;
window.deleteAdminCase = deleteAdminCase;
window.saveSettings = saveSettings;
window.toggleSounds = toggleSounds;
window.saveAdminSettings = saveAdminSettings;
window.toggleMaintenanceMode = toggleMaintenanceMode;
window.filterAdminAccounts = filterAdminAccounts;
window.selectGrantAccount = selectGrantAccount;
window.toggleGrantFields = toggleGrantFields;
window.issueToAccount = issueToAccount;

document.addEventListener('click', event => {
  const clicked = event.target.closest('button, .item-card');
  if (clicked && !clicked.disabled && !clicked.classList.contains('sound-toggle') && !clicked.classList.contains('withdraw-action')) {
    const sound = clicked.matches('.nav button') ? 'nav'
      : clicked.matches('.inventory-item-actions .sell-action') ? 'sell'
      : clicked.matches('.inventory-item-actions button') ? 'select'
      : clicked.matches('.case-open-button') ? 'caseOpen'
      : clicked.matches('.preview-btn') ? 'upgrade'
      : clicked.matches('.item-card') ? 'select'
      : 'tap';
    playSound(sound);
  }
  if(state.profileMenu && !event.target.closest('.header-actions,.profile-menu')) {
    state.profileMenu=false;
    render();
  }
});

async function initApp() {
  const telegram = window.Telegram?.WebApp;
  try { await import('/app.js'); }
  catch (error) { console.error('ZovUp: gift illustrations unavailable', error); }
  try {
    const data = telegram?.initData
      ? await api('/api/telegram/auth', { initData:telegram.initData })
      : await api('/api/state');
    applyServerState(data);
    if (!state.upgraderConfig) throw new Error('Сервер не вернул конфигурацию апгрейдера');
    state.apiReady = true;
    if (state.isAdmin) {
      try { state.adminAccounts = (await api('/api/admin/accounts')).accounts || []; }
      catch (error) { console.error('ZovUp: admin accounts unavailable', error); }
    }
  } catch (error) {
    console.warn('ZovUp: данные сервера недоступны', error);
    state.authError = error.message;
  } finally {
    state.authResolved = true;
    render();
  }
}

async function refreshMaintenanceMode() {
  try {
    const {enabled} = await api('/api/maintenance');
    if (typeof enabled !== 'boolean') throw new Error('Некорректный ответ о техническом режиме');
    if (state.maintenanceMode !== enabled) {
      state.maintenanceMode = enabled;
      if (!state.isAdmin) {
        if (!enabled && !state.apiReady) void initApp();
        else render();
      }
    }
  } catch (error) {
    console.warn('ZovUp: не удалось проверить технический режим', error);
  }
}

async function refreshUpgraderFeed() {
  if (state.view!=='upgrader'||!state.apiReady||state.upgraderPolling) return;
  state.upgraderPolling=true;
  try {
    const previousInventory=JSON.stringify(state.sourceInventory);
    const previousBalance=state.balance;
    const previousIds=state.recentUpgrades.map(operation=>operation.id).join(',');
    applyServerState(await api('/api/state'));
    if (previousInventory!==JSON.stringify(state.sourceInventory)||previousBalance!==state.balance) {
      render();
      return;
    }
    if (previousIds!==state.recentUpgrades.map(operation=>operation.id).join(',')) {
      const feed=$('.recent-upgrades-list');
      if(feed)feed.innerHTML=recentUpgradeCards();
      initCustomGifts($('.recent-upgrades'));
    }
  } catch (error) {
    console.warn('ZovUp: не удалось обновить ленту апгрейдов', error);
  } finally {
    state.upgraderPolling=false;
  }
}

render();
initApp();
window.setInterval(refreshMaintenanceMode, 15000);
window.setInterval(refreshUpgraderFeed, 12000);
