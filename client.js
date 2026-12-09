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
function formatBalance(stars) {
  if (state.currency === 'usd') return '$' + (stars / 10 * 0.13).toFixed(2);
  return '★ ' + format(stars);
}
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39'}[char]));
const itemById = id => ITEMS.find(item => item.id === id);

const saved = (() => {
  try { return JSON.parse(localStorage.getItem('zovup-demo') || '{}'); }
  catch { return {}; }
})();

const state = {
  view:'home', balance: saved.balance ?? 12840,
  sourceId: saved.sourceId ?? 'diamond',
  targetId: saved.targetId ?? 'ring',
  sourceInventory: saved.sourceInventory ?? ['teddy','heart','rose','cake','diamond','rocket','trophy','ring','champ'],
  history: saved.history ?? [],
  operations: saved.operations ?? [],
  chance:52, category:'Предметы', profileMenu:false, previewing:false,
  online: saved.online ?? 1284,
  bonuses: saved.bonuses ?? { dailyAmount:10, dailyCooldownHours:24, activityAmount:25, inviteAmount:50 },
  bonusClaims: saved.bonusClaims ?? {},
  isAdmin: saved.isAdmin ?? true,
  language: saved.language ?? 'ru',
  currency: saved.currency ?? 'stars',
  realCases: [], gifts: [], operationsServer: [], apiReady:false, opening:false,
  casePreviewData:null
};

function persist() {
  localStorage.setItem('zovup-demo', JSON.stringify({
    balance:state.balance, sourceId:state.sourceId, targetId:state.targetId,
    sourceInventory:state.sourceInventory, history:state.history, operations:state.operations,
    online:state.online, bonuses:state.bonuses, bonusClaims:state.bonusClaims,
    isAdmin:state.isAdmin, language:state.language, currency:state.currency
  }));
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
  if (!response.ok) throw new Error(data.error || 'Не удалось выполнить запрос');
  return data;
}

function applyServerState(data) {
  if (data.user) {
    state.balance = data.user.b;
    state.isAdmin = Boolean(data.user.a);
  }
  if (Array.isArray(data.cases)) state.realCases = data.cases;
  if (Array.isArray(data.gifts)) state.gifts = data.gifts;
  if (Array.isArray(data.operations)) state.operations = data.operations.map(operation => ({
    type:operation.type, display_name:operation.display_name, gift_id:operation.gift_id, gift_name:operation.gift_name,
    value:operation.value, won:Boolean(operation.won),
  }));
  if (Number.isFinite(data.online)) state.online = data.online;
  if (data.bonuses) state.bonuses = data.bonuses;
  if (Array.isArray(data.bonusClaims)) state.bonusClaims = Object.fromEntries(data.bonusClaims.map(claim => [claim.type,claim.claimed_at]));
  persist();
}

const tgsCache = new Map();

function customGiftVisual(gift, size = 64) {
  if (!gift?.custom) return '';
  return `<span class="tgsticker" data-tgs="/api/gifts/${encodeURIComponent(gift.id)}/animation" aria-label="${escapeHtml(gift.n)}" style="width:${size}px;height:${size}px"></span>`;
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
  return `<article class="item-card${selected}" style="--rarity:${RARITY_COLORS[item.rarity]}" ${options.click ? `onclick="${options.click}"` : ''}>
    <div class="item-visual">${item.emoji}</div>
    <b class="item-name">${escapeHtml(item.name)}</b>
    <div class="item-meta">${rarityChip(item)}<span class="item-price">★ ${format(item.value)}</span></div>
    ${action}
  </article>`;
}

function header() {
  const tabs = [
    ['home','Главная'],['upgrader','Апгрейдер'],['inventory','Инвентарь'],['items','Предметы'],['cases','Кейсы'],['bonus','Бонусы'],['settings','Настройки'],
    ...(state.isAdmin ? [['admin','Админ']] : [])
  ];
  return `<header class="header">
    <div class="brand">
      <div class="brand-mark">ZV</div>
      <div><div class="brand-name">ZovUp</div><div class="online"><i></i><span>${format(state.online)} онлайн</span></div></div>
    </div>
    <nav class="nav">${tabs.map(([id,label]) => `<button class="${state.view === id ? 'active':''}" onclick="navigate('${id}')">${label}</button>`).join('')}</nav>
    <div class="header-actions">
      <div class="balance"><strong id="headerBalance">${formatBalance(state.balance)}</strong></div>
      <button class="avatar-btn" title="Профиль" onclick="toggleProfileMenu()">${window.Telegram?.WebApp?.initDataUnsafe?.user?.photo_url ? `<img src="${escapeHtml(window.Telegram.WebApp.initDataUnsafe.user.photo_url)}" alt="" style="width:44px;height:44px;border-radius:13px;object-fit:cover">` : '🦊'}</button>
    </div>
    ${state.profileMenu ? `<div class="profile-menu"><button onclick="navigate('profile')">Профиль</button><button onclick="topUp()">Пополнить баланс</button><button onclick="navigate('inventory')">Мои предметы</button></div>` : ''}
  </header>`;
}

function homePage() {
  const operations = state.operations.slice(0,4);
  return `<main class="main page-enter">
    <section class="hero">
      <div class="hero-copy">
        <div class="eyebrow">Demo Upgrader Platform</div>
        <h1>Улучши свою коллекцию</h1>
        <p>Выбирайте предметы, настраивайте шанс и создавайте цепочки новых улучшений в безопасном демо-режиме.</p>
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
        return gift?.custom
          ? `<div class="mini-avatar">${customGiftVisual(gift,38)}</div>`
          : `<div class="mini-avatar">${operation.won ? '✦' : '◈'}</div>`;
      })()}
      <div class="operation-main"><b>${escapeHtml(operation.gift_name)}</b><span>${escapeHtml(operation.display_name || operation.user)} · ${operation.type === 'case' ? 'выбил из кейса' : (operation.won ? 'улучшил предмет' : 'неудачный апгрейд')}</span></div>
      <div class="operation-price">★ ${format(operation.value)}</div>
    </article>`).join('') : `<div class="operation"><div class="mini-avatar">◈</div><div class="operation-main"><b>Операций пока нет</b><span>Результаты кейсов и апгрейдов появятся здесь</span></div></div>`}    </section>
    <div class="section-head"><h2>Разделы платформы</h2></div>
    <section class="home-games">
      <article class="home-game" onclick="navigate('cases')"><img src="/cases.png" alt="Кейсы"><div class="home-game-overlay"><span>Кейсы</span><b>Открывай предметы</b></div></article>
      <article class="home-game" onclick="navigate('upgrader')"><img src="/upgrader.png" alt="Апгрейдер"><div class="home-game-overlay"><span>Апгрейдер</span><b>Улучши предмет</b></div></article>
    </section>
  </main>`;
}

function navigate(view) {
  state.view = view;
  state.profileMenu = false;
  closeModal();
  render();
  window.scrollTo({ top:0, behavior:'smooth' });
}

function topUp() {
  state.balance += 2500;
  persist();
  state.profileMenu = false;
  render();
  toast('Демо-баланс пополнен на ★ 2 500');
}

function toggleProfileMenu() {
  state.profileMenu = !state.profileMenu;
  render();
}

function updateChance() {
  const source = itemById(state.sourceId);
  const target = itemById(state.targetId);
  if (!source || !target) { state.chance = 0; return; }
  state.chance = Math.max(8, Math.min(82, Math.round(72 * source.value / target.value)));
}

function chanceWheel() {
  updateChance();
  const radius = 135, circumference = 2 * Math.PI * radius;
  const progress = circumference * state.chance / 100;
  return `<div class="wheel-wrap">
    <div class="chance-wheel ${state.previewing?'spinning':''}">
      <svg viewBox="0 0 300 300" aria-label="Шанс улучшения ${state.chance}%">
        <defs><linearGradient id="wheelGradient" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#7652FF"/><stop offset=".55" stop-color="#347BFF"/><stop offset="1" stop-color="#39C9FF"/></linearGradient></defs>
        <circle class="wheel-track" cx="150" cy="150" r="${radius}" transform="rotate(-90 150 150)"/>
        <circle class="wheel-ticks" cx="150" cy="150" r="124" transform="rotate(-90 150 150)"/>
        <circle class="wheel-progress" cx="150" cy="150" r="${radius}" transform="rotate(-90 150 150)" stroke-dasharray="${progress} ${circumference-progress}" pathLength="${circumference}"/>
      </svg>
      <div class="wheel-core">
        <div><strong>${state.chance}%</strong><span>ШАНС</span><div class="wheel-gem">✦</div></div>
      </div>
      <div class="wheel-needle"></div>
    </div>
  </div>`;
}

function panelItem(kind) {
  const isSource = kind === 'source';
  const item = itemById(isSource ? state.sourceId : state.targetId);
  const title = isSource ? 'Исходный предмет' : 'Целевой предмет';
  if (!item) {
    return `<section class="upgrade-panel ${isSource?'':'target'}">
      <div class="panel-head"><h3>${isSource?'Выберите предмет':'Выберите цель'}</h3><button onclick="openSelector('${kind}')">＋</button></div>
      <div class="item-slot"><div class="empty-slot"><span>◈</span></div><div class="empty-text">${isSource?'Выберите предмет из инвентаря':'Выберите предмет из каталога'}</div><button class="select-btn" onclick="openSelector('${kind}')">Выбрать</button></div>
    </section>`;
  }
  return `<section class="upgrade-panel ${isSource?'':'target'}">
    <div class="panel-head"><h3>${title}</h3><button onclick="openSelector('${kind}')">＋</button></div>
    <div class="item-slot">
      <div class="slot-item"><div class="slot-emoji">${item.emoji}</div><h4>${escapeHtml(item.name)}</h4><div class="slot-details">★ ${format(item.value)} <span>· ${item.rarity}</span></div></div>
      <button class="select-btn" onclick="openSelector('${kind}')">Сменить предмет</button>
    </div>
  </section>`;
}

function upgraderPage() {
  const source = itemById(state.sourceId), target = itemById(state.targetId);
  const sourceValue = source ? source.value : 0;
  const targetValue = target ? target.value : 0;
  return `<main class="main page-enter">
    <div class="page-title"><div><h1>UPGRADER</h1><p>Улучшай свои предметы</p></div><div class="balance-chip"><span class="coin">★</span><b>${format(state.balance)}</b></div></div>
    <div class="categories">${['Предметы','Скины','Коллекции'].map(category => `<button class="${state.category===category?'active':''}" onclick="setCategory('${category}')">${category}</button>`).join('')}</div>
    <section class="upgrader-layout">
      ${panelItem('source')}
      ${chanceWheel()}
      ${panelItem('target')}
    </section>
    <section class="control-bar">
      <div class="control-block"><div class="control-label">Стоимость исходного предмета</div><div class="control-value">★ ${format(sourceValue)}</div></div>
      <div><button class="primary preview-btn" onclick="previewUpgrade()" ${state.previewing?'disabled':''}>${state.previewing?'ПРЕДПРОСМОТР…':'ПРЕДПРОСМОТР'}</button><div class="preview-caption">Демонстрационный режим · без списаний</div></div>
      <div class="control-block"><div class="control-label" style="text-align:right">Быстрый множитель</div><div class="quick-row"><button onclick="setMultiplier(2)">x2</button><button onclick="setMultiplier(4)">x4</button><button onclick="setMultiplier(8)">x8</button><button onclick="setChance(35)">35%</button><button onclick="setChance(55)">55%</button><button onclick="setChance(75)">75%</button><button onclick="resetUpgrade()">Сброс</button></div></div>
    </section>
    ${inventoryPanels()}
  </main>`;
}

function setCategory(category) {
  state.category = category;
  render();
}

function setChance(chance) {
  if (!itemById(state.sourceId) || !itemById(state.targetId)) { toast('Сначала выберите предмет и цель'); return; }
  state.chance = chance;
  render();
  toast(`Установлен демонстрационный шанс ${chance}%`);
}

function setMultiplier(multiplier) {
  const source = itemById(state.sourceId);
  if (!source) { toast('Сначала выберите исходный предмет'); return; }
  const target = [...ITEMS].filter(item => item.value >= source.value * multiplier).sort((a,b)=>a.value-b.value)[0];
  if (!target) { toast('Для этого множителя нет подходящей цели'); return; }
  state.targetId = target.id;
  persist();
  render();
  toast(`Подобрана цель ×${multiplier}: ${target.name}`);
}

function resetUpgrade() {
  state.sourceId = null;
  state.targetId = null;
  state.chance = 0;
  persist();
  render();
  toast('Параметры сброшены');
}

function previewUpgrade() {
  if (!state.sourceId) { toast('Выберите исходный предмет'); return; }
  if (!state.targetId) { toast('Выберите целевую предмет'); return; }
  state.previewing = true;
  render();
  const target = itemById(state.targetId);
  setTimeout(() => {
    const won = Math.random() * 100 < state.chance;
    state.previewing = false;
    state.history.unshift({ user:'Вы', item:target.name, value:target.value, time:'сейчас', win:won });
    state.operations.unshift({ type:'upgrade', display_name:'Вы', gift_name:won ? target.name : 'Неудачный апгрейд', value:target.value, won:won });
    state.history = state.history.slice(0,12);
    persist();
    render();
    showResultModal(won,target);
  }, 1500);
}

function showResultModal(won,item) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `<div class="modal" style="width:min(430px,100%)">
    <div class="modal-head"><h2>${won?'Улучшение успешно':'Предмет не улучшен'}</h2><button class="modal-close" onclick="closeModal()">×</button></div>
    <div style="padding:28px;text-align:center">
      <div style="font-size:84px;filter:drop-shadow(0 18px 18px rgba(4,7,22,.45))">${won?item.emoji:'◈'}</div>
      <h3 style="margin:8px 0 4px">${won?escapeHtml(item.name):'Результат предварительного просмотра'}</h3>
      <p class="${won?'win':'lose'}" style="font-weight:800">${won?'Демонстрационная победа':'Демонстрационный проигрыш'}</p>
      <button class="primary" onclick="closeModal()">Понятно</button>
    </div>
  </div>`;
  document.body.appendChild(backdrop);
  backdrop.onclick = event => { if(event.target === backdrop) closeModal(); };
}

function inventoryPanels() {
  const inventoryItems = state.sourceInventory.map(itemById).filter(Boolean);
  return `<section class="inventory-layout">
    <article class="inventory-panel">
      <div class="inventory-head"><h2>Мои предметы</h2><span>${inventoryItems.length} доступно</span></div>
      <div class="tools"><input class="search" id="sourceSearch" placeholder="Поиск предмета" oninput="filterInventory()"><select class="filter" id="sourceSort" onchange="filterInventory()"><option value="default">Сортировка</option><option value="priceAsc">Сначала дешёвые</option><option value="priceDesc">Сначала дорогие</option></select></div>
      <div class="inventory-grid" id="sourceGrid">${inventoryItems.map(item => itemCard(item,{selected:item.id===state.sourceId,click:`selectSource('${item.id}')`})).join('')}</div>
    </article>
    <article class="inventory-panel">
      <div class="inventory-head"><h2>Выберите цель</h2><span>${ITEMS.length} предметов</span></div>
      <div class="tools three"><input class="search" id="targetSearch" placeholder="Поиск цели" oninput="filterTargets()"><select class="filter" id="targetRarity" onchange="filterTargets()"><option value="">Редкость</option>${Object.keys(RARITY_COLORS).map(rarity=>`<option>${rarity}</option>`).join('')}</select><select class="filter" id="targetSort" onchange="filterTargets()"><option value="default">По стоимости</option><option value="asc">По возрастанию</option><option value="desc">По убыванию</option></select></div>
      <div class="inventory-grid" id="targetGrid">${ITEMS.slice(0,16).map(item => itemCard(item,{selected:item.id===state.targetId,click:`selectTarget('${item.id}')`})).join('')}</div>
    </article>
  </section>`;
}

function selectSource(id) {
  state.sourceId = id;
  persist();
  render();
  toast(`${itemById(id).name} выбран как исходный предмет`);
}

function selectTarget(id) {
  state.targetId = id;
  persist();
  render();
  toast(`Цель выбрана: ${itemById(id).name}`);
}

function filterInventory() {
  const query = ($('#sourceSearch')?.value || '').toLowerCase();
  const sort = $('#sourceSort')?.value;
  let items = state.sourceInventory.map(itemById).filter(Boolean).filter(item => item.name.toLowerCase().includes(query));
  if (sort === 'priceAsc') items.sort((a,b)=>a.value-b.value);
  if (sort === 'priceDesc') items.sort((a,b)=>b.value-a.value);
  $('#sourceGrid').innerHTML = items.length ? items.map(item=>itemCard(item,{selected:item.id===state.sourceId,click:`selectSource('${item.id}')`})).join('') : `<div class="empty-state">Нет предметов по запросу</div>`;
}

function filterTargets() {
  const query = ($('#targetSearch')?.value || '').toLowerCase();
  const rarity = $('#targetRarity')?.value || '';
  const sort = $('#targetSort')?.value;
  let items = ITEMS.filter(item => item.name.toLowerCase().includes(query) && (!rarity || item.rarity === rarity));
  if (sort === 'asc') items.sort((a,b)=>a.value-b.value);
  if (sort === 'desc') items.sort((a,b)=>b.value-a.value);
  $('#targetGrid').innerHTML = items.length ? items.map(item=>itemCard(item,{selected:item.id===state.targetId,click:`selectTarget('${item.id}')`})).join('') : `<div class="empty-state">Ничего не найдено</div>`;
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
    <div class="modal-grid" id="modalGrid">${(isSource ? state.sourceInventory.map(itemById).filter(Boolean) : ITEMS).map(item => itemCard(item,{selected:item.id === (isSource?state.sourceId:state.targetId),click:`selectFromModal('${kind}','${item.id}')`})).join('')}</div>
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
  let items = (isSource ? state.sourceInventory.map(itemById).filter(Boolean) : ITEMS).filter(item=>item.name.toLowerCase().includes(query) && (!rarity || item.rarity===rarity));
  if(sort==='asc') items.sort((a,b)=>a.value-b.value);
  if(sort==='desc') items.sort((a,b)=>b.value-a.value);
  $('#modalGrid').innerHTML = items.length ? items.map(item=>itemCard(item,{selected:item.id === (isSource?state.sourceId:state.targetId),click:`selectFromModal('${kind}','${item.id}')`})).join('') : `<div class="empty-state">Ничего не найдено</div>`;
}

function selectFromModal(kind,id) {
  if(kind==='source') state.sourceId=id; else state.targetId=id;
  persist();
  closeModal();
  render();
  toast(`${itemById(id).name} выбран`);
}

function closeModal() {
  $$('.modal-backdrop').forEach(modal => modal.remove());
}

function itemsPage() {
  const catalog = [...ITEMS];
  return `<main class="main page-enter">
    <div class="page-title"><div><h1>Предметы</h1><p>Каталог демонстрационных предметов и коллекций</p></div><div class="balance-chip"><span class="coin">★</span><b>${format(ITEMS.length)} предметов</b></div></div>
    <div class="tools three" style="margin-bottom:14px"><input class="search" id="catalogSearch" placeholder="Поиск по каталогу" oninput="filterCatalog()"><select class="filter" id="catalogCategory" onchange="filterCatalog()"><option value="">Все категории</option><option>Предметы</option><option>Скины</option><option>Коллекции</option></select><select class="filter" id="catalogSort" onchange="filterCatalog()"><option value="default">Сортировка</option><option value="asc">Дешёвые сначала</option><option value="desc">Дорогие сначала</option></select></div>
    <section class="item-grid" id="catalogGrid">${catalog.map(item=>itemCard(item,{click:`openItem('${item.id}')`})).join('')}</section>
  </main>`;
}

function filterCatalog() {
  const query = ($('#catalogSearch')?.value || '').toLowerCase();
  const category = $('#catalogCategory')?.value || '';
  const sort = $('#catalogSort')?.value;
  let items = ITEMS.filter(item=>item.name.toLowerCase().includes(query)&&(!category||item.category===category));
  if(sort==='asc') items.sort((a,b)=>a.value-b.value);
  if(sort==='desc') items.sort((a,b)=>b.value-a.value);
  $('#catalogGrid').innerHTML = items.length ? items.map(item=>itemCard(item,{click:`openItem('${item.id}')`})).join('') : `<div class="empty-state">По вашему запросу предметов не найдено</div>`;
}

function openItem(id) {
  const item = itemById(id);
  toast(`${item.name} · ★ ${format(item.value)} · ${item.rarity}`);
}

function inventoryPage() {
  const items = state.sourceInventory.map(itemById).filter(Boolean);
  return `<main class="main page-enter">
    <div class="page-title"><div><h1>Инвентарь</h1><p>Демонстрационная коллекция предметов</p></div><div class="balance-chip"><span class="coin">★</span><b>${items.length} предметов</b></div></div>
    <section class="inventory-panel"><div class="inventory-head"><h2>Мои предметы</h2><span>Коллекция ZovUp</span></div>
      <div class="tools"><input class="search" id="fullInvSearch" placeholder="Поиск предмета" oninput="filterFullInventory()"><select class="filter" id="fullInvSort" onchange="filterFullInventory()"><option value="default">Сортировка</option><option value="asc">По возрастанию цены</option><option value="desc">По убыванию цены</option></select></div>
      <div class="inventory-grid" id="fullInventoryGrid">${items.map(item=>itemCard(item,{selected:item.id===state.sourceId,click:`selectSource('${item.id}');navigate('upgrader')`})).join('')}</div>
    </section>
  </main>`;
}

function filterFullInventory() {
  const query = ($('#fullInvSearch')?.value || '').toLowerCase();
  const sort = $('#fullInvSort')?.value;
  let items = state.sourceInventory.map(itemById).filter(Boolean).filter(item=>item.name.toLowerCase().includes(query));
  if(sort==='asc') items.sort((a,b)=>a.value-b.value);
  if(sort==='desc') items.sort((a,b)=>b.value-a.value);
  $('#fullInventoryGrid').innerHTML = items.length ? items.map(item=>itemCard(item,{selected:item.id===state.sourceId,click:`selectSource('${item.id}');navigate('upgrader')`})).join('') : `<div class="empty-state">Предметов нет</div>`;
}

function profilePage() {
  const wins = state.history.filter(item=>item.win).length;
  const telegramUser = window.Telegram?.WebApp?.initDataUnsafe?.user;
  const avatar = telegramUser?.photo_url
    ? `<img src="${escapeHtml(telegramUser.photo_url)}" alt="" style="width:82px;height:82px;border-radius:24px;object-fit:cover;border:1px solid rgba(255,255,255,.10)">`
    : `<div class="profile-avatar">🦊</div>`;
  const name = telegramUser?.first_name ? `${telegramUser.first_name}${telegramUser.last_name ? ' '+telegramUser.last_name : ''}` : 'Alex Zov';
  return `<main class="main page-enter">
    <div class="page-title"><div><h1>Профиль</h1><p>Личный кабинет игрока</p></div></div>
    <section class="profile-grid">
      <article class="profile-card"><div class="profile-main">${avatar}<div><div class="profile-name">${escapeHtml(name)}</div><div class="profile-id">ID ${telegramUser?.id || '8842'} · Игрок ZovUp</div></div></div>
        <div class="stats-grid"><div class="stat"><span>Демо-баланс</span><strong>${formatBalance(state.balance)}</strong></div><div class="stat"><span>Предметов</span><strong>${state.sourceInventory.length}</strong></div><div class="stat"><span>Побед</span><strong>${wins}</strong></div></div>
        <button class="primary" style="width:100%;margin-top:16px" onclick="toast('Редактирование профиля доступно в демо-режиме')">Редактировать профиль</button>
      </article>
      <article class="history-card"><div class="inventory-head"><h2>История операций</h2><span>Демо</span></div>${state.history.slice(0,8).map(operation=>`<div class="history-row"><div class="history-icon">${operation.win?'✦':'◈'}</div><div><b>${escapeHtml(operation.item)}</b><br><small>${operation.user}</small></div><small>${operation.time}</small><b class="${operation.win?'win':'lose'}">${operation.win?'Успех':'Неудача'} · ★ ${format(operation.value)}</b></div>`).join('')}
      </article>
    </section>
  </main>`;
}

function bonusPage() {
  const bonuses = [
    {icon:'☀️',title:'Ежедневный бонус',text:'Получите демонстрационную награду за ежедневный вход.',reward:state.bonuses.dailyAmount,accent:'#FFC83D',cooldown:state.bonuses.dailyCooldownHours,type:'daily'},
    {icon:'⚡',title:'Бонус за активность',text:'Награда за активность и предварительные апгрейды.',reward:state.bonuses.activityAmount,accent:'#39C9FF',cooldown:24,type:'activity'},
    {icon:'♟️',title:'Бонус за приглашение',text:'Демонстрационная награда за друга в ZovUp.',reward:state.bonuses.inviteAmount,accent:'#7652FF',cooldown:24,type:'invite'}
  ];
  return `<main class="main page-enter">
    <div class="page-title"><div><h1>Бонусы</h1><p>Демонстрационные награды платформы</p></div></div>
    <section class="bonus-grid">${bonuses.map((bonus,index)=>`<article class="bonus-card" style="--accent:${bonus.accent}">
      <div class="bonus-icon">${bonus.icon}</div><h3>${bonus.title}</h3><p>${bonus.text}</p><div class="item-price">+★ ${format(bonus.reward)}</div>
      <button class="primary" onclick="claimBonus('${bonus.type}')">${bonusTimerText(bonus.type,bonus.cooldown)}</button>
    </article>`).join('')}</section>
  </main>`;
}

function bonusTimerText(type,cooldownHours) {
  const claimedAt = state.bonusClaims[type];
  if (!claimedAt) return 'Получить бонус';
  const remaining = cooldownHours * 3600000 - (Date.now() - new Date(claimedAt).getTime());
  if (remaining <= 0) return 'Получить бонус';
  const totalMinutes = Math.ceil(remaining / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `Через ${hours}ч ${minutes}м`;
}

function casesPage() {
  const cases = state.realCases;
  return `<main class="main page-enter"><div class="page-title"><div><h1>Кейсы</h1><p>Выбирайте кейс и получайте виртуальный предмет</p></div></div>
  ${cases.length ? `<section class="popular-grid">${cases.map(box => `<article class="item-card" style="--rarity:#7652FF;cursor:pointer" onclick="openRealCase('${box.id}')"><div class="item-visual">${box.hasPreview ? `<img src="/api/cases/${encodeURIComponent(box.id)}/preview" alt="" style="width:100px;height:100px;object-fit:contain">` : '🎁'}</div><b class="item-name">${escapeHtml(box.name)}</b><div class="item-meta"><span>Кейс</span><span class="item-price">★ ${format(box.price)}</span></div></article>`).join('')}</section>` : `<section class="empty-state" style="height:260px">Кейсов пока нет. Администратор может создать кейс в админ-панели.</section>`}</main>`;
}

async function openRealCase(id) {
  if (state.opening) return;
  const box = state.realCases.find(item => item.id === id);
  if (!box) { toast('Кейс не найден'); return; }
  if (!state.apiReady) { toast('Откройте приложение через Telegram'); return; }
  state.opening = true;
  try {
    const result = await api('/api/cases/open', { caseId:id });
    applyServerState(result);
    const gift = state.gifts.find(item => item.id === result.prizeId);
    showCaseReel(gift || {n:'Подарок',v:box.price,custom:false}, box);
    setTimeout(() => {
      state.opening = false;
      state.operations.unshift({ type:'case', display_name:'Вы', gift_id:gift?.id || null, gift_name:gift?.n || 'Подарок', value:gift?.v || box.price, won:true });
      persist();
      render();
      showResultModal(true, {name:gift?.n || 'Подарок', emoji:'✦', value:gift?.v || box.price});
    }, 4900);
  } catch (error) {
    state.opening = false;
    toast(error.message);
  }
}

function showCaseReel(gift, box) {
  let pool = (box.items || []).map(([id]) => state.gifts.find(item => item.id === id)).filter(Boolean);
  if (!pool.length) pool = [gift];
  const reel = [];
  while (reel.length < 36) reel.push(...pool);
  reel.splice(34, reel.length - 34, gift);
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `<div class="modal case-reel-modal"><div class="modal-head"><h2>${escapeHtml(box.name)}</h2></div><div class="case-reel-wrap"><div class="case-reel-marker"></div><div class="case-reel-track">${reel.slice(0,36).map(item=>`<div class="case-reel-item">${item.custom?customGiftVisual(item,70):'<span>✦</span>'}<b>${escapeHtml(item.n)}</b><small>★ ${format(item.v)}</small></div>`).join('')}</div></div></div>`;
  document.body.appendChild(backdrop);
  initCustomGifts(backdrop);
  const track = $('.case-reel-track', backdrop);
  const reelWrap = $('.case-reel-wrap', backdrop);
  requestAnimationFrame(() => {
    track.style.transform = `translateX(${-34 * 116 + reelWrap.clientWidth / 2}px)`;
  });
  setTimeout(() => backdrop.remove(), 5000);
}

function settingsPage() {
  return `<main class="main page-enter"><div class="page-title"><div><h1>Настройки</h1><p>Язык и отображение баланса</p></div></div><section class="profile-grid" style="grid-template-columns:1fr">
    <article class="profile-card"><div class="tools two"><div><label>Язык</label><select class="filter" id="languageSetting" disabled><option value="ru">Русский</option></select></div><div><label>Валюта баланса</label><select class="filter" id="currencySetting" onchange="saveSettings()"><option value="stars" ${state.currency==='stars'?'selected':''}>Telegram Stars</option><option value="usd" ${state.currency==='usd'?'selected':''}>Доллары США</option></select></div></div><p class="mu" style="margin-top:14px">Курс: 10 ★ = 0.13 $</p></article>
  </section></main>`;
}

function saveSettings() {
  state.language = $('#languageSetting')?.value || 'ru';
  state.currency = $('#currencySetting')?.value || 'stars';
  document.documentElement.lang = state.language;
  persist();
  render();
  toast(state.language === 'ru' ? 'Настройки сохранены' : 'Settings saved');
}

function adminPage() {
  return `<main class="main page-enter"><div class="page-title"><div><h1>Админ-панель</h1><p>Настройки платформы и демо-бонусов</p></div></div>
  <section class="profile-card"><h2 style="font-size:17px">Основные настройки</h2><div class="tools three"><div><label>Онлайн</label><input class="search" id="adminOnline" type="number" min="0" value="${state.online}"></div><div><label>Ежедневный бонус ★</label><input class="search" id="adminDailyAmount" type="number" min="0" value="${state.bonuses.dailyAmount}"></div><div><label>Таймер часов</label><input class="search" id="adminDailyHours" type="number" min="1" value="${state.bonuses.dailyCooldownHours}"></div></div><div class="tools" style="grid-template-columns:1fr 1fr;margin-top:10px"><div><label>Бонус активности ★</label><input class="search" id="adminActivityAmount" type="number" min="0" value="${state.bonuses.activityAmount}"></div><div><label>Бонус приглашения ★</label><input class="search" id="adminInviteAmount" type="number" min="0" value="${state.bonuses.inviteAmount}"></div></div><button class="primary" style="margin-top:14px" onclick="saveAdminSettings()">Сохранить настройки</button></section>
  <section class="profile-card" style="margin-top:14px"><h2 style="font-size:17px">Создать кейс</h2><div class="tools"><input class="search" id="adminCaseName" placeholder="Название кейса"><input class="search" id="adminCasePrice" type="number" min="1" placeholder="Цена в ★"></div><label for="adminCasePreview">Аватарка кейса (PNG, JPG или WebP)</label><input class="search" id="adminCasePreview" type="file" accept="image/png,image/jpeg,image/webp" onchange="previewAdminCase(this)" style="padding:8px"><div id="adminCasePreviewBox" style="margin:8px 0"></div><label>Подарки и вес шанса</label><div class="tools three" style="grid-template-columns:repeat(2,minmax(0,1fr));height:220px;overflow:auto">${state.gifts.map(gift=>`<label class="gr"><input type="checkbox" id="adminGift_${gift.id}"><span style="flex:1">${escapeHtml(gift.n)} · ★ ${format(gift.v)}</span><input class="search" id="adminWeight_${gift.id}" type="number" min="0.00001" value="10" style="width:90px"></label>`).join('')}</div><button class="primary" style="margin-top:12px" onclick="createAdminCase()">Создать кейс</button></section>
  <section class="profile-card" style="margin-top:14px"><h2 style="font-size:17px">Добавить кастомный подарок</h2><div class="tools"><input class="search" id="adminCustomUrl" placeholder="t.me/nft/название"><input class="search" id="adminCustomValue" type="number" min="1" placeholder="Стоимость в ★"></div><button class="primary" style="margin-top:12px" onclick="addCustomGift()">Добавить подарок</button></section>
  ${state.realCases.length ? `<section class="profile-card" style="margin-top:14px"><h2 style="font-size:17px">Существующие кейсы</h2>${state.realCases.map(box=>`<div class="gr"><b style="flex:1">${escapeHtml(box.name)} · ★ ${format(box.price)}</b><button class="dng" onclick="deleteAdminCase('${box.id}')">Удалить</button></div>`).join('')}</section>` : ''}
  </main>`;
}

function saveAdminSettings() {
  state.online = Math.max(0, Number($('#adminOnline').value) || 0);
  state.bonuses = {
    dailyAmount:Math.max(0,Number($('#adminDailyAmount').value)||0),
    dailyCooldownHours:Math.max(1,Number($('#adminDailyHours').value)||24),
    activityAmount:Math.max(0,Number($('#adminActivityAmount').value)||0),
    inviteAmount:Math.max(0,Number($('#adminInviteAmount').value)||0)
  };
  persist();
  render();
  toast('Настройки сохранены');
  if (state.apiReady) {
    api('/api/admin/settings', {
      online:state.online,
      dailyAmount:state.bonuses.dailyAmount,
      dailyCooldownHours:state.bonuses.dailyCooldownHours,
      activityAmount:state.bonuses.activityAmount,
      inviteAmount:state.bonuses.inviteAmount,
    }).then(applyServerState).catch(error => toast(error.message));
  }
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
  const price = Number($('#adminCasePrice')?.value);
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
  const value = Number($('#adminCustomValue')?.value);
  if (!url) { toast('Введите ссылку t.me/nft'); return; }
  if (!Number.isSafeInteger(value) || value < 1) { toast('Введите корректную стоимость'); return; }
  try {
    const result = await api('/api/admin/gifts', {url,value});
    if (result.gift) state.gifts.push(result.gift);
    persist(); toast('Кастомный подарок добавлен'); render();
  } catch (error) { toast(error.message); }
}

async function deleteAdminCase(id) {
  try {
    applyServerState(await api(`/api/admin/cases/${encodeURIComponent(id)}`, {}));
    toast('Кейс удалён'); render();
  } catch (error) { toast(error.message); }
}

function claimBonus(type) {
  const bonuses = state.bonuses;
  const bonus = type === 'daily' ? bonuses.dailyAmount : type === 'activity' ? bonuses.activityAmount : bonuses.inviteAmount;
  const cooldown = type === 'daily' ? bonuses.dailyCooldownHours : 24;
  const current = state.bonusClaims[type];
  if (current && Date.now() - new Date(current).getTime() < cooldown * 3600000) {
    toast(bonusTimerText(type,cooldown)); return;
  }
  state.balance += bonus;
  state.bonusClaims[type] = new Date().toISOString();
  state.operations.unshift({ type:'bonus', display_name:'Вы', gift_name:'Демо-бонус', value:bonus, won:true });
  persist();
  if (state.apiReady) api('/api/bonuses/claim',{type}).then(applyServerState).catch(error=>toast(error.message));
  render();
  toast(`Бонус получен: +★ ${format(bonus)}`);
}

function footer() {
  return `<footer class="footer"><span>ZovUp · Демонстрационная игровая платформа</span><span>Все предметы и операции виртуальны</span></footer>`;
}

function render() {
  closeModal();
  const page = state.view==='home'?homePage():
    state.view==='upgrader'?upgraderPage():
    state.view==='inventory'?inventoryPage():
    state.view==='items'?itemsPage():
    state.view==='profile'?profilePage():
    state.view==='cases'?casesPage():
    state.view==='settings'?settingsPage():
    state.view==='admin'?adminPage():
    bonusPage();
  $('#app').innerHTML = `<div class="shell">${header()}${page}${footer()}</div>`;
  if(window.lucide) window.lucide.createIcons();
  initCustomGifts($('#app'));
}

window.navigate = navigate;
window.topUp = topUp;
window.toggleProfileMenu = toggleProfileMenu;
window.setCategory = setCategory;
window.setChance = setChance;
window.setMultiplier = setMultiplier;
window.resetUpgrade = resetUpgrade;
window.previewUpgrade = previewUpgrade;
window.selectSource = selectSource;
window.selectTarget = selectTarget;
window.filterInventory = filterInventory;
window.filterTargets = filterTargets;
window.openSelector = openSelector;
window.filterModal = filterModal;
window.selectFromModal = selectFromModal;
window.closeModal = closeModal;
window.filterCatalog = filterCatalog;
window.openItem = openItem;
window.filterFullInventory = filterFullInventory;
window.claimBonus = claimBonus;
window.openRealCase = openRealCase;
window.previewAdminCase = previewAdminCase;
window.createAdminCase = createAdminCase;
window.addCustomGift = addCustomGift;
window.deleteAdminCase = deleteAdminCase;
window.saveSettings = saveSettings;
window.saveAdminSettings = saveAdminSettings;

document.addEventListener('click', event => {
  if(state.profileMenu && !event.target.closest('.header-actions,.profile-menu')) {
    state.profileMenu=false;
    async function initApp() {
      const telegram = window.Telegram?.WebApp;
      try {
        const data = telegram?.initData
          ? await api('/api/telegram/auth', {initData:telegram.initData})
          : await api('/api/state');
        applyServerState(data);
        state.apiReady = true;
      } catch (error) {
        console.warn('ZovUp: данные сервера недоступны', error);
      } finally {
        render();
      }
    }

    render();
    initApp();
  }
});

render();
