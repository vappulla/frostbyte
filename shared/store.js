/*
 * Frostbyte — shared data layer.
 * Runs in two modes with the same code:
 *   • Chrome extension → chrome.storage.local (syncs popup <-> dashboard live)
 *   • Plain website     → localStorage (e.g. GitHub Pages demo)
 * All data stays on the user's device. No servers, no tracking.
 */
(function (global) {
  'use strict';

  const KEY = 'frostbyte:v1';
  const hasChrome = typeof chrome !== 'undefined' && !!(chrome.storage && chrome.storage.local);
  let memory = null; // last-resort fallback if storage is blocked

  /* ---------- date + string helpers ---------- */
  const z = n => String(n).padStart(2, '0');
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
  const parseDay = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return dayKey(d); };
  const diffDays = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 864e5);
  const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtShort = s => parseDay(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  /* ---------- static config ---------- */
  const THEMES = [
    { id: 'frost',    name: 'Midnight Frost', dark: true,  swatch: ['#070b18', '#7dd3fc', '#c4b5fd'] },
    { id: 'aurora',   name: 'Aurora',         dark: true,  swatch: ['#04120f', '#5eead4', '#a3e635'] },
    { id: 'cocoa',    name: 'Hot Cocoa',      dark: true,  swatch: ['#1a110c', '#f5b971', '#f28b82'] },
    { id: 'berry',    name: 'Winter Berry',   dark: true,  swatch: ['#150a17', '#f0abfc', '#fb7185'] },
    { id: 'snowday',  name: 'Snow Day',       dark: false, swatch: ['#eef4fb', '#0284c7', '#7c3aed'] },
    { id: 'sakura',   name: 'Sakura Latte',   dark: false, swatch: ['#fbf3f1', '#db2777', '#b45309'] }
  ];

  /* ---------- seasons: winter break, semesters, summer, or your own ---------- */
  const PERIODS = [
    { id: 'winter', name: 'Winter Break', emoji: '❄️', fx: 'snow', from: [12, 15], to: [1, 18], theme: 'frost' },
    { id: 'spring', name: 'Spring Semester', emoji: '🌸', fx: '🌸', from: [1, 20], to: [5, 10], theme: 'sakura' },
    { id: 'summer', name: 'Summer Break', emoji: '☀️', fx: '✨', from: [5, 15], to: [8, 20], theme: 'snowday' },
    { id: 'fall', name: 'Fall Semester', emoji: '🍂', fx: '🍂', from: [8, 25], to: [12, 14], theme: 'cocoa' },
    { id: 'custom', name: 'My Season', emoji: '⭐', fx: '' }
  ];
  // Current (or next) occurrence of a preset's dates.
  function presetDates(id, today = new Date()) {
    const p = PERIODS.find(x => x.id === id);
    if (!p || !p.from) return null;
    const y = today.getFullYear();
    for (const start of [y - 1, y, y + 1]) {
      const a = new Date(start, p.from[0] - 1, p.from[1]);
      const endYear = p.to[0] < p.from[0] ? start + 1 : start;
      const b = new Date(endYear, p.to[0] - 1, p.to[1]);
      if (b >= new Date(today.getFullYear(), today.getMonth(), today.getDate())) return { start: dayKey(a), end: dayKey(b) };
    }
    return null;
  }
  const periodOf = st => {
    const s = (st && st.settings && st.settings.period) || {};
    const base = PERIODS.find(x => x.id === s.preset) || PERIODS[0];
    return { ...base, name: s.name || base.name, emoji: s.emoji || base.emoji, fx: s.preset === 'custom' ? (s.emoji || '⭐') : base.fx };
  };

  const STATUSES = [
    { id: 'wishlist',   label: 'Wishlist',   color: 'faint' },
    { id: 'applied',    label: 'Applied',    color: 'c1' },
    { id: 'assessment', label: 'Assessment', color: 'c2' },
    { id: 'interview',  label: 'Interview',  color: 'warn' },
    { id: 'offer',      label: 'Offer',      color: 'good' },
    { id: 'rejected',   label: 'Rejected',   color: 'bad' }
  ];

  const CATEGORIES = { Career: 'c1', Learning: 'c2', Health: 'good', Personal: 'bad', Fun: 'warn' };

  /* ---------- defaults (first run) ---------- */
  function defaults() {
    const t = dayKey();
    const now = new Date();
    const m = now.getMonth();
    const breakEnd = (m >= 10 || m === 0) ? `${m === 0 ? now.getFullYear() : now.getFullYear() + 1}-01-18` : addDays(t, 35);
    const h = (title, emoji) => ({ id: uid(), title, emoji });
    const task = (title, priority) => ({ id: uid(), title, priority, date: t, done: false });
    const goal = (title, emoji, category, target, unit, extra = {}) =>
      ({ id: uid(), title, emoji, category, target, current: 0, unit, due: breakEnd, created: t, notes: '', ...extra });
    return {
      version: 1,
      settings: { name: '', breakStart: t, breakEnd, period: { preset: 'winter', name: 'Winter Break', emoji: '❄️' }, theme: 'frost', accent: '', jobsView: 'board', snow: true },
      habits: [h('Apply to 2 jobs', '💼'), h('Solve 1 coding problem', '🧩'), h('Move for 30 minutes', '🏃'), h('Read 20 pages', '📚')],
      habitLog: {},
      tasks: [task('Load Frostbyte into Chrome', 'high'), task('Write down my goals for this season', 'med'), task('Push this project to GitHub', 'low')],
      goals: [
        goal('Send 40 job applications', '🚀', 'Career', 40, 'applications', { auto: 'jobs' }),
        goal('Solve 50 coding problems', '🧠', 'Learning', 50, 'problems'),
        goal('Work out 20 times', '💪', 'Health', 20, 'workouts'),
        goal('Finish 2 books', '📖', 'Personal', 2, 'books')
      ],
      jobs: [],
      activity: [],
      profile: {
        resumeText: '', resumeName: '', skills: [], roles: [], level: 'student', visa: 'any', locations: '', remoteOk: true, maxAgeDays: 14,
        sources: { github: true, themuse: true, remotive: true }, keepDays: 30,
        companies: [
          { ats: 'greenhouse', slug: 'stripe', name: 'Stripe' },
          { ats: 'greenhouse', slug: 'figma', name: 'Figma' },
          { ats: 'greenhouse', slug: 'airbnb', name: 'Airbnb' },
          { ats: 'greenhouse', slug: 'discord', name: 'Discord' },
          { ats: 'greenhouse', slug: 'robinhood', name: 'Robinhood' },
          { ats: 'lever', slug: 'palantir', name: 'Palantir' },
          { ats: 'ashby', slug: 'ramp', name: 'Ramp' },
          { ats: 'ashby', slug: 'linear', name: 'Linear' },
          { ats: 'ashby', slug: 'openai', name: 'OpenAI' }
        ],
        hidden: []
      }
    };
  }

  function migrate(d) {
    const base = defaults();
    d = d && typeof d === 'object' ? d : base;
    d.settings = { ...base.settings, ...(d.settings || {}) };
    for (const k of ['habits', 'tasks', 'goals', 'jobs', 'activity']) if (!Array.isArray(d[k])) d[k] = [];
    d.profile = { ...base.profile, ...(d.profile || {}) };
    d.profile.sources = { ...base.profile.sources, ...(d.profile.sources || {}) };
    if (!d.habitLog || typeof d.habitLog !== 'object') d.habitLog = {};
    if (!THEMES.some(t => t.id === d.settings.theme)) d.settings.theme = 'frost';
    return d;
  }

  /* ---------- persistence ---------- */
  async function save(data) {
    if (hasChrome) { await chrome.storage.local.set({ [KEY]: data }); return; }
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { memory = data; }
  }

  async function load() {
    let data = null;
    if (hasChrome) data = (await chrome.storage.local.get(KEY))[KEY] || null;
    else { try { data = JSON.parse(localStorage.getItem(KEY)); } catch { data = memory; } }
    if (!data) { data = defaults(); await save(data); }
    return migrate(data);
  }

  function subscribe(cb) {
    if (hasChrome) {
      chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch[KEY] && ch[KEY].newValue) cb(ch[KEY].newValue); });
    } else {
      window.addEventListener('storage', e => { if (e.key === KEY && e.newValue) { try { cb(JSON.parse(e.newValue)); } catch { /* ignore */ } } });
    }
  }

  /* ---------- side stores (feed cache, bridge status) — kept out of the main
     state so background updates don't re-render the page while you type ---------- */
  async function getKey(k, fallback = null) {
    if (hasChrome) { const v = (await chrome.storage.local.get(k))[k]; return v === undefined ? fallback : v; }
    try { const v = localStorage.getItem(k); return v == null ? fallback : JSON.parse(v); } catch { return fallback; }
  }
  async function setKey(k, v) {
    if (hasChrome) { await chrome.storage.local.set({ [k]: v }); return; }
    try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or blocked */ }
  }
  function onKey(k, cb) {
    if (hasChrome) chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch[k]) cb(ch[k].newValue); });
    else window.addEventListener('storage', e => { if (e.key === k && e.newValue) { try { cb(JSON.parse(e.newValue)); } catch { /* ignore */ } } });
  }

  /* ---------- theming ---------- */
  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function applyTheme(state, root = document.documentElement) {
    const s = state.settings;
    root.dataset.theme = s.theme;
    const rgb = hexToRgb(s.accent);
    if (rgb) {
      const lum = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
      root.style.setProperty('--c1', s.accent);
      root.style.setProperty('--c1-rgb', rgb.join(','));
      root.style.setProperty('--on-c1', lum > 0.6 ? '#0b1020' : '#ffffff');
    } else {
      root.style.removeProperty('--c1'); root.style.removeProperty('--c1-rgb'); root.style.removeProperty('--on-c1');
    }
  }

  /* ---------- domain logic (shared by popup + dashboard) ---------- */
  const habitDone = (st, id, day = dayKey()) => (st.habitLog[day] || []).includes(id);

  function toggleHabit(st, id, day = dayKey()) {
    const list = st.habitLog[day] || [];
    st.habitLog[day] = list.includes(id) ? list.filter(x => x !== id) : [...list, id];
  }

  function streak(st, id) {
    let day = dayKey();
    if (!habitDone(st, id, day)) day = addDays(day, -1);
    let n = 0;
    while (habitDone(st, id, day) && n < 3650) { n++; day = addDays(day, -1); }
    return n;
  }

  // Tasks for a day: that day's tasks + unfinished tasks carried over from earlier days.
  const tasksForDay = (st, day = dayKey()) =>
    st.tasks.filter(t => t.date === day || (t.date < day && (!t.done || t.doneOn === day)))
      .sort((a, b) => (a.done - b.done) || ('hml'.indexOf(a.priority?.[0]) - 'hml'.indexOf(b.priority?.[0])));

  function dayScore(st, day) {
    const ids = new Set(st.habits.map(h => h.id));
    if (!ids.size) return 0;
    return (st.habitLog[day] || []).filter(x => ids.has(x)).length / ids.size;
  }

  function todayProgress(st) {
    const day = dayKey();
    const tasks = tasksForDay(st, day);
    const done = st.habits.filter(h => habitDone(st, h.id, day)).length + tasks.filter(t => t.done).length;
    const total = st.habits.length + tasks.length;
    return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
  }

  const countsAsApplied = j => j.status !== 'wishlist';
  const goalCurrent = (st, g) => g.auto === 'jobs' ? st.jobs.filter(countsAsApplied).length : Number(g.current) || 0;

  function breakInfo(st) {
    const { breakStart: a, breakEnd: b } = st.settings;
    const today = dayKey();
    const total = Math.max(1, diffDays(a, b));
    const elapsed = Math.min(total, Math.max(0, diffDays(a, today)));
    const left = Math.max(0, diffDays(today, b));
    const phase = today < a ? 'before' : today > b ? 'after' : 'during';
    return { total, elapsed, left, pct: Math.round((elapsed / total) * 100), phase, untilStart: Math.max(0, diffDays(today, a)) };
  }

  function jobStats(st) {
    const apps = st.jobs.filter(countsAsApplied);
    const by = s => st.jobs.filter(j => j.status === s).length;
    const responded = by('assessment') + by('interview') + by('offer') + by('rejected');
    const weekAgo = addDays(dayKey(), -6);
    return {
      total: apps.length,
      active: by('applied') + by('assessment') + by('interview'),
      interviews: by('interview') + by('offer'),
      offers: by('offer'),
      week: apps.filter(j => j.applied && j.applied >= weekAgo).length,
      rate: apps.length ? Math.round((responded / apps.length) * 100) : 0
    };
  }

  const needsFollowUp = j => j.followUp && j.followUp <= dayKey() && ['applied', 'assessment', 'interview'].includes(j.status);

  function greeting() {
    const h = new Date().getHours();
    return h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  }

  const NUDGES = [
    'Small steps, every single day.',
    'One application today beats ten tomorrow.',
    'Cozy, focused, unstoppable.',
    'Progress over perfection — keep the streak warm.',
    'Future you is cheering already.',
    'Ship it, then polish it.',
    'Rest is part of the plan too.'
  ];
  const nudge = () => NUDGES[(new Date().getDate()) % NUDGES.length];

  global.Frost = {
    KEY, hasChrome, THEMES, STATUSES, CATEGORIES, PERIODS, presetDates, periodOf,
    load, save, subscribe, migrate, defaults, applyTheme, getKey, setKey, onKey,
    dayKey, parseDay, addDays, diffDays, uid, esc, fmtShort,
    habitDone, toggleHabit, streak, tasksForDay, dayScore, todayProgress,
    goalCurrent, breakInfo, jobStats, needsFollowUp, countsAsApplied, greeting, nudge
  };
})(typeof window !== 'undefined' ? window : globalThis);
