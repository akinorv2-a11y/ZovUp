const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const ITEMS = [
  { id:'nova', name:'Nova Phantom', value:180, rarity:'Обычный', category:'Предметы', emoji:'🔫', collection:'Nova' },
  { id:'fox', name:'Fox Mask', value:260, rarity:'Необычный', category:'Предметы', emoji:'🦊', collection:'Cyber' },
  { id:'blade', name:'Neon Blade', value:420, rarity:'Редкий', category:'Предметы', emoji:'🗡️', collection:'Cyber' },
  { id:'tiger', name:'Tiger Skin', value:580, rarity:'Редкий', category:'Скины', emoji:'🐯', collection:'Wild' },
  { id:'dragon', name:'Dragon Core', value:760, rarity:'Эпический', category:'Скины', emoji:'🐉', collection:'Myth' },
  { id:'heart', name:'Pulse Heart', value:920, rarity:'Эпический', category:'Коллекции', emoji:'💖', collection:'Neon' },
  { id:'crown', name:'Violet Crown', value:1250, rarity:'Эпический', category:'Коллекции', emoji:'👑', collection:'Royal' },
  { id:'mask', name:'Void Mask', value:1480, rarity:'Легендарный', category:'Предметы', emoji:'🎭', collection:'Void' },
  { id:'diamond', name:'Blue Diamond', value:1750, rarity:'Легендарный', category:'Коллекции', emoji:'💎', collection:'Royal' },
  { id:'rocket', name:'Orbit Rocket', value:2100, rarity:'Легендарный', category:'Предметы', emoji:'🚀', collection:'Neon' },
  { id:'helm', name:'Titan Helmet', value:2550, rarity:'Легендарный', category:'Скины', emoji:'⛑️', collection:'Titan' },
  { id:'ghost', name:'Ghost Runner', value:2900, rarity:'Мифический', category:'Скины', emoji:'👻', collection:'Void' },
  { id:'planet', name:'Nova Planet', value:3400, rarity:'Мифический', category:'Коллекции', emoji:'🪐', collection:'Orbit' },
  { id:'goldblade', name:'Golden Edge', value:3900, rarity:'Мифический', category:'Предметы', emoji:'⚔️', collection:'Royal' },
  { id:'skull', name:'Crimson Skull', value:4600, rarity:'Мифический', category:'Коллекции', emoji:'💀', collection:'Crimson' },
  { id:'flame', name:'Inferno Pack', value:5200, rarity:'Легендарный', category:'Скины', emoji:'🔥', collection:'Crimson' },
  { id:'ice', name:'Frost Core', value:6100, rarity:'Легендарный', category:'Скины', emoji:'❄️', collection:'Nova' },
  { id:'unicorn', name:'Neon Unicorn', value:7300, rarity:'Мифический', category:'Коллекции', emoji:'🦄', collection:'Neon' },
  { id:'phoenix', name:'Phoenix Wing', value:8800, rarity:'Мифический', category:'Предметы', emoji:'🦅', collection:'Myth' },
  { id:'robot', name:'Omega Bot', value:10500, rarity:'Мифический', category:'Предметы', emoji:'🤖', collection:'Cyber' },
  { id:'bolt', name:'Storm Spear', value:12700, rarity:'Легендарный', category:'Предметы', emoji:'⚡', collection:'Nova' },
  { id:'meteor', name:'Meteor Stone', value:15100, rarity:'Мифический', category:'Коллекции', emoji:'☄️', collection:'Orbit' },
  { id:'snake', name:'Emerald Fang', value:18200, rarity:'Эпический', category:'Скины', emoji:'🐍', collection:'Wild' },
  { id:'lion', name:'Lion Guard', value:22000, rarity:'Легендарный', category:'Скины', emoji:'🦁', collection:'Wild' },
  { id:'groot', name:'Ancient Armor', value:26500, rarity:'Мифический', category:'Предметы', emoji:'🌳', collection:'Myth' },
  { id:'orb', name:'Singularity Orb', value:32000, rarity:'Мифический', category:'Коллекции', emoji:'🔮', collection:'Void' },
  { id:'trophy', name:'Grand Trophy', value:39000, rarity:'Легендарный', category:'Коллекции', emoji:'🏆', collection:'Royal' },
  { id:'alien', name:'Alien Relic', value:48000, rarity:'Мифический', category:'Коллекции', emoji:'👽', collection:'Orbit' },
  { id:'crown2', name:'Imperial Crown', value:59000, rarity:'Мифический', category:'Коллекции', emoji:'♛', collection:'Royal' },
  { id:'apex', name:'Apex Artifact', value:75000, rarity:'Мифический', category:'Коллекции', emoji:'✦', collection:'Apex' }
];

const RARITY_COLORS = {
  'Обычный':'#9DA8C7', 'Необычный':'#25D995', 'Редкий':'#39C9FF',
  'Эпический':'#7652FF', 'Легендарный':'#FFC83D', 'Мифический':'#FF526B'
};
const format = value => Number(value).toLocaleString('ru-RU');
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39'}[char]));
const itemById = id => ITEMS.find(item => item.id === id);

const saved = (() => {
  try { return JSON.parse(localStorage.getItem('zovup-demo') || '{}'); }
  catch { return {}; }
})();

const state = {
  view:'home', balance: saved.balance ?? 12840,
  sourceId: saved.sourceId ?? 'blade',
  targetId: saved.targetId ?? 'crown',
  sourceInventory: saved.sourceInventory ?? ['nova','fox','blade','tiger','diamond','heart','mask','robot','rocket','dragon','flame','ice'],
  history: saved.history ?? [
    { user:'NovaKid', item:'Blue Diamond', value:1750, time:'сейчас', win:true },
    { user:'IceFox', item:'Dragon Core', value:760, time:'2 мин', win:false },
    { user:'Void_77', item:'Titan Helmet', value:2550, time:'4 мин', win:true },
    { user:'BlueRay', item:'Phoenix Wing', value:8800, time:'7 мин', win:false }
  ],
  chance:52, category:'Предметы', profileMenu:false, previewing:false
};

function persist() {
  localStorage.setItem('zovup-demo', JSON.stringify({
    balance:state.balance, sourceId:state.sourceId, targetId:state.targetId,
    sourceInventory:state.sourceInventory, history:state.history
  }));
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
    ['home','Главная'],['upgrader','Апгрейдер'],['inventory','Инвентарь'],['items','Предметы'],['bonus','Бонусы']
  ];
  return `<header class="header">
    <div class="brand">
      <div class="brand-mark">ZV</div>
      <div><div class="brand-name">ZovUp</div><div class="online"><i></i><span>1 284 онлайн</span></div></div>
    </div>
    <nav class="nav">${tabs.map(([id,label]) => `<button class="${state.view === id ? 'active':''}" onclick="navigate('${id}')">${label}</button>`).join('')}</nav>
    <div class="header-actions">
      <div class="balance"><div class="coin">★</div><strong id="headerBalance">${format(state.balance)}</strong></div>
      <button class="icon-btn primary" title="Пополнить демо-баланс" onclick="topUp()">＋</button>
      <button class="avatar-btn" title="Профиль" onclick="toggleProfileMenu()">🦊</button>
    </div>
    ${state.profileMenu ? `<div class="profile-menu"><button onclick="navigate('profile')">Профиль</button><button onclick="topUp()">Пополнить баланс</button><button onclick="navigate('inventory')">Мои предметы</button></div>` : ''}
  </header>`;
}

function homePage() {
  const operations = state.history.slice(0,4);
  const popular = [ITEMS[8],ITEMS[10],ITEMS[13],ITEMS[18],ITEMS[21],ITEMS[29]];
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
    <section class="operations">${operations.map((operation,index) => `<article class="operation">
      <div class="mini-avatar">${['🦊','🐸','👾','🐯'][index % 4]}</div>
      <div class="operation-main"><b>${escapeHtml(operation.item)}</b><span>${escapeHtml(operation.user)} · ${escapeHtml(operation.time)}</span></div>
      <div class="operation-price">★ ${format(operation.value)}</div>
    </article>`).join('')}</section>
    <div class="section-head"><h2>Популярные предметы</h2><button onclick="navigate('items')">Каталог →</button></div>
    <section class="popular-grid">${popular.map(item => itemCard(item,{click:`navigate('items')` })).join('')}</section>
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
    <div class="chance-wheel">
      <svg viewBox="0 0 300 300" aria-label="Шанс улучшения ${state.chance}%">
        <defs><linearGradient id="wheelGradient" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#7652FF"/><stop offset=".55" stop-color="#347BFF"/><stop offset="1" stop-color="#39C9FF"/></linearGradient></defs>
        <circle class="wheel-track" cx="150" cy="150" r="${radius}"/>
        <circle class="wheel-ticks" cx="150" cy="150" r="124"/>
        <circle class="wheel-progress" cx="150" cy="150" r="${radius}" stroke-dasharray="${progress} ${circumference-progress}"/>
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
  return `<main class="main page-enter">
    <div class="page-title"><div><h1>Профиль</h1><p>Личный кабинет игрока</p></div></div>
    <section class="profile-grid">
      <article class="profile-card"><div class="profile-main"><div class="profile-avatar">🦊</div><div><div class="profile-name">Alex Zov</div><div class="profile-id">ID 8842 · Игрок ZovUp</div></div></div>
        <div class="stats-grid"><div class="stat"><span>Демо-баланс</span><strong>★ ${format(state.balance)}</strong></div><div class="stat"><span>Предметов</span><strong>${state.sourceInventory.length}</strong></div><div class="stat"><span>Побед</span><strong>${wins}</strong></div></div>
        <button class="primary" style="width:100%;margin-top:16px" onclick="toast('Редактирование профиля доступно в демо-режиме')">Редактировать профиль</button>
      </article>
      <article class="history-card"><div class="inventory-head"><h2>История операций</h2><span>Демо</span></div>${state.history.slice(0,8).map(operation=>`<div class="history-row"><div class="history-icon">${operation.win?'✦':'◈'}</div><div><b>${escapeHtml(operation.item)}</b><br><small>${operation.user}</small></div><small>${operation.time}</small><b class="${operation.win?'win':'lose'}">${operation.win?'Успех':'Неудача'} · ★ ${format(operation.value)}</b></div>`).join('')}
      </article>
    </section>
  </main>`;
}

function bonusPage() {
  const bonuses = [
    {icon:'☀️',title:'Ежедневный бонус',text:'Получите демо-награду за ежедневный вход.',reward:'+1 000',accent:'#FFC83D'},
    {icon:'⚡',title:'Бонус за активность',text:'Активируйте награду за предварительный просмотр предметов.',reward:'+750',accent:'#39C9FF'},
    {icon:'♟️',title:'Бонус за приглашение',text:'Демонстрационная награда за друга в ZovUp.',reward:'+2 500',accent:'#7652FF'}
  ];
  return `<main class="main page-enter">
    <div class="page-title"><div><h1>Бонусы</h1><p>Демонстрационные награды платформы</p></div></div>
    <section class="bonus-grid">${bonuses.map((bonus,index)=>`<article class="bonus-card" style="--accent:${bonus.accent}">
      <div class="bonus-icon">${bonus.icon}</div><h3>${bonus.title}</h3><p>${bonus.text}</p><div class="item-price">${bonus.reward} демо-очков</div>
      <button class="primary" onclick="claimBonus(${index},${bonus.reward.replace(/[^0-9]/g,'')})">Получить бонус</button>
    </article>`).join('')}</section>
  </main>`;
}

function claimBonus(index,amount) {
  const key = `zovup-bonus-${index}`;
  if(localStorage.getItem(key)) { toast('Бонус уже получен'); return; }
  state.balance += amount;
  localStorage.setItem(key,'1');
  persist();
  render();
  toast(`Бонус получен: +★ ${format(amount)}`);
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
    bonusPage();
  $('#app').innerHTML = `<div class="shell">${header()}${page}${footer()}</div>`;
  if(window.lucide) window.lucide.createIcons();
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

document.addEventListener('click', event => {
  if(state.profileMenu && !event.target.closest('.header-actions,.profile-menu')) {
    state.profileMenu=false;
    render();
  }
});

render();
