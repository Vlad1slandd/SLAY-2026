// ОПГ Awards. Локальный прототип: данные сохраняются в localStorage этого браузера.
const KEY = 'friends_awards_demo_v1';
const DEFAULT = {
  participants: ['Участник 1', 'Участник 2', 'Участник 3', 'Участник 4', 'Участник 5', 'Участник 6', 'Участник 7'],
  adminPassword: '9098',
  status: 'open',
  votes: {},
  categories: [
    {
      id: 'arrival',
      name: 'Завоз года',
      desc: 'Главный завоз этого года.',
      negative: false,
      nominees: [
        { id: 'a1', name: 'Номинант А', desc: 'Описание или контекст момента', image: '', owner: 'Участник 1' },
        { id: 'a2', name: 'Номинант Б', desc: 'Описание или контекст момента', image: '', owner: 'Участник 2' },
        { id: 'a3', name: 'Номинант В', desc: 'Описание или контекст момента', image: '', owner: 'Участник 3' }
      ]
    },
    {
      id: 'music',
      name: 'Муз. вкус года',
      desc: 'Чей музыкальный вкус оказался самым мощным?',
      negative: false,
      nominees: [
        { id: 'm1', name: 'Номинант А', desc: 'Артист, альбом или плейлист', image: '', owner: 'Участник 1' },
        { id: 'm2', name: 'Номинант Б', desc: 'Артист, альбом или плейлист', image: '', owner: 'Участник 2' }
      ]
    },
    {
      id: 'joke',
      name: 'Шутка года',
      desc: 'Та самая шутка, которая переживёт этот год.',
      negative: false,
      nominees: [
        { id: 'j1', name: 'Номинант А', desc: 'Опишите шутку', image: '', owner: 'Участник 1' },
        { id: 'j2', name: 'Номинант Б', desc: 'Опишите шутку', image: '', owner: 'Участник 2' }
      ]
    },
    {
      id: 'shame',
      name: 'Позорник года',
      desc: 'Кому достанется сомнительная честь стать Позорником года?',
      negative: true,
      nominees: [
        { id: 'p1', name: 'Номинант А', desc: 'Описание', image: '', owner: 'Участник 1' },
        { id: 'p2', name: 'Номинант Б', desc: 'Описание', image: '', owner: 'Участник 2' }
      ]
    },
    {
      id: 'participant',
      name: 'Участник года',
      desc: 'Кого из участников больше всего стоит отметить в этом году?',
      negative: false,
      nominees: []
    }
  ]
};

let db = load();
let currentUser = null;
let isAdmin = false;
let adminPassSession = '';
let serverMode = false;
let votedNames = [];
let page = 'home';
let activeCat = null;
let ranking = [];
let legendIdx = 0;
let revealObserver = null;

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || structuredClone(DEFAULT);
  } catch {
    return structuredClone(DEFAULT);
  }
}
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {}
}
function hasUserVoted(name) {
  if (!name) return false;
  if (serverMode) return votedNames.includes(name) || !!(db.votes[name] && Object.keys(db.votes[name]).length);
  return !!(db.votes[name] && Object.keys(db.votes[name]).length);
}
function totalVotersCount() {
  if (serverMode) return votedNames.length;
  return Object.keys(db.votes || {}).length;
}
async function apiCall(action, payload = null, method = 'POST') {
  let url = 'api.php?action=' + encodeURIComponent(action);
  if (method === 'GET' && payload && payload.user) {
    url += '&user=' + encodeURIComponent(payload.user);
  }
  const opts = { method, cache: 'no-store' };
  if (method === 'POST') {
    opts.headers = { 'Content-Type': 'application/json' };
    opts.body = JSON.stringify(payload || {});
  }
  const resp = await fetch(url, opts);
  const text = await resp.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('Сервер вернул некорректный ответ');
  }
  if (!resp.ok || !json?.ok) {
    throw new Error(json?.error || `Ошибка сервера (${resp.status})`);
  }
  return json;
}
function applyServerData(data, user = '') {
  if (!data) return;
  if (Array.isArray(data.participants)) db.participants = data.participants;
  if (typeof data.status === 'string') db.status = data.status;
  if (Array.isArray(data.categories)) db.categories = data.categories;
  if (Array.isArray(data.votedNames)) votedNames = data.votedNames;
  if (data.votes && typeof data.votes === 'object' && Object.keys(data.votes).length > 0) {
    db.votes = data.votes;
  } else if (data.status === 'closed' || isAdmin) {
    db.votes = data.votes && typeof data.votes === 'object' ? data.votes : {};
  } else if (user) {
    if (!db.votes || typeof db.votes !== 'object') db.votes = {};
    if (data.myVotes && typeof data.myVotes === 'object' && Object.keys(data.myVotes).length > 0) {
      db.votes[user] = data.myVotes;
    } else {
      delete db.votes[user];
    }
  } else {
    db.votes = {};
  }
  syncParticipantCategory();
}
async function adminSave(patch) {
  if (!serverMode) {
    save();
    return true;
  }
  try {
    const res = await apiCall('admin_save', { password: adminPassSession, ...patch });
    applyServerData(res.data);
    return true;
  } catch (err) {
    alert(err.message || 'Не удалось сохранить изменения на сервере');
    return false;
  }
}
function isArrivalCategory(c) {
  return c?.id === 'arrival' || String(c?.name || '').trim().toLowerCase() === 'завоз года';
}
function isShameCategory(c) {
  return c?.id === 'shame' || String(c?.name || '').trim().toLowerCase() === 'позорник года';
}
function isParticipantCategory(c) {
  return c?.id === 'participant' || String(c?.name || '').trim().toLowerCase() === 'участник года';
}
function isKeyCategory(c) {
  return isArrivalCategory(c) || isShameCategory(c) || isParticipantCategory(c);
}
function orderedCategories() {
  const order = [isArrivalCategory, isShameCategory, isParticipantCategory];
  return [...db.categories].sort((a, b) => {
    const ai = order.findIndex(fn => fn(a));
    const bi = order.findIndex(fn => fn(b));
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
  });
}
function syncParticipantCategory() {
  let c = db.categories.find(isParticipantCategory);
  if (!c) {
    c = {
      id: 'participant',
      name: 'Участник года',
      desc: 'Кого из участников больше всего стоит отметить в этом году?',
      negative: false,
      cover: '',
      nominees: []
    };
    db.categories.push(c);
  }
  const old = c.nominees || [];
  c.nominees = db.participants.map((name, i) => {
    const prev = old.find(n => n.owner === name || n.name === name);
    return prev
      ? { ...prev, name, owner: name }
      : {
          id: 'participant_' + i + '_' + name.toLowerCase().replace(/[^a-zа-я0-9]+/gi, '_'),
          name,
          desc: '',
          image: '',
          owner: name
        };
  });
  c.negative = false;
}
function pointsForPlace(c, index) {
  if (isKeyCategory(c)) return 0;
  const base = Math.max(1, c.nominees.length - index);
  return base * (c.negative ? -1 : 1);
}
function formatPoints(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

delete db.secret;
delete db.secretHut;
delete db.secretGlasses;
syncParticipantCategory();
const shameCategory = db.categories.find(isShameCategory);
if (shameCategory && shameCategory.desc === 'Здесь места начисляют штрафные очки.') {
  shameCategory.desc = 'Кому достанется сомнительная честь стать Позорником года?';
}
if (localStorage.getItem(KEY)) save();

function esc(s = '') {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function app() {
  return document.getElementById('app');
}

/* ============================================================
   INLINE SVG ARTWORK (Crystals, Crowns, Stars, Arrows)
   ============================================================ */
function svgCrown(variant = 'king') {
  const file = variant === 'arrival' ? 'crystal-arrival.png' : variant === 'shame' ? 'crystal-shame.png' : 'crystal-king.png';
  return `<img class="nomination-card__icon-img crystal-float" src="assets/${file}" alt="">`;
}

function svgGem() {
  return `<img class="nomination-card__icon-img crystal-spin" src="assets/crystal-gem.png" alt="">`;
}

function svgStar() {
  return `<img class="faq__star" src="assets/crystal-star.png" alt="" aria-hidden="true">`;
}

function svgArrow(dir = 'next') {
  const flip = dir === 'prev' ? ' transform="scale(-1 1) translate(-64 0)"' : '';
  return `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <g${flip}>
      <polygon points="14,10 34,10 52,32 34,54 14,54 32,32" fill="#1C1918" stroke="#6B6561" stroke-width="1.6"/>
      <polygon points="26,15 35,15 47,32 35,49 26,49 38,32" fill="url(#arrGem)" stroke="#FFA863" stroke-width="1"/>
    </g>
    <defs><linearGradient id="arrGem" x1="26" y1="15" x2="47" y2="49" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#FF8C3B"/><stop offset="1" stop-color="#C92B09"/></linearGradient></defs>
  </svg>`;
}

function svgStone() {
  return `<img src="assets/crystal-gem.png" alt="">`;
}

function gemBtn(label, attrs = '', cls = '') {
  return `<button class="button-gem ${cls}" ${attrs}><span class="button-gem__text">${label}</span></button>`;
}

/* ============================================================
   NAVIGATION, HEADER SYNC & REVEALS
   ============================================================ */
function syncHeader() {
  const authBtn = document.getElementById('headerAuthBtn');
  const drawerAuth = document.getElementById('drawerAuthBtn');
  if (authBtn) {
    authBtn.textContent = isAdmin ? 'Админ' : currentUser ? currentUser : 'Войти';
    authBtn.classList.toggle('is-logged', Boolean(currentUser || isAdmin));
  }
  if (drawerAuth) {
    drawerAuth.textContent = isAdmin ? 'Вы: Админ' : currentUser ? `Участник: ${currentUser}` : 'Войти';
  }
}

function closeDrawer() {
  const hdr = document.querySelector('.header');
  const btn = document.getElementById('headerMenuBtn');
  const drawer = document.getElementById('headerDrawer');
  hdr?.classList.remove('is-menu-open');
  drawer?.classList.remove('is-open');
  drawer?.setAttribute('aria-hidden', 'true');
  btn?.setAttribute('aria-expanded', 'false');
}

function toggleDrawer() {
  const hdr = document.querySelector('.header');
  const btn = document.getElementById('headerMenuBtn');
  const drawer = document.getElementById('headerDrawer');
  const open = !drawer?.classList.contains('is-open');
  hdr?.classList.toggle('is-menu-open', open);
  drawer?.classList.toggle('is-open', open);
  drawer?.setAttribute('aria-hidden', String(!open));
  btn?.setAttribute('aria-expanded', String(open));
}

function go(p, anchor = '') {
  closeDrawer();
  page = p;
  async function initApp() {
  render();
  if (location.protocol === 'file:') return;
  try {
    const res = await apiCall('public', currentUser ? { user: currentUser } : null, 'GET');
    if (res?.ok && res.data) {
      serverMode = true;
      applyServerData(res.data, currentUser || '');
      if (page === 'home' || page === 'results') render();
    }
  } catch {
    // Fallback to localStorage on static hosts (GitHub Pages / file://)
    serverMode = false;
  }
}

initApp();
  if (anchor) {
    requestAnimationFrame(() => {
      document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth' });
    });
  } else {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
}

function header(title, sub = '') {
  const target = isAdmin ? 'admin' : 'home';
  const label = isAdmin ? '← В админ-панель' : '← На главную';
  return `<div class="section-head">
    <div>
      <div class="eyebrow">${esc(sub)}</div>
      <h2>${esc(title)}</h2>
    </div>
    <button class="back-link" onclick="go('${target}')">${label}</button>
  </div>`;
}

function observeReveals() {
  revealObserver?.disconnect();
  const els = document.querySelectorAll('[data-reveal]');
  if (!els.length) return;
  if (!('IntersectionObserver' in window)) {
    els.forEach(el => el.classList.add('is-revealed'));
    return;
  }
  revealObserver = new IntersectionObserver(
    entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-revealed');
          revealObserver.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.08, rootMargin: '0px 0px -24px 0px' }
  );
  els.forEach(el => revealObserver.observe(el));
}

/* ============================================================
   LEGENDS SHOWCASE SLIDES (Home Section #about)
   ============================================================ */
const LEGEND_SLIDES = [
  {
    title: 'ОПГ AWARDS 2026',
    desc: 'Ежегодная закрытая премия комьюнити: здесь фиксируются главные привозы, легендарные шутки, музыкальный вкус и герои этого года.',
    variant: 'king'
  },
  {
    title: 'ТРИ ОСОБЫЕ НАГРАДЫ',
    desc: '<span class="legends__accent">Завоз года</span>, <span class="legends__accent">Позорник года</span> и <span class="legends__accent">Участник года</span> выбираются одним точным голосом.',
    variant: 'arrival'
  },
  {
    title: 'РЕЙТИНГ ПО МЕСТАМ',
    desc: 'В дополнительных номинациях ты расставляешь кандидатов с первого места до последнего — внутри каждой номинации формируется топ по очкам.',
    variant: 'shame'
  }
];

function renderLegendSlide(animate = true) {
  const host = document.getElementById('legendsSlide');
  const dots = document.getElementById('legendsDots');
  if (!host) return;
  const s = LEGEND_SLIDES[legendIdx % LEGEND_SLIDES.length];
  host.className = 'legends__slide' + (animate ? ' is-entering' : '');
  host.innerHTML = `
    <div class="legends__emblem">${svgCrown(s.variant)}</div>
    <div class="legends__caption">
      <h2 class="slay-title legends__title">${s.title}</h2>
      <p class="legends__desc">${s.desc}</p>
    </div>`;
  if (dots) {
    dots.innerHTML = LEGEND_SLIDES.map(
      (_, i) => `<button type="button" class="legends__dot ${i === legendIdx ? 'is-active' : ''}" aria-label="Слайд ${i + 1}" onclick="setLegend(${i})"></button>`
    ).join('');
  }
}

function stepLegend(delta) {
  legendIdx = (legendIdx + delta + LEGEND_SLIDES.length) % LEGEND_SLIDES.length;
  renderLegendSlide(true);
}
function setLegend(i) {
  legendIdx = i;
  renderLegendSlide(true);
}

/* ============================================================
   FAQ ACCORDION
   ============================================================ */
function toggleFaq(btn) {
  const item = btn.closest('[data-faq-item]');
  const panel = item?.querySelector('[data-faq-panel]');
  if (!item || !panel) return;
  const isOpen = item.classList.contains('is-open');
  if (isOpen) {
    panel.style.height = panel.scrollHeight + 'px';
    requestAnimationFrame(() => {
      item.classList.remove('is-open');
      btn.setAttribute('aria-expanded', 'false');
      panel.style.height = '0px';
    });
  } else {
    item.classList.add('is-open');
    btn.setAttribute('aria-expanded', 'true');
    panel.style.height = panel.scrollHeight + 'px';
    const onEnd = e => {
      if (e.propertyName === 'height' && item.classList.contains('is-open')) {
        panel.style.height = 'auto';
      }
      panel.removeEventListener('transitionend', onEnd);
    };
    panel.addEventListener('transitionend', onEnd);
  }
}

/* ============================================================
   HOME PAGE
   ============================================================ */
function homePage() {
  const voted = hasUserVoted(currentUser);
  const ordered = orderedCategories();
  const keyCats = ordered.filter(isKeyCategory);
  const regularCats = ordered.filter(c => !isKeyCategory(c));
  const totalVoters = totalVotersCount();
  const totalParticipants = Math.max(1, db.participants.length);
  const pct = Math.round((100 * totalVoters) / totalParticipants);

  const cardHtml = (c, i, featured) => {
    const userHasVoted = !!(currentUser && db.votes[currentUser]?.[c.id]);
    const variant = isArrivalCategory(c) ? 'arrival' : isShameCategory(c) ? 'shame' : 'king';
    const visual = c.cover
      ? `<img class="nomination-card__cover" src="${esc(c.cover)}" alt="${esc(c.name)}">`
      : featured
        ? svgCrown(variant)
        : svgGem(i);
    const btnCls = featured ? '' : 'button-gem--stone';
    const tag = featured ? 'Ключевая награда' : c.negative ? 'Штрафная номинация' : 'Рейтинговая номинация';
    const btnText = userHasVoted ? 'Изменить выбор' : 'Голосовать';
    const statusText = userHasVoted ? 'Выбор сохранён ✓' : `${c.nominees.length} номинантов`;
    return `
      <article class="nomination-card ${featured ? 'nomination-card--featured' : ''} ${userHasVoted ? 'is-voted' : ''}" data-reveal="${(i % 3) + 1}">
        <div class="nomination-card__visual">${visual}</div>
        <div class="nomination-card__tag">${tag}</div>
        <h3 class="slay-title nomination-card__title">${esc(c.name)}</h3>
        <p class="nomination-card__desc">${esc(c.desc || '')}</p>
        <div class="nomination-card__status">${statusText}</div>
        ${gemBtn(btnText, `${db.status !== 'open' ? 'disabled' : ''} onclick="openCategory('${c.id}')"`, btnCls)}
      </article>`;
  };

  const embers = [12, 22, 34, 46, 55, 67, 78, 88]
    .map(
      (left, idx) =>
        `<span class="hero__ember" style="left:${left}%;--ember-dur:${4.2 + (idx % 3) * 1.1}s;--ember-delay:${idx * 0.55}s;--ember-dx:${idx % 2 ? 18 : -16}px"></span>`
    )
    .join('');

  const faqs = [
    {
      q: 'Как проходит голосование на ОПГ Awards?',
      a: [
        'Сначала выбери своё имя через кнопку «Войти», затем открой любую номинацию и расставь участников или выбери победителя.',
        'Все ответы сохраняются автоматически в этом браузере — к ним можно вернуться и изменить выбор, пока голосование открыто.'
      ]
    },
    {
      q: 'В чём разница между ключевыми и рейтинговыми номинациями?',
      a: [
        'Три главные награды («Завоз года», «Позорник года», «Участник года») — это отдельные звания с выбором одного победителя.',
        'В остальных номинациях используется рейтинг по местам: первое место даёт максимум баллов, а последнее — 1 балл (в штрафных баллы вычитаются).'
      ]
    },
    {
      q: 'Когда откроются итоги премии?',
      a: [
        'Итоги по всем номинациям — победители главных наград и рейтинговые таблицы с очками в дополнительных номинациях — откроются сразу после завершения голосования администратором.'
      ]
    }
  ];

  const shards = [
    { src: 'crystal-gem.png', left: '14%', top: '26%', size: 46, dur: 9.5, delay: 0, dx: 14, dy: -22, op: 0.55 },
    { src: 'crystal-star.png', left: '82%', top: '22%', size: 40, dur: 11, delay: 1.2, dx: -16, dy: -18, op: 0.5 },
    { src: 'crystal-gem.png', left: '22%', top: '58%', size: 34, dur: 8.2, delay: 0.7, dx: 12, dy: -26, op: 0.42 },
    { src: 'crystal-star.png', left: '76%', top: '56%', size: 38, dur: 10.4, delay: 2.1, dx: -14, dy: -24, op: 0.48 }
  ]
    .map(
      s =>
        `<img class="hero__shard" src="assets/${s.src}" alt="" style="left:${s.left};top:${s.top};--shard-size:${s.size}px;--shard-dur:${s.dur}s;--shard-delay:${s.delay}s;--shard-dx:${s.dx}px;--shard-dy:${s.dy}px;--shard-op:${s.op}">`
    )
    .join('');

  app().innerHTML = `
    <section class="hero" aria-label="Главный экран">
      <div class="hero__media" aria-hidden="true">
        <img class="hero__bg-img" src="assets/hero-bg.jpg" alt="">
        <div class="hero__aura-ring"></div>
        <div class="hero__scrim"></div>
        ${shards}
        <div class="hero__embers">${embers}</div>
      </div>
      <div class="hero__content">
        <div class="hero__brand-mark" data-reveal>ОПГ · CEREMONY</div>
        <h1 class="hero__title" data-reveal>Главная премия<br>нашего ОПГ</h1>
        <p class="hero__date" data-reveal="2">2026</p>
        <p class="hero__subtitle" data-reveal="2">Подводим итоги года, вспоминаем легендарные моменты и выбираем тех, кто войдёт в историю.</p>
        <div class="hero__actions" data-reveal="3">
          ${gemBtn(currentUser ? 'Сменить участника' : 'Войти и голосовать', 'onclick="go(\'login\')"')}
          ${gemBtn('Итоги премии', 'onclick="go(\'results\')"', 'button-gem--stone')}
        </div>
      </div>
    </section>

    <hr class="slay-divider">

    <section class="legends" id="about" aria-label="О премии">
      <div class="legends__decor" aria-hidden="true">
        <div class="legends__stone legends__stone--left" data-parallax-item data-speed="0.08">${svgStone()}</div>
        <div class="legends__stone legends__stone--right" data-parallax-item data-speed="-0.08">${svgStone()}</div>
      </div>
      <div class="legends__inner">
        <button type="button" class="slider-arrow" aria-label="Предыдущий слайд" onclick="stepLegend(-1)">${svgArrow('prev')}</button>
        <div class="legends__stage">
          <div class="legends__glow"></div>
          <div id="legendsSlide"></div>
          <div class="legends__dots" id="legendsDots"></div>
        </div>
        <button type="button" class="slider-arrow" aria-label="Следующий слайд" onclick="stepLegend(1)">${svgArrow('next')}</button>
      </div>
    </section>

    <hr class="slay-divider">

    <section class="nominations-vote" id="nominations" aria-label="Номинации">
      <div class="nominations-vote__intro" data-reveal>
        <h2 class="slay-title nominations-vote__heading">Номинации 2026</h2>
        <p class="nominations-vote__lead">Выбери достойнейших в каждой категории — твой голос решает судьбу наград</p>
        <span class="status-badge ${db.status === 'open' ? '' : 'is-closed'}">
          <span class="status-badge__dot"></span>
          ${db.status === 'open' ? 'Голосование открыто' : 'Голосование завершено'}
        </span>
      </div>

      ${
        keyCats.length
          ? `<div class="nominations-group-label" data-reveal>Главные награды</div>
             <div class="nominations-grid">${keyCats.map((c, i) => cardHtml(c, i, true)).join('')}</div>`
          : ''
      }

      ${
        regularCats.length
          ? `<div class="nominations-group-label" data-reveal>Рейтинговые номинации</div>
             <div class="nominations-grid nominations-grid--regular">${regularCats.map((c, i) => cardHtml(c, i, false)).join('')}</div>`
          : ''
      }
    </section>

    <hr class="slay-divider">

    <section class="golden-ticket" aria-label="Статус голосования">
      <div class="slay-frame golden-ticket__card" data-reveal>
        <div class="golden-ticket__emblem">${svgCrown('king')}</div>
        <h2 class="slay-title golden-ticket__title">${currentUser ? esc(currentUser) : 'Твой статус'}</h2>
        <p class="golden-ticket__text">
          ${
            currentUser
              ? voted
                ? 'Твои голоса сохранены в системе. Ты можешь отредактировать выбор в любой номинации, пока голосование открыто.'
                : 'Ты вошёл в систему, но ещё не проголосовал ни в одной номинации. Открой карточки выше!'
              : 'Выбери своё имя участника, чтобы открыть голосование по всем номинациям.'
          }
        </p>
        <div class="golden-ticket__stats">
          <div class="digit-counter">
            <span class="digit-counter__glyph">${totalVoters}</span>
            <span class="digit-counter__label">из ${db.participants.length} проголосовало</span>
          </div>
          <span class="pill">${voted ? 'Голос сохранён' : 'Ожидает голоса'}</span>
        </div>
        <div class="progress"><i style="width:${pct}%"></i></div>
        <div class="hero__actions">
          ${gemBtn(currentUser ? 'Перейти к итогам' : 'Выбрать участника', currentUser ? 'onclick="go(\'results\')"' : 'onclick="go(\'login\')"', 'button-gem--sm')}
          ${gemBtn('Админ-панель', 'onclick="go(\'login\');showLoginTab(\'admin\')"', 'button-gem--stone button-gem--sm')}
        </div>
      </div>
    </section>

    <section class="faq" id="faq" aria-label="Вопрос-ответ">
      <h2 class="slay-title faq__title" data-reveal>Вопрос-ответ</h2>
      <div class="faq__list">
        ${faqs
          .map(
            (f, i) => `
          <div class="faq__item ${i === 0 ? 'is-open' : ''}" data-faq-item>
            <h3 class="faq__question-heading">
              <button class="faq__question" type="button" aria-expanded="${i === 0 ? 'true' : 'false'}" onclick="toggleFaq(this)">
                <span class="faq__question-text">${f.q}</span>
                ${svgStar()}
              </button>
            </h3>
            <div class="faq__panel" data-faq-panel style="height:${i === 0 ? 'auto' : '0px'}">
              <div class="faq__answer">${f.a.map(p => `<p>${p}</p>`).join('')}</div>
            </div>
          </div>`
          )
          .join('')}
      </div>
    </section>

    <footer class="footer">
      <a class="footer__brand" href="#" onclick="event.preventDefault();go('home')">
        <span class="footer__mark">ОПГ AWARDS</span>
      </a>
      <h2 class="slay-title footer__title">Легенды года · 2026</h2>
      <nav class="footer__nav" aria-label="Навигация в подвале">
        <a href="#about" class="footer__nav-link">О премии</a>
        <a href="#nominations" class="footer__nav-link">Номинации</a>
        <a href="#faq" class="footer__nav-link">Вопрос-ответ</a>
        <button type="button" class="footer__nav-link" onclick="go('results')">Итоги</button>
        <button type="button" class="footer__nav-link" onclick="go('login')">Вход</button>
      </nav>
      <div class="footer__meta">
        <span>Задизайнерено <a class="footer__credit" href="https://vladisland.ru/" target="_blank" rel="noopener noreferrer">"VLADISLAND.STUDIO"</a></span>
      </div>
    </footer>
  `;

  renderLegendSlide(false);
  observeReveals();
}

/* ============================================================
   LOGIN PAGE
   ============================================================ */
function loginPage() {
  app().innerHTML = `
    <div class="view-wrap page-enter">
      <div class="slay-frame auth">
        <div class="eyebrow auth__eyebrow">Добро пожаловать</div>
        <h1>Кто ты сегодня?</h1>
        <p class="muted">Выбери режим входа в систему премии.</p>
        <div class="tabs">
          <button id="ptab" class="slay-btn button-gem--sm" onclick="showLoginTab('participant')"><span class="button-gem__text">Участник</span></button>
          <button id="atab" class="slay-btn secondary button-gem--sm" onclick="showLoginTab('admin')"><span class="button-gem__text">Админ</span></button>
        </div>
        <div id="loginForm"></div>
        <div style="margin-top:22px">
          <button class="back-link" onclick="go('home')">← На главную</button>
        </div>
      </div>
    </div>`;
  showLoginTab('participant');
}

function showLoginTab(mode) {
  const pt = document.getElementById('ptab');
  const at = document.getElementById('atab');
  if (!pt || !at) return;
  pt.className = 'slay-btn button-gem--sm' + (mode === 'participant' ? '' : ' secondary');
  at.className = 'slay-btn button-gem--sm' + (mode === 'admin' ? '' : ' secondary');
  document.getElementById('loginForm').innerHTML =
    mode === 'participant'
      ? `<div class="field"><label>Твоё имя</label><select id="who">${db.participants.map(n => `<option ${currentUser === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div>
         ${gemBtn('Продолжить →', 'onclick="participantLogin()" style="width:100%;margin-top:6px"')}`
      : `<div class="field"><label>Пароль администратора</label><input id="adminPass" type="password" placeholder="Введи пароль" onkeydown="if(event.key==='Enter')adminLogin()"></div>
         ${gemBtn('Войти в админку →', 'onclick="adminLogin()" style="width:100%;margin-top:6px"')}
         <p class="tiny" style="margin-top:14px">${serverMode ? 'Подключено к серверу: все настройки и голоса сохраняются на хостинге.' : 'Локальный режим без сервера: данные хранятся в этом браузере.'}</p>`;
}

async function participantLogin() {
  currentUser = document.getElementById('who').value;
  isAdmin = false;
  if (serverMode) {
    try {
      const res = await apiCall('public', { user: currentUser }, 'GET');
      applyServerData(res.data, currentUser);
    } catch {}
  }
  go('home');
}

async function adminLogin() {
  const input = document.getElementById('adminPass');
  const pass = input.value;
  if (serverMode) {
    try {
      const res = await apiCall('admin_login', { password: pass });
      adminPassSession = pass;
      isAdmin = true;
      currentUser = null;
      applyServerData(res.data);
      go('admin');
      return;
    } catch {
      input.classList.remove('is-invalid');
      void input.offsetWidth;
      input.classList.add('is-invalid');
      return alert('Неверный пароль');
    }
  }
  if (pass !== db.adminPassword) {
    input.classList.remove('is-invalid');
    void input.offsetWidth;
    input.classList.add('is-invalid');
    return alert('Неверный пароль');
  }
  isAdmin = true;
  currentUser = null;
  go('admin');
}

/* ============================================================
   CATEGORY VOTING PAGE
   ============================================================ */
function openCategory(id) {
  if (!currentUser) {
    go('login');
    return;
  }
  activeCat = id;
  const c = db.categories.find(x => x.id === id);
  const saved = (db.votes[currentUser]?.[id] || []).filter(x => c.nominees.some(n => n.id === x));
  if (isKeyCategory(c)) {
    ranking = saved.slice(0, 1);
  } else {
    ranking = saved;
    c.nominees.forEach(n => {
      if (!ranking.includes(n.id)) ranking.push(n.id);
    });
  }
  go('category');
}

function categoryPage() {
  const c = db.categories.find(x => x.id === activeCat);
  if (!c) {
    go('home');
    return;
  }
  const special = isKeyCategory(c);
  const variant = isArrivalCategory(c) ? 'arrival' : isShameCategory(c) ? 'shame' : 'king';
  const intro = special
    ? 'Это отдельная ключевая награда. Выбери одного участника.'
    : 'Расставь номинантов от первого места до последнего. Каждый номинант получит очки согласно месту.';

  app().innerHTML = `
    <div class="view-wrap page-enter">
      ${header(c.name, 'Номинация')}
      <div class="slay-frame vote-nom-header">
        <div>
          <p class="vote-nom-header__lead">${esc(c.desc || '')}</p>
          <div class="notice" style="margin-top:14px;margin-bottom:0">${intro} · <b>${c.nominees.length}</b> номинантов.</div>
        </div>
        <div class="vote-nom-header__icon">${c.cover ? `<img src="${esc(c.cover)}" alt="">` : special ? svgCrown(variant) : svgGem(0)}</div>
      </div>

      <div class="panel">
        <div id="rankingList" class="${special ? 'streamer-pick-grid' : 'ranking-grid'}">
          ${special ? c.nominees.map(n => specialNomineeHtml(n)).join('') : ranking.map((id, i) => rankHtml(c, id, i)).join('')}
        </div>
        <div class="actions">
          ${gemBtn('Сохранить выбор', 'id="saveVoteBtn" onclick="saveCategory()"')}
          ${gemBtn('Отмена', 'onclick="go(\'home\')"', 'button-gem--stone')}
        </div>
      </div>
    </div>`;
}

function specialNomineeHtml(n) {
  const selected = ranking[0] === n.id;
  return `
    <label class="streamer-pick-card special-vote-option ${selected ? 'selected' : ''}" data-nom-id="${esc(n.id)}">
      <input type="radio" name="specialVote" value="${esc(n.id)}" ${selected ? 'checked' : ''} onchange="selectSpecial('${n.id}')">
      <div class="streamer-pick-card__visual">
        ${n.image ? `<img class="streamer-pick-card__photo" src="${esc(n.image)}" alt="${esc(n.name)}">` : svgCrown('king')}
        <div class="streamer-pick-card__fade"></div>
      </div>
      <div class="streamer-pick-card__body">
        <div class="streamer-pick-card__name">${esc(n.name)}</div>
        <div class="streamer-pick-card__desc">${esc(n.desc || 'Номинант премии')}</div>
        <span class="button-gem streamer-pick-card__cta ${selected ? 'button-gem--selected' : 'button-gem--stone'}">
          <span class="button-gem__text">${selected ? 'Выбрано ✓' : 'Выбрать'}</span>
        </span>
      </div>
    </label>`;
}

function selectSpecial(id) {
  ranking = [id];
  document.querySelectorAll('#rankingList .special-vote-option').forEach(el => {
    const isSel = el.dataset.nomId === id;
    el.classList.toggle('selected', isSel);
    const radio = el.querySelector('input[type="radio"]');
    if (radio) radio.checked = isSel;
    const cta = el.querySelector('.streamer-pick-card__cta');
    if (cta) {
      cta.classList.toggle('button-gem--selected', isSel);
      cta.classList.toggle('button-gem--stone', !isSel);
      const txt = cta.querySelector('.button-gem__text');
      if (txt) txt.textContent = isSel ? 'Выбрано ✓' : 'Выбрать';
    }
  });
}

function rankHtml(c, id, i, moved = false) {
  const n = c.nominees.find(x => x.id === id);
  if (!n) return '';
  return `
    <div class="rank-item ${moved ? 'is-moved' : ''}">
      <div class="rank-top">
        <div class="rank-num">${String(i + 1).padStart(2, '0')}</div>
        <div class="move">
          <button type="button" class="move-btn" aria-label="Выше" onclick="moveRank(${i},-1)" ${i === 0 ? 'disabled' : ''}>↑</button>
          <button type="button" class="move-btn" aria-label="Ниже" onclick="moveRank(${i},1)" ${i === ranking.length - 1 ? 'disabled' : ''}>↓</button>
        </div>
      </div>
      <div class="rank-img-wrap">
        ${n.image ? `<img class="rank-img" src="${esc(n.image)}" alt="${esc(n.name)}">` : svgGem(i)}
      </div>
      <div class="rank-info">
        <b>${esc(n.name)}</b>
        <small>${esc(n.desc || '')}</small>
      </div>
    </div>`;
}

function moveRank(i, d) {
  const j = i + d;
  if (j < 0 || j >= ranking.length) return;
  [ranking[i], ranking[j]] = [ranking[j], ranking[i]];
  const c = db.categories.find(x => x.id === activeCat);
  const list = document.getElementById('rankingList');
  if (c && list) {
    list.innerHTML = ranking.map((id, idx) => rankHtml(c, id, idx, idx === j)).join('');
  } else {
    categoryPage();
  }
}

async function saveCategory() {
  if (db.status !== 'open') return alert('Голосование закрыто');
  if (serverMode) {
    const btn = document.getElementById('saveVoteBtn');
    const txt = btn?.querySelector('.button-gem__text');
    if (btn) btn.disabled = true;
    if (txt) txt.textContent = 'Сохранение...';
    try {
      const res = await apiCall('vote', { user: currentUser, categoryId: activeCat, ranking: [...ranking] });
      applyServerData(res.data, currentUser);
      go('home');
    } catch (err) {
      if (btn) btn.disabled = false;
      if (txt) txt.textContent = 'Сохранить выбор';
      alert(err.message || 'Не удалось сохранить голос');
    }
    return;
  }
  db.votes[currentUser] ??= {};
  db.votes[currentUser][activeCat] = [...ranking];
  save();
  go('home');
}

function donePage() {
  app().innerHTML = `
    <div class="view-wrap page-enter">
      <div class="slay-frame auth">
        <div style="width:92px;height:92px;margin:0 auto 14px">${svgCrown('king')}</div>
        <h1>Ваш выбор сделан!</h1>
        <p class="muted" style="margin-bottom:24px">Спасибо за участие в ОПГ Awards 2026.</p>
        <div class="actions" style="justify-content:center">
          ${gemBtn('На главную', 'onclick="go(\'home\')"')}
          ${gemBtn('Изменить выбор', 'onclick="go(\'login\')"', 'button-gem--stone')}
        </div>
      </div>
    </div>`;
}

/* ============================================================
   ADMIN & EDITOR
   ============================================================ */
function adminPage() {
  if (!isAdmin) {
    go('login');
    return;
  }
  const count = totalVotersCount();
  const hasLocalDraft = !!localStorage.getItem(KEY);
  app().innerHTML = `
    <div class="view-wrap page-enter">
      ${header('Панель администратора', 'Закулисье премии')}
      <div class="notice">${serverMode ? 'Сервер подключён: участники голосуют со своих устройств, все голоса и настройки сохраняются на хостинге.' : 'Локальный режим: сервер api.php недоступен, данные сохраняются только в этом браузере.'}</div>
      <div class="stat-grid">
        <div class="stat"><strong>${db.participants.length}</strong><span>Участников в списке</span></div>
        <div class="stat"><strong>${db.categories.length}</strong><span>Номинаций</span></div>
        <div class="stat"><strong>${count}</strong><span>Проголосовало</span></div>
        <div class="stat"><strong>${db.status === 'open' ? 'Открыто' : 'Закрыто'}</strong><span>Статус голосования</span></div>
      </div>

      <div class="panel">
        <div class="row between" style="margin-bottom:14px">
          <h3 style="margin:0">Кто уже проголосовал</h3>
          <span class="pill">Без результатов</span>
        </div>
        <div class="grid">
          ${db.participants
            .map(
              n => `
            <div class="rank-item rank-item--row">
              <div class="rank-img--mini">${hasUserVoted(n) ? '✓' : '…'}</div>
              <div class="rank-info">
                <b>${esc(n)}</b>
                <small>${hasUserVoted(n) ? 'Голос сохранён' : 'Ещё не голосовал'}</small>
              </div>
            </div>`
            )
            .join('')}
        </div>
        <div class="notice" style="margin-top:16px;margin-bottom:0">Админка показывает только факт голосования и имена. Промежуточные баллы скрыты до предпросмотра или завершения голосования.</div>
      </div>

      <div class="panel">
        <h3>Участники</h3>
        <p class="tiny" style="margin-bottom:10px">По одному имени на строку. Не меняй имена после начала голосования без сброса тестовых голосов.</p>
        <div class="field"><textarea id="participants">${esc(db.participants.join('\n'))}</textarea></div>
        ${gemBtn('Сохранить список', 'onclick="saveParticipants()"', 'button-gem--stone button-gem--sm')}
      </div>

      <div class="panel">
        <div class="row between" style="margin-bottom:14px">
          <h3 style="margin:0">Номинации</h3>
          ${gemBtn('＋ Добавить', 'onclick="addCategory()"', 'button-gem--sm')}
        </div>
        <div class="stack">
          ${orderedCategories()
            .map(
              c => `
            <div class="rank-item rank-item--row">
              <div class="rank-info">
                <b>${esc(c.name)}</b>
                <small>${c.nominees.length} номинантов · ${isKeyCategory(c) ? 'отдельная награда' : c.negative ? 'штрафная' : 'обычная'}</small>
              </div>
              <div class="row">
                ${gemBtn('Редактировать', `onclick="editCategory('${c.id}')"`, 'button-gem--stone button-gem--sm')}
                ${gemBtn('×', `${isKeyCategory(c) ? 'disabled' : ''} onclick="deleteCategory('${c.id}')" style="min-width:48px;padding:0 14px"`, 'button-gem--danger button-gem--sm')}
              </div>
            </div>`
            )
            .join('')}
        </div>
      </div>

      <div class="panel">
        <h3>Управление премией</h3>
        <div class="row">
          ${gemBtn(db.status === 'open' ? 'Завершить голосование' : 'Открыть голосование', 'onclick="toggleClose()"', 'button-gem--sm')}
          ${gemBtn('Сбросить все голоса', 'onclick="resetVotes()"', 'button-gem--danger button-gem--sm')}
          ${gemBtn('Предпросмотр результатов', 'onclick="go(\'results\')"', 'button-gem--stone button-gem--sm')}
        </div>
        <p class="tiny" style="margin-top:12px">Сброс необратим. После завершения голосования итоги увидят все участники.</p>
      </div>

      <div class="panel">
        <h3>Перенос данных и бэкап (JSON)</h3>
        <p class="tiny" style="margin-bottom:12px">Если номинации заполнялись заранее в браузере, их можно скачать в JSON-файл или одним нажатием загрузить на сервер.</p>
        <div class="row">
          ${gemBtn('Скачать базу (JSON)', 'onclick="exportDbJson()"', 'button-gem--stone button-gem--sm')}
          ${serverMode && hasLocalDraft ? gemBtn('Перенести из этого браузера на сервер', 'onclick="importFromLocalStorage()"', 'button-gem--sm') : ''}
        </div>
        ${
          serverMode
            ? `<div class="field" style="margin-top:14px">
                 <label>Загрузить базу из JSON-файла на сервер</label>
                 <input type="file" accept=".json,application/json" onchange="importDbFile(this)">
               </div>`
            : ''
        }
      </div>

      <div class="panel">
        <h3>Пароль админа</h3>
        <div class="field"><input id="newPass" type="password" placeholder="Новый пароль"></div>
        ${gemBtn('Изменить пароль', 'onclick="changePass()"', 'button-gem--stone button-gem--sm')}
      </div>

      <div class="actions">
        ${gemBtn('Выйти из админки', 'onclick="isAdmin=false;adminPassSession=\'\';go(\'home\')"', 'button-gem--stone')}
      </div>
    </div>`;
}

async function saveParticipants() {
  const arr = document
    .getElementById('participants')
    .value.split('\n')
    .map(x => x.trim())
    .filter(Boolean);
  if (!arr.length) return alert('Добавь хотя бы одного участника');
  db.participants = arr;
  syncParticipantCategory();
  await adminSave({ participants: db.participants, categories: db.categories });
  adminPage();
}
async function addCategory() {
  const c = { id: 'cat' + Date.now(), name: 'Новая номинация', desc: 'Описание номинации', negative: false, cover: '', nominees: [] };
  db.categories.push(c);
  activeCat = c.id;
  await adminSave({ categories: db.categories });
  go('editor');
}
function editCategory(id) {
  activeCat = id;
  go('editor');
}

function categoryEditorPage() {
  const c = db.categories.find(x => x.id === activeCat);
  if (!c) {
    go('admin');
    return;
  }
  app().innerHTML = `
    <div class="view-wrap page-enter">
      <div class="section-head">
        <div>
          <div class="eyebrow">Редактор содержимого</div>
          <h2>Настройка номинации</h2>
        </div>
        <button class="back-link" onclick="saveEditorAndBack()">← В админ-панель</button>
      </div>

      <div class="editor-layout">
        <section class="panel editor-form">
          <h3>Карточка номинации</h3>
          <div class="field">
            <label>Название</label>
            <input value="${esc(c.name)}" ${isKeyCategory(c) ? 'disabled' : ''} oninput="updateCategoryField('name',this.value)">
          </div>
          <div class="field">
            <label>Описание</label>
            <textarea oninput="updateCategoryField('desc',this.value)">${esc(c.desc || '')}</textarea>
          </div>
          ${
            isKeyCategory(c)
              ? ''
              : `<label class="checkline"><input type="checkbox" ${c.negative ? 'checked' : ''} onchange="updateCategoryField('negative',this.checked)"> Штрафная номинация (очки вычитаются)</label>`
          }
          <div class="field">
            <label>Обложка номинации</label>
            <input type="file" accept="image/*" onchange="uploadCategoryCover(this)">
            <span class="tiny">Изображение автоматически уменьшится и впишется в рамку.</span>
          </div>
          ${
            c.cover
              ? `<div class="upload-preview cover-preview">
                   <img src="${c.cover}" alt="">
                   ${gemBtn('Убрать изображение', 'onclick="removeCategoryCover()"', 'button-gem--danger button-gem--sm')}
                 </div>`
              : ''
          }
        </section>

        <section class="panel editor-form">
          ${
            isParticipantCategory(c)
              ? `<h3>Фотографии участников</h3>
                 <p class="tiny" style="margin-bottom:14px">Список участников формируется автоматически. Здесь можно отдельно загрузить или убрать фотографию каждого участника именно для номинации «Участник года».</p>
                 <div class="nominee-editor-list">
                   ${c.nominees
                     .map(
                       (n, i) => `
                     <article class="nominee-editor">
                       <div class="row between"><b>${esc(n.name)}</b><span class="pill">Участник ${i + 1}</span></div>
                       <div class="field">
                         <label>Фотография участника</label>
                         <input type="file" accept="image/*" onchange="uploadNomineeImage('${n.id}',this)">
                         <span class="tiny">Изображение автоматически уменьшится перед сохранением.</span>
                       </div>
                       ${
                         n.image
                           ? `<div class="upload-preview nominee-preview">
                                <img src="${n.image}" alt="">
                                ${gemBtn('Убрать фотографию', `onclick="removeNomineeImage('${n.id}')"`, 'button-gem--danger button-gem--sm')}
                              </div>`
                           : `<div class="image-placeholder">Фотография ещё не добавлена</div>`
                       }
                     </article>`
                     )
                     .join('')}
                 </div>`
              : `<div class="row between" style="margin-bottom:14px">
                   <h3 style="margin:0">Номинанты</h3>
                   ${gemBtn('＋ Добавить номинанта', 'onclick="addNominee()"', 'button-gem--sm')}
                 </div>
                 <div class="nominee-editor-list">
                   ${c.nominees
                     .map(
                       (n, i) => `
                     <article class="nominee-editor">
                       <div class="row between">
                         <b>Номинант ${i + 1}</b>
                         ${gemBtn('Удалить', `onclick="removeNominee('${n.id}')"`, 'button-gem--danger button-gem--sm')}
                       </div>
                       <div class="field">
                         <label>Название / имя номинанта</label>
                         <input value="${esc(n.name)}" oninput="updateNominee('${n.id}','name',this.value)">
                       </div>
                       <div class="field">
                         <label>Описание / контекст</label>
                         <textarea oninput="updateNominee('${n.id}','desc',this.value)">${esc(n.desc || '')}</textarea>
                       </div>
                       <div class="field">
                         <label>Картинка с компьютера</label>
                         <input type="file" accept="image/*" onchange="uploadNomineeImage('${n.id}',this)">
                       </div>
                       ${
                         n.image
                           ? `<div class="upload-preview nominee-preview">
                                <img src="${n.image}" alt="">
                                ${gemBtn('Убрать картинку', `onclick="removeNomineeImage('${n.id}')"`, 'button-gem--danger button-gem--sm')}
                              </div>`
                           : `<div class="image-placeholder">Здесь будет предпросмотр изображения</div>`
                       }
                     </article>`
                     )
                     .join('') || '<p class="tiny">Пока нет номинантов. Добавь первого.</p>'}
                 </div>`
          }
        </section>
      </div>

      <section class="panel live-preview-panel">
        <div class="eyebrow">Предпросмотр</div>
        <h3>Так номинация выглядит на главной</h3>
        <div id="editorLivePreview">${categoryPreviewHtml(c)}</div>
      </section>

      <div class="editor-sticky-actions">
        <span class="tiny">${serverMode ? 'Нажми «Сохранить», чтобы записать изменения на сервер.' : 'Изменения сохраняются в этом браузере.'}</span>
        ${gemBtn('Сохранить и вернуться в админку', 'id="saveEditorBtn" onclick="saveEditorAndBack()"', 'button-gem--sm')}
      </div>
    </div>`;
}

function categoryPreviewHtml(c) {
  return `
    <article class="nomination-card" style="max-width:360px">
      <div class="nomination-card__visual">${c.cover ? `<img class="nomination-card__cover" src="${c.cover}" alt="">` : svgGem(0)}</div>
      <h3 class="slay-title nomination-card__title">${esc(c.name || 'Название номинации')}</h3>
      <p class="nomination-card__desc">${esc(c.desc || 'Описание номинации')}</p>
      ${gemBtn('Голосовать', 'disabled', 'button-gem--stone button-gem--sm')}
    </article>
    <div class="preview-nominees">
      ${c.nominees
        .map(
          n => `
        <div class="rank-item rank-item--row">
          ${n.image ? `<img class="rank-img--mini" src="${n.image}" alt="">` : '<div class="rank-img--mini">✦</div>'}
          <div class="rank-info"><b>${esc(n.name)}</b><small>${esc(n.desc || '')}</small></div>
        </div>`
        )
        .join('')}
    </div>`;
}

function updateEditorPreview() {
  const c = db.categories.find(x => x.id === activeCat);
  const el = document.getElementById('editorLivePreview');
  if (c && el) el.innerHTML = categoryPreviewHtml(c);
}
function updateCategoryField(field, value) {
  const c = db.categories.find(x => x.id === activeCat);
  if (c) {
    if (isKeyCategory(c) && (field === 'name' || field === 'negative')) return;
    c[field] = value;
    save();
    updateEditorPreview();
  }
}
function updateNominee(id, field, value) {
  const c = db.categories.find(x => x.id === activeCat);
  const n = c?.nominees.find(x => x.id === id);
  if (n) {
    n[field] = value;
    save();
    updateEditorPreview();
  }
}
function addNominee() {
  const c = db.categories.find(x => x.id === activeCat);
  if (isParticipantCategory(c)) return alert('Список участников формируется автоматически в настройках участников.');
  c.nominees.push({ id: 'nom' + Date.now(), name: 'Новый номинант', desc: '', image: '', owner: '' });
  save();
  categoryEditorPage();
}
function removeNominee(id) {
  const c = db.categories.find(x => x.id === activeCat);
  if (isParticipantCategory(c)) return alert('Нельзя удалить участника из этой номинации отдельно от списка участников.');
  c.nominees = c.nominees.filter(n => n.id !== id);
  Object.values(db.votes).forEach(v => {
    if (v[c.id]) v[c.id] = v[c.id].filter(x => x !== id);
  });
  save();
  categoryEditorPage();
}
async function saveEditorAndBack() {
  const btn = document.getElementById('saveEditorBtn');
  const txt = btn?.querySelector('.button-gem__text');
  if (btn) btn.disabled = true;
  if (txt) txt.textContent = 'Сохранение...';
  const ok = await adminSave({ categories: db.categories });
  if (ok) go('admin');
  else {
    if (btn) btn.disabled = false;
    if (txt) txt.textContent = 'Сохранить и вернуться в админку';
  }
}
function compressImage(file, callback) {
  if (!file || !file.type.startsWith('image/')) return alert('Выбери файл изображения');
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const max = 1200;
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      callback(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => alert('Не удалось прочитать изображение');
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}
function uploadCategoryCover(input) {
  compressImage(input.files[0], data => {
    updateCategoryField('cover', data);
    categoryEditorPage();
  });
}
function removeCategoryCover() {
  updateCategoryField('cover', '');
  categoryEditorPage();
}
function uploadNomineeImage(id, input) {
  compressImage(input.files[0], data => {
    updateNominee(id, 'image', data);
    categoryEditorPage();
  });
}
function removeNomineeImage(id) {
  updateNominee(id, 'image', '');
  categoryEditorPage();
}
async function deleteCategory(id) {
  const target = db.categories.find(c => c.id === id);
  if (isKeyCategory(target)) return alert('Это одна из трёх ключевых номинаций — её нельзя удалить.');
  if (!confirm('Удалить номинацию?')) return;
  db.categories = db.categories.filter(c => c.id !== id);
  Object.values(db.votes).forEach(v => delete v[id]);
  await adminSave({ categories: db.categories });
  adminPage();
}
async function toggleClose() {
  db.status = db.status === 'open' ? 'closed' : 'open';
  await adminSave({ status: db.status });
  adminPage();
}
async function resetVotes() {
  if (!confirm('Точно удалить все голоса?')) return;
  db.votes = {};
  votedNames = [];
  await adminSave({ resetVotes: true });
  adminPage();
}
async function changePass() {
  const p = document.getElementById('newPass').value;
  if (!p) return alert('Введи пароль');
  if (serverMode) {
    const ok = await adminSave({ newPassword: p });
    if (ok) {
      adminPassSession = p;
      alert('Пароль обновлён на сервере');
    }
    adminPage();
    return;
  }
  db.adminPassword = p;
  save();
  alert('Пароль изменён только в этом браузере');
  adminPage();
}
function exportDbJson() {
  const payload = { ...db };
  if (serverMode) delete payload.adminPassword;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'opg-awards-backup.json';
  a.click();
  URL.revokeObjectURL(a.href);
}
async function importPayloadToServer(parsed) {
  if (!parsed || !Array.isArray(parsed.categories) || !Array.isArray(parsed.participants)) {
    return alert('Некорректный формат базы данных');
  }
  try {
    const res = await apiCall('admin_import', { password: adminPassSession, db: parsed });
    applyServerData(res.data);
    alert('База успешно загружена на сервер!');
    adminPage();
  } catch (err) {
    alert(err.message || 'Не удалось загрузить базу на сервер');
  }
}
async function importFromLocalStorage() {
  if (!confirm('Перенести номинации и участников из памяти этого браузера на сервер? Текущая база на сервере будет заменена.')) return;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return alert('В памяти этого браузера нет сохранённых данных');
    await importPayloadToServer(JSON.parse(raw));
  } catch {
    alert('Не удалось прочитать данные из localStorage');
  }
}
function importDbFile(input) {
  const file = input.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const parsed = JSON.parse(reader.result);
      if (!confirm('Заменить текущую базу на сервере данными из файла?')) return;
      await importPayloadToServer(parsed);
    } catch {
      alert('Файл не является корректным JSON');
    }
  };
  reader.readAsText(file);
}

/* ============================================================
   RESULTS PAGE
   ============================================================ */
function resultsPage() {
  if (db.status !== 'closed' && !isAdmin) {
    app().innerHTML = `
      <div class="view-wrap page-enter">
        <div class="slay-frame auth">
          <div class="eyebrow auth__eyebrow">Результаты</div>
          <h1>Пока рано</h1>
          <p class="muted" style="margin-bottom:24px">Результаты откроются после завершения голосования.</p>
          ${gemBtn('На главную', 'onclick="go(\'home\')"', 'button-gem--stone')}
        </div>
      </div>`;
    return;
  }

  syncParticipantCategory();

  let cats = orderedCategories().map(c => {
    let scores = {};
    c.nominees.forEach(n => (scores[n.id] = 0));
    Object.values(db.votes).forEach(v => {
      const r = (v[c.id] || []).filter(id => scores[id] !== undefined);
      if (isKeyCategory(c)) {
        r.slice(0, 1).forEach(id => {
          scores[id] += 1;
        });
      } else {
        r.forEach((id, i) => {
          scores[id] += pointsForPlace(c, i);
        });
      }
    });
    return { c, scores };
  });

  const keyOrder = [isParticipantCategory, isArrivalCategory, isShameCategory];
  const specialCats = cats
    .filter(x => isKeyCategory(x.c))
    .sort((a, b) => keyOrder.findIndex(fn => fn(a.c)) - keyOrder.findIndex(fn => fn(b.c)));

  const winnerCard = ({ c, scores }, large = false) => {
    const max = Math.max(0, ...Object.values(scores));
    const winners = c.nominees.filter(n => scores[n.id] === max && max > 0);
    return `
      <article class="award-winner-card ${large ? 'award-winner-main' : ''}" data-reveal>
        <div class="award-winner-kicker">${large ? 'Главная награда' : 'Специальная награда'}</div>
        <h2>${esc(c.name)}</h2>
        <div class="award-winner-name">${winners.length ? winners.map(n => esc(n.name)).join(' · ') : 'Пока нет голосов'}</div>
        <div class="award-winner-count">${max} ${max === 1 ? 'голос' : 'голосов'}</div>
      </article>`;
  };

  const resultTables = cats
    .map(({ c, scores }) =>
      isKeyCategory(c)
        ? ''
        : `<div class="panel" data-reveal>
             <h2>${esc(c.name)}</h2>
             <table>
               <thead><tr><th>Место</th><th>Номинант</th><th>Очки</th></tr></thead>
               <tbody>
                 ${c.nominees
                   .slice()
                   .sort((a, b) => scores[b.id] - scores[a.id])
                   .map(
                     (n, i) => `
                   <tr>
                     <td>${i + 1}</td>
                     <td>${esc(n.name)}</td>
                     <td>${formatPoints(scores[n.id])}</td>
                   </tr>`
                   )
                   .join('')}
               </tbody>
             </table>
           </div>`
    )
    .join('');

  app().innerHTML = `
    <div class="view-wrap page-enter">
      ${header('Итоги церемонии', 'Победители 2026')}
      <section class="special-winners-section">${specialCats.map((item, i) => winnerCard(item, i === 0)).join('')}</section>
      ${resultTables}
    </div>`;

  observeReveals();
}

/* ============================================================
   RENDER & GLOBAL BOOTSTRAP
   ============================================================ */
function render() {
  syncHeader();
  if (page === 'login') return loginPage();
  if (page === 'admin') return adminPage();
  if (page === 'editor') return categoryEditorPage();
  if (page === 'results') return resultsPage();
  if (page === 'category') return categoryPage();
  if (page === 'done') return donePage();
  homePage();
}

document.getElementById('homeLink')?.addEventListener('click', e => {
  e.preventDefault();
  go('home');
});
document.getElementById('headerAuthBtn')?.addEventListener('click', () => go('login'));
document.getElementById('headerResultsBtn')?.addEventListener('click', () => go('results'));
document.getElementById('headerAdminBtn')?.addEventListener('click', () => {
  if (isAdmin) return go('admin');
  go('login');
  showLoginTab('admin');
});
document.getElementById('headerMenuBtn')?.addEventListener('click', toggleDrawer);
document.getElementById('drawerResultsBtn')?.addEventListener('click', () => go('results'));
document.getElementById('drawerAuthBtn')?.addEventListener('click', () => go('login'));
document.getElementById('drawerAdminBtn')?.addEventListener('click', () => {
  if (isAdmin) return go('admin');
  go('login');
  showLoginTab('admin');
});

document.addEventListener('click', e => {
  const nav = e.target.closest('[data-nav]');
  if (!nav) return;
  const target = nav.dataset.nav;
  if (page !== 'home') {
    e.preventDefault();
    go('home', target);
  } else {
    closeDrawer();
  }
});

// Ambient scroll + subtle pointer parallax on hero & stone accents
let px = 0,
  py = 0,
  rafId = null;
function applyParallax() {
  rafId = null;
  const root = document.documentElement;
  root.style.setProperty('--parallax-x', `${px.toFixed(1)}px`);
  root.style.setProperty('--parallax-y', `${(py - window.scrollY * 0.04).toFixed(1)}px`);
  document.querySelectorAll('[data-parallax-item]').forEach(el => {
    const speed = parseFloat(el.dataset.speed || '0.08');
    el.style.transform = `translate3d(0, ${(window.scrollY * speed * 0.25).toFixed(1)}px, 0)`;
  });
}
window.addEventListener(
  'scroll',
  () => {
    if (!rafId) rafId = requestAnimationFrame(applyParallax);
  },
  { passive: true }
);
window.addEventListener(
  'pointermove',
  e => {
    if (window.matchMedia('(pointer: coarse)').matches) return;
    px = (e.clientX / window.innerWidth - 0.5) * 14;
    py = (e.clientY / window.innerHeight - 0.5) * 10;
    if (!rafId) rafId = requestAnimationFrame(applyParallax);
  },
  { passive: true }
);

async function initApp() {
  render();
  if (location.protocol === 'file:') return;
  try {
    const res = await apiCall('public', currentUser ? { user: currentUser } : null, 'GET');
    if (res?.ok && res.data) {
      serverMode = true;
      applyServerData(res.data, currentUser || '');
      if (page === 'home' || page === 'results') render();
    }
  } catch {
    // Fallback to localStorage on static hosts (GitHub Pages / file://)
    serverMode = false;
  }
}

initApp();

// Fast SLAY-style crystal preloader dismissal
function dismissPreloader() {
  const pre = document.getElementById('preloader');
  if (!pre) return;
  const delay = sessionStorage.getItem('opg_seen_intro') ? 120 : 450;
  sessionStorage.setItem('opg_seen_intro', '1');
  setTimeout(() => pre.classList.add('is-done'), delay);
}
if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', dismissPreloader);
} else {
  dismissPreloader();
}
