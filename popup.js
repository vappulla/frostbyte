/* Frostbyte — toolbar popup: today's checklist, quick add, goals at a glance. */
(async function () {
  'use strict';

  const F = window.Frost;
  const FJ = window.FrostJobs;
  const { esc, dayKey, uid } = F;
  const $ = s => document.querySelector(s);

  let state = await F.load();
  let lastSaved = JSON.stringify(state);
  let detected = null; // job found on the active tab
  let feedNew = 0;      // new resume matches from the daily feed

  async function commit() {
    lastSaved = JSON.stringify(state);
    render();
    await F.save(state);
  }
  F.subscribe(next => {
    const s = JSON.stringify(next);
    if (s === lastSaved) return;
    lastSaved = s; state = F.migrate(next); render();
  });

  const CHECK = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

  function openApp(hash = '') {
    const page = 'app.html' + hash;
    if (F.hasChrome && chrome.runtime?.id && chrome.tabs) chrome.tabs.create({ url: chrome.runtime.getURL(page) });
    else window.open(page, '_blank');
    if (F.hasChrome) window.close();
  }

  function ring(pct, size = 58) {
    const r = 52, c = +(2 * Math.PI * r).toFixed(2);
    return `<div class="ring" style="--size:${size}px"><svg viewBox="0 0 120 120"><defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" style="stop-color:var(--c1)"/><stop offset="1" style="stop-color:var(--c2)"/></linearGradient></defs>
      <circle class="ring-track" cx="60" cy="60" r="${r}"/>
      <circle class="ring-bar" cx="60" cy="60" r="${r}" stroke="url(#rg)" stroke-dasharray="${c}" stroke-dashoffset="${(c * (1 - pct / 100)).toFixed(2)}"/>
      </svg><div class="ring-label"><b>${pct}%</b></div></div>`;
  }

  function render() {
    F.applyTheme(state);
    const t = dayKey();
    const p = F.todayProgress(state);
    const tasks = F.tasksForDay(state, t);
    const b = F.breakInfo(state);
    const name = state.settings.name;
    const P = F.periodOf(state);
    const breakTxt = b.phase === 'during' ? `${P.emoji} ${b.left} day${b.left === 1 ? '' : 's'} left`
      : b.phase === 'before' ? `${P.emoji} starts in ${b.untilStart}d` : `${P.emoji} complete`;
    const msg = p.total === 0 ? 'Add something small to start.' : p.pct === 100 ? 'Everything done. Go enjoy the snow ☃️'
      : p.pct >= 50 ? 'Over halfway. Keep it rolling!' : 'One check at a time.';
    const goals = state.goals.map(g => ({ g, cur: F.goalCurrent(state, g) })).filter(x => x.cur < x.g.target).slice(0, 2);

    $('#pop').innerHTML = `
      <header class="pop-head">
        <img class="pip" src="assets/pip.svg" alt="Pip the penguin" data-act="pip">
        <div><h1>${F.greeting()}${name ? ', ' + esc(name) : ''}!</h1>
          <p>${new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}</p></div>
        <div class="dots">${F.THEMES.map(th => `<button class="dot-btn${th.id === state.settings.theme ? ' is-active' : ''}" data-act="theme" data-id="${th.id}" title="${th.name}" aria-label="${th.name} theme" style="background:linear-gradient(135deg, ${th.swatch[0]} 50%, ${th.swatch[1]} 50%)"></button>`).join('')}</div>
      </header>

      ${detectCard()}

      <section class="card hero">
        ${ring(p.pct)}
        <div class="hero-txt"><b>${p.done} of ${p.total} done today</b><span>${msg}</span></div><span class="pill" title="${esc(P.name)}">${breakTxt}</span>
      </section>

      <section class="card">
        <div class="card-head"><h2>Today</h2><span class="hint">${tasks.filter(x => !x.done).length} tasks left</span></div>
        <ul class="list">
          ${state.habits.map(h => {
            const done = F.habitDone(state, h.id, t); const s = F.streak(state, h.id);
            return `<li class="item${done ? ' is-done' : ''}"><button class="check" data-act="habit" data-id="${h.id}" aria-label="Toggle ${esc(h.title)}">${CHECK}</button>
              <span class="emoji">${esc(h.emoji || '✨')}</span><span class="title">${esc(h.title)}</span>${s ? `<span class="streak">🔥 ${s}</span>` : ''}</li>`;
          }).join('')}
          ${state.habits.length && tasks.length ? '<li class="sep"></li>' : ''}
          ${tasks.map(x => `<li class="item${x.done ? ' is-done' : ''}"><button class="check" data-act="task" data-id="${x.id}" aria-label="Toggle task">${CHECK}</button>
            <span class="prio prio-${x.priority || 'med'}"></span><span class="title">${esc(x.title)}</span>${x.via ? `<span class="tag tag-ai" title="From ${esc(x.via === 'claude' ? 'Claude' : x.via)}">🤖</span>` : ''}</li>`).join('')}
          ${!state.habits.length && !tasks.length ? '<li class="empty">Nothing yet. Add your first task ↓</li>' : ''}
        </ul>
        <form class="quick" id="quick">
          <input class="input" name="title" placeholder="Quick add a task…" autocomplete="off" aria-label="New task">
          <button class="btn btn-primary" aria-label="Add task">+</button>
        </form>
      </section>

      ${goals.length ? `<section class="card">
        <div class="card-head"><h2>Goals</h2><a class="hint" href="#" data-act="open" data-id="#goals">See all →</a></div>
        <div class="goal-strip">${goals.map(({ g, cur }) => `<div>
          <div class="row"><span>${esc(g.emoji || '🎯')} ${esc(g.title)}</span><span>${cur}/${g.target}</span></div>
          <div class="bar"><span style="width:${Math.min(100, cur / g.target * 100)}%"></span></div></div>`).join('')}</div>
      </section>` : ''}

      ${feedNew ? `<button class="card feed-chip" data-act="open" data-id="#feed">🔎 <b>${feedNew} new job match${feedNew > 1 ? 'es' : ''}</b> for your resume <span>→</span></button>` : ''}

      <div class="foot">
        <button class="btn" data-act="open" data-id="#jobs/new">💼 Log application</button>
        <button class="btn btn-primary" data-act="open" data-id="#today">Open dashboard</button>
      </div>
`;
  }

  const hue = s => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

  function detectCard() {
    if (!detected) return '';
    const f = detected.fields;
    const saved = state.jobs.find(j => j.link === f.link);
    const label = saved ? (F.STATUSES.find(s => s.id === saved.status) || {}).label : '';
    return `<section class="card detect">
      <div class="detect-top">
        <span class="logo" style="--h:${hue(f.company)}">${esc((f.company || f.role || '?')[0].toUpperCase())}</span>
        <div class="detect-txt"><small>${saved ? 'Saved in your tracker · ' + esc(label) : 'Job on this page'}</small>
          <b>${esc(f.role || 'Untitled role')}</b><span>${esc([f.company, f.location].filter(Boolean).join(' · '))}</span>
          ${detected.extra.visa ? `<em class="tag visa-${detected.extra.visa}">${FJ.VISA_LABEL[detected.extra.visa]}</em>` : ''}</div>
      </div>
      <div class="detect-btns">${saved
        ? `<button class="btn btn-sm" data-act="open" data-id="#jobs">View in tracker</button>${saved.status === 'wishlist' ? '<button class="btn btn-sm btn-primary" data-act="saveJob" data-id="applied">I applied ✓</button>' : ''}`
        : `<button class="btn btn-sm" data-act="saveJob" data-id="wishlist">☆ Save to wishlist</button><button class="btn btn-sm btn-primary" data-act="saveJob" data-id="applied">I applied ✓</button>`}
      </div>
    </section>`;
  }

  // Look at the tab the user is on (activeTab grant, given by clicking the icon).
  async function detectJob() {
    if (!F.hasChrome || !chrome.tabs || !chrome.scripting) return;
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !/^https?:/.test(tab.url || '')) return;
      const info = FJ.fromUrl(tab.url);
      let page = null;
      try {
        const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: FJ.extractFromDoc });
        page = r && r.result;
      } catch (e) { /* page can't be scripted (store, PDF…) */ }
      const isJob = (page && page.found === 'schema') || FJ.looksLikeJobUrl(tab.url);
      if (!isJob) return;
      const ats = page && page.found === 'schema' ? null : await FJ.fromAts(info);
      const res = FJ.merge(info, page, ats);
      if (!res.fields.role && !res.fields.company) return;
      detected = res;
      render();
    } catch (e) { /* ignore */ }
  }

  function saveJob(status) {
    const f = detected.fields, x = detected.extra;
    const now = new Date().toISOString();
    let j = state.jobs.find(k => k.link === f.link);
    if (j) {
      j.status = status; j.updated = now;
      if (status !== 'wishlist' && !j.applied) j.applied = dayKey();
    } else {
      j = {
        id: uid(), company: f.company || 'Unknown company', role: f.role || 'Untitled role', status,
        location: f.location, applied: status === 'wishlist' ? '' : dayKey(), followUp: status === 'wishlist' ? '' : F.addDays(dayKey(), 7),
        source: f.source, salary: f.salary, link: f.link, visa: x.visa || '',
        notes: [x.type && x.type[0].toUpperCase() + x.type.slice(1), x.posted && 'Posted ' + F.fmtShort(x.posted)].filter(Boolean).join(' · '),
        updated: now
      };
      state.jobs.push(j);
    }
    commit();
    if (status === 'wishlist') toast('Saved to wishlist ☆');
    else FrostCheer.forStatus(state, status, j, { compact: true });
  }

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2200);
  }

  function confetti() {
    const box = Object.assign(document.createElement('div'), { className: 'confetti' });
    const colors = ['var(--c1)', 'var(--c2)', 'var(--good)', 'var(--warn)', 'var(--bad)'];
    box.innerHTML = Array.from({ length: 40 }, (_, i) =>
      `<i style="background:${colors[i % 5]};--dx:${(Math.random() * 340 - 170).toFixed(0)}px;--dy:${(Math.random() * 300 - 200).toFixed(0)}px;--r:${(Math.random() * 720).toFixed(0)}deg"></i>`).join('');
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 1000);
  }

  function afterToggle(before) {
    const after = F.todayProgress(state).pct;
    if (after === 100 && before < 100) confetti();
  }

  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    e.preventDefault();
    const { act, id } = el.dataset;
    const before = F.todayProgress(state).pct;
    if (act === 'habit') { F.toggleHabit(state, id); commit(); afterToggle(before); }
    if (act === 'task') {
      const t = state.tasks.find(x => x.id === id);
      t.done = !t.done; t.doneOn = t.done ? dayKey() : null;
      commit(); afterToggle(before);
    }
    if (act === 'theme') { state.settings.theme = id; commit(); }
    if (act === 'open') openApp(id);
    if (act === 'saveJob') saveJob(id);
    if (act === 'pip') { el.classList.add('wiggle'); setTimeout(() => el.classList.remove('wiggle'), 400); }
  });

  document.addEventListener('submit', e => {
    if (e.target.id !== 'quick') return;
    e.preventDefault();
    const title = new FormData(e.target).get('title').trim();
    if (!title) return;
    state.tasks.push({ id: uid(), title, priority: 'med', date: dayKey(), done: false });
    commit().then(() => $('#quick input')?.focus());
  });

  render();
  $('#quick input')?.focus();
  detectJob();
  F.getKey('frostbyte:feed').then(f => { feedNew = (f?.items || []).filter(x => x.isNew && x.score >= 55).length; if (feedNew) render(); });
  if (F.hasChrome && state.settings.bridge?.enabled) chrome.runtime.sendMessage({ type: 'bridgeSync' }).catch(() => {});
})();
