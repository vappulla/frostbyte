/* ============================================================
   Frostbyte — dashboard (Today · Goals · Job Tracker · Settings)
   Vanilla JS, no build step. All UI is rendered from one `state`
   object; every change goes through commit() which persists it and
   re-renders. Popup and dashboard stay in sync via Frost.subscribe().
   ============================================================ */
(async function () {
  'use strict';

  const F = window.Frost;
  const FJ = window.FrostJobs;
  const { esc, dayKey, fmtShort, diffDays, addDays, uid } = F;
  const $ = (s, r = document) => r.querySelector(s);

  let state = await F.load();
  if (window.FROST_DEMO_PROFILE && !state.profile.skills.length) Object.assign(state.profile, window.FROST_DEMO_PROFILE); // preview only
  let lastSaved = JSON.stringify(state);
  let view = 'today';
  let jobQuery = '';

  /* ---------- persistence ---------- */
  async function commit(msg) {
    lastSaved = JSON.stringify(state);
    render();
    await F.save(state);
    if (msg) toast(msg);
  }
  F.subscribe(next => {
    const s = JSON.stringify(next);
    if (s === lastSaved) return;
    lastSaved = s;
    state = F.migrate(next);
    render();
  });

  /* ---------- tiny helpers ---------- */
  const ICON = {
    check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    link: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>'
  };

  const hue = s => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  const ago = d => {
    if (!d) return 'No date';
    const n = diffDays(d, dayKey());
    return n <= 0 ? (n === 0 ? 'Today' : `In ${-n}d`) : n === 1 ? 'Yesterday' : n < 7 ? `${n}d ago` : fmtShort(d);
  };
  const statusOf = id => F.STATUSES.find(s => s.id === id) || F.STATUSES[1];
  const catColor = c => `var(--${F.CATEGORIES[c] || 'c1'})`;

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 2200);
  }

  function ring(pct, big, small, size = 128) {
    const r = 52, c = +(2 * Math.PI * r).toFixed(2);
    return `<div class="ring" style="--size:${size}px" role="img" aria-label="${pct}% complete">
      <svg viewBox="0 0 120 120"><defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" style="stop-color:var(--c1)"/><stop offset="1" style="stop-color:var(--c2)"/></linearGradient></defs>
        <circle class="ring-track" cx="60" cy="60" r="${r}"/>
        <circle class="ring-bar" cx="60" cy="60" r="${r}" stroke="url(#rg)" stroke-dasharray="${c}" stroke-dashoffset="${(c * (1 - pct / 100)).toFixed(2)}"/>
      </svg><div class="ring-label"><b>${big}</b><small>${small}</small></div></div>`;
  }

  const field = (label, input, full) => `<label class="field${full ? ' full' : ''}"><span>${label}</span>${input}</label>`;
  const opts = (list, sel) => list.map(([v, l]) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(l)}</option>`).join('');

  /* ============================================================
     TODAY
     ============================================================ */
  function viewToday() {
    const t = dayKey();
    const name = state.settings.name || 'friend';
    const tasks = F.tasksForDay(state, t);
    const prog = F.todayProgress(state);
    const left = tasks.filter(x => !x.done).length;
    const date = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

    return `
    <header class="page-head">
      <div>
        <p class="eyebrow">${date}</p>
        <h1>${F.greeting()}, ${esc(name)} ❄️</h1>
        <p class="sub">${F.nudge()}</p>
      </div>
      ${ring(prog.pct, prog.pct + '%', `${prog.done} of ${prog.total} done`)}
    </header>

    <div class="grid-today">
      <div class="stack">
        <section class="card">
          <div class="card-head"><h2>Daily habits</h2><span class="hint">Resets every morning · build streaks</span></div>
          <ul class="list">${state.habits.map(h => habitRow(h, t)).join('') || '<li class="empty">No habits yet. Add one below.</li>'}</ul>
          <form class="add-row" data-form="addHabit">
            <input class="input emoji-in" name="emoji" placeholder="✨" aria-label="Emoji">
            <input class="input" name="title" placeholder="Add a daily habit…" required aria-label="Habit">
            <button class="btn btn-primary">Add</button>
          </form>
        </section>

        <section class="card">
          <div class="card-head"><h2>Today's tasks</h2><span class="hint">${left ? `${left} left` : tasks.length ? 'All clear 🎉' : 'Nothing planned'}</span></div>
          <ul class="list">${tasks.map(x => taskRow(x, t)).join('') || '<li class="empty">Plan your day. What is one thing that would make today a win?</li>'}</ul>
          <form class="add-row" data-form="addTask">
            <input class="input" name="title" placeholder="What needs doing today?" required aria-label="Task">
            <select class="input sel" name="priority" aria-label="Priority">${opts([['high', 'High'], ['med', 'Medium'], ['low', 'Low']], 'med')}</select>
            <button class="btn btn-primary">Add</button>
          </form>
        </section>
      </div>

      <aside class="stack">
        ${breakCard()}
        ${heatCard()}
        ${goalsMini()}
        ${jobsMini()}
        ${feedMini()}
        ${claudeMini()}
      </aside>
    </div>`;
  }

  function habitRow(h, t) {
    const done = F.habitDone(state, h.id, t);
    const s = F.streak(state, h.id);
    return `<li class="item${done ? ' is-done' : ''}">
      <button class="check" data-act="toggleHabit" data-id="${h.id}" aria-label="Mark ${esc(h.title)} ${done ? 'not done' : 'done'}">${ICON.check}</button>
      <span class="emoji">${esc(h.emoji || '✨')}</span>
      <span class="title">${esc(h.title)}</span>
      ${s ? `<span class="streak" title="${s}-day streak">🔥 ${s}</span>` : ''}
      <button class="icon-btn" data-act="delHabit" data-id="${h.id}" aria-label="Delete habit">${ICON.x}</button>
    </li>`;
  }

  function taskRow(x, t) {
    const carried = x.date < t;
    return `<li class="item${x.done ? ' is-done' : ''}">
      <button class="check" data-act="toggleTask" data-id="${x.id}" aria-label="Toggle task">${ICON.check}</button>
      <span class="prio prio-${x.priority || 'med'}" title="${x.priority || 'med'} priority"></span>
      <span class="title">${esc(x.title)}</span>
      ${x.via === 'claude' ? '<span class="tag tag-ai" title="Added or completed by Claude">🤖 Claude</span>' : ''}
      ${carried ? `<span class="tag">from ${fmtShort(x.date)}</span>` : ''}
      <button class="icon-btn" data-act="delTask" data-id="${x.id}" aria-label="Delete task">${ICON.x}</button>
    </li>`;
  }

  function breakCard() {
    const b = F.breakInfo(state);
    const { breakStart: a, breakEnd: e } = state.settings;
    const big = b.phase === 'before' ? b.untilStart : b.phase === 'after' ? '✓' : b.left;
    const label = b.phase === 'before' ? (b.untilStart === 1 ? 'day until break' : 'days until break')
      : b.phase === 'after' ? 'Break complete — nice work' : (b.left === 1 ? 'day of break left' : 'days of break left');
    return `<section class="card break-card">
      <span class="flake" aria-hidden="true">❄</span>
      <div class="card-head"><h2>Winter break</h2><a href="#settings" class="hint">Edit dates</a></div>
      <div class="big"><b>${big}</b><span>${label}</span></div>
      <div class="bar"><span style="width:${b.phase === 'before' ? 0 : b.pct}%"></span></div>
      <div class="range"><span>${fmtShort(a)}</span><span>${b.pct}% through</span><span>${fmtShort(e)}</span></div>
    </section>`;
  }

  function heatCard() {
    const t = dayKey();
    // 4 weeks ending this week (Mon-first)
    const dow = (F.parseDay(t).getDay() + 6) % 7;
    const start = addDays(t, -dow - 21);
    let cells = '';
    let perfect = 0;
    for (let i = 0; i < 28; i++) {
      const d = addDays(start, i);
      if (d > t) { cells += '<i style="opacity:.35"></i>'; continue; }
      const s = F.dayScore(state, d);
      if (s === 1) perfect++;
      const l = s === 0 ? 0 : s < .34 ? 1 : s < .67 ? 2 : s < 1 ? 3 : 4;
      cells += `<i class="l${l}${d === t ? ' today' : ''}" title="${fmtShort(d)} · ${Math.round(s * 100)}% of habits"></i>`;
    }
    return `<section class="card">
      <div class="card-head"><h2>Consistency</h2><span class="hint">${perfect} perfect day${perfect === 1 ? '' : 's'}</span></div>
      <div class="heat-days">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(d => `<span>${d}</span>`).join('')}</div>
      <div class="heat">${cells}</div>
    </section>`;
  }

  function goalsMini() {
    const list = state.goals
      .map(g => ({ g, cur: F.goalCurrent(state, g) }))
      .filter(x => x.cur < x.g.target)
      .slice(0, 3);
    return `<section class="card">
      <div class="card-head"><h2>Focus goals</h2><a href="#goals" class="hint">All goals →</a></div>
      ${list.map(({ g, cur }) => `<div class="mini-goal">
        <div class="row"><span>${esc(g.emoji || '🎯')} ${esc(g.title)}</span><span>${cur}/${g.target}</span></div>
        <div class="bar"><span style="width:${Math.min(100, (cur / g.target) * 100)}%"></span></div>
      </div>`).join('') || '<p class="hint">All goals complete. Time to dream bigger ✨</p>'}
    </section>`;
  }

  function jobsMini() {
    const s = F.jobStats(state);
    const due = state.jobs.filter(F.needsFollowUp).length;
    return `<section class="card">
      <div class="card-head"><h2>Job hunt</h2>${due ? `<span class="tag tag-warn">${due} follow-up${due > 1 ? 's' : ''} due</span>` : '<span class="hint">this week</span>'}</div>
      <div class="kpis">
        <div class="kpi"><b>${s.week}</b><small>applied (7d)</small></div>
        <div class="kpi"><b>${s.active}</b><small>in progress</small></div>
        <div class="kpi"><b>${s.interviews}</b><small>interviews</small></div>
      </div>
      <a class="link-more" href="#jobs">Open job tracker →</a>
    </section>`;
  }

  function feedMini() {
    if (!feed?.items?.length) return state.profile.resumeText ? '' : `<section class="card"><div class="card-head"><h2>Job feed</h2></div><p class="hint">Upload your resume to get fresh, matched roles every day.</p><a class="link-more" href="#feed">Set up job feed →</a></section>`;
    const top = feed.items.slice(0, 3);
    return `<section class="card"><div class="card-head"><h2>Top matches today</h2><a class="hint" href="#feed">See all →</a></div>
      ${top.map(x => `<div class="mini-goal"><div class="row"><span><b>${x.score}%</b> · ${esc(x.title)}</span></div><span class="hint">${esc(x.company)}${x.location ? ' · ' + esc(x.location) : ''}</span></div>`).join('')}</section>`;
  }
  function claudeMini() {
    const a = (state.activity || []).slice(0, 4);
    if (!a.length) return '';
    return `<section class="card"><div class="card-head"><h2>🤖 From Claude</h2><a class="hint" href="#settings">Settings</a></div>
      <div class="activity">${a.map(x => `<div><span>${esc(x.text)}</span><small>${sinceText(x.at)}</small></div>`).join('')}</div></section>`;
  }

  /* ============================================================
     GOALS
     ============================================================ */
  function viewGoals() {
    const gs = state.goals;
    const done = gs.filter(g => F.goalCurrent(state, g) >= g.target).length;
    const avg = gs.length ? Math.round(gs.reduce((a, g) => a + Math.min(1, F.goalCurrent(state, g) / g.target), 0) / gs.length * 100) : 0;
    return `
    <header class="page-head">
      <div>
        <p class="eyebrow">Winter break goals</p>
        <h1>What you'll walk away with</h1>
        <p class="sub">Set measurable goals, nudge them forward daily, and see if you're on pace.</p>
      </div>
      <div class="head-actions"><button class="btn btn-primary" data-act="newGoal">${ICON.plus} New goal</button></div>
    </header>
    <div class="summary">
      <span class="tag">${gs.length} goals</span>
      <span class="tag">${done} complete</span>
      <span class="tag">${avg}% overall progress</span>
    </div>
    <div class="goals">
      ${gs.map(goalCard).join('')}
      <button class="card goal-add" data-act="newGoal"><b>+</b>Add a goal</button>
    </div>`;
  }

  function pace(g, cur) {
    if (cur >= g.target) return ['done', 'Complete 🎉'];
    const start = g.created || state.settings.breakStart;
    const end = g.due || state.settings.breakEnd;
    const span = Math.max(1, diffDays(start, end));
    const elapsed = Math.min(span, Math.max(0, diffDays(start, dayKey())));
    const left = diffDays(dayKey(), end);
    const expected = (elapsed / span) * g.target;
    const when = left < 0 ? 'past due' : left === 0 ? 'due today' : `${left}d left`;
    return cur + 0.001 >= expected ? ['ok', `On pace · ${when}`] : ['behind', `Behind pace · ${when}`];
  }

  function goalCard(g) {
    const cur = F.goalCurrent(state, g);
    const pct = Math.min(100, (cur / g.target) * 100);
    const [cls, txt] = pace(g, cur);
    return `<article class="card goal${cur >= g.target ? ' is-complete' : ''}" style="--chip:${catColor(g.category)}">
      <div class="goal-top">
        <span class="goal-emoji">${esc(g.emoji || '🎯')}</span>
        <div class="chips"><span class="chip">${esc(g.category || 'Personal')}</span>${g.auto === 'jobs' ? '<span class="chip" style="--chip:var(--c2)">⚡ auto-tracked</span>' : ''}</div>
        <button class="icon-btn" data-act="editGoal" data-id="${g.id}" aria-label="Edit goal">${ICON.edit}</button>
      </div>
      <h3>${esc(g.title)}</h3>
      <div class="goal-num"><b>${cur}</b> / ${g.target} ${esc(g.unit || '')}</div>
      <div class="bar"><span style="width:${pct}%"></span></div>
      <div class="goal-foot">
        <span class="pace ${cls}">${txt}</span>
        ${g.auto === 'jobs' ? '<a class="hint" href="#jobs">from tracker →</a>' : `<div class="stepper">
          <button data-act="goalStep" data-id="${g.id}" data-n="-1" aria-label="Decrease">−</button>
          <button data-act="goalStep" data-id="${g.id}" data-n="1" aria-label="Increase">+</button>
        </div>`}
      </div>
    </article>`;
  }

  function goalModal(id) {
    const g = state.goals.find(x => x.id === id) || { emoji: '🎯', category: 'Career', target: 10, current: 0, unit: '', due: state.settings.breakEnd };
    openModal({
      title: id ? 'Edit goal' : 'New goal',
      body: `<div class="form-grid">
        ${field('Goal', `<input class="input" name="title" required placeholder="e.g. Build 3 portfolio projects" value="${esc(g.title || '')}">`, true)}
        ${field('Emoji', `<input class="input" name="emoji" value="${esc(g.emoji)}">`)}
        ${field('Category', `<select class="input" name="category">${opts(Object.keys(F.CATEGORIES).map(c => [c, c]), g.category)}</select>`)}
        ${field('Target', `<input class="input" type="number" min="1" name="target" required value="${g.target}">`)}
        ${field('Unit', `<input class="input" name="unit" placeholder="e.g. projects" value="${esc(g.unit || '')}">`)}
        ${field('Current progress', `<input class="input" type="number" min="0" name="current" value="${g.current || 0}">`)}
        ${field('Deadline', `<input class="input" type="date" name="due" value="${esc(g.due || '')}">`)}
        <label class="switch field full"><input type="checkbox" name="auto"${g.auto === 'jobs' ? ' checked' : ''}> Auto-track progress from the Job Tracker (counts every application)</label>
      </div>`,
      onSubmit(d) {
        const data = {
          title: d.title.trim(), emoji: d.emoji.trim() || '🎯', category: d.category,
          target: Math.max(1, +d.target || 1), unit: d.unit.trim(), current: Math.max(0, +d.current || 0),
          due: d.due, auto: d.auto ? 'jobs' : ''
        };
        if (id) Object.assign(g, data);
        else state.goals.push({ id: uid(), created: dayKey(), notes: '', ...data });
        commit(id ? 'Goal updated' : 'Goal added ✨');
      },
      onDelete: id ? () => { state.goals = state.goals.filter(x => x.id !== id); commit('Goal deleted'); } : null
    });
  }

  /* ============================================================
     JOB TRACKER
     ============================================================ */
  function viewJobs() {
    const s = F.jobStats(state);
    const mode = state.settings.jobsView;
    return `
    <header class="page-head">
      <div>
        <p class="eyebrow">Job tracker</p>
        <h1>Applications pipeline</h1>
        <p class="sub">Paste a link to add a job, drag cards between stages, and set follow-ups so nothing slips.</p>
      </div>
      <div class="head-actions">
        <button class="btn" data-act="exportCsv">${ICON.download} Export CSV</button>
        <button class="btn btn-primary" data-act="newJob">${ICON.plus} Add application</button>
      </div>
    </header>

    <div class="stats">
      <div class="card stat accent"><small>Applications</small><b>${s.total}</b></div>
      <div class="card stat"><small>This week</small><b>${s.week}</b></div>
      <div class="card stat"><small>In progress</small><b>${s.active}</b></div>
      <div class="card stat"><small>Interviews</small><b>${s.interviews}</b></div>
      <div class="card stat"><small>Offers</small><b>${s.offers}</b></div>
      <div class="card stat"><small>Response rate</small><b>${s.rate}%</b></div>
    </div>

    <form class="paste-add card" data-form="pasteJob">
      <span class="paste-ico">🔗</span>
      <input class="input" name="url" type="url" placeholder="Paste a job link to add it. We'll fill in the company, role and location for you" aria-label="Paste job link" autocomplete="off">
      <button class="btn btn-primary">Add from link</button>
    </form>

    <div class="toolbar">
      <div class="search">${ICON.search}<input class="input" id="jobSearch" type="search" placeholder="Search company, role, location, notes…" value="${esc(jobQuery)}" aria-label="Search applications"></div>
      <div class="seg" role="tablist">
        <button class="${mode === 'board' ? 'is-active' : ''}" data-act="jobsView" data-id="board">Board</button>
        <button class="${mode === 'table' ? 'is-active' : ''}" data-act="jobsView" data-id="table">Table</button>
      </div>
    </div>

    <div id="jobsBody">${jobsBody()}</div>`;
  }

  function filteredJobs() {
    const q = jobQuery.trim().toLowerCase();
    const list = q ? state.jobs.filter(j => [j.company, j.role, j.location, j.notes, j.source].join(' ').toLowerCase().includes(q)) : state.jobs;
    return [...list].sort((a, b) => (b.updated || '').localeCompare(a.updated || ''));
  }

  function jobsBody() {
    if (!state.jobs.length) {
      return `<div class="card empty-big">
        <img src="assets/pip.svg" alt="">
        <h3>Your pipeline is empty</h3>
        <p>Add the first role you're excited about. Pip will keep track of the rest.</p>
        <button class="btn btn-primary" data-act="newJob">${ICON.plus} Add application</button>
      </div>`;
    }
    const jobs = filteredJobs();
    if (state.settings.jobsView === 'table') return jobsTable(jobs);
    return `<div class="board">${F.STATUSES.map(st => {
      const col = jobs.filter(j => j.status === st.id);
      return `<section class="col" data-status="${st.id}" style="--chip:var(--${st.color})">
        <div class="col-head"><i></i>${st.label}<span>${col.length}</span></div>
        ${col.map(jobCard).join('') || '<div class="col-empty">Drop here</div>'}
      </section>`;
    }).join('')}</div>`;
  }

  function jobCard(j) {
    return `<article class="job" draggable="true" data-act="editJob" data-id="${j.id}" tabindex="0">
      <div class="job-top">
        <span class="logo" style="--h:${hue(j.company)}">${esc((j.company || '?').trim()[0]?.toUpperCase() || '?')}</span>
        <div><b>${esc(j.role)}</b><small>${esc(j.company)}</small></div>
        ${j.link ? `<a href="${esc(j.link)}" target="_blank" rel="noopener" aria-label="Open posting">${ICON.link}</a>` : ''}
      </div>
      <div class="job-meta">
        <span class="tag">${j.status === 'wishlist' ? 'Saved ' + ago((j.updated || '').slice(0, 10)) : ago(j.applied)}</span>
        ${j.location ? `<span class="tag">${esc(j.location)}</span>` : ''}
        ${F.needsFollowUp(j) ? '<span class="tag tag-warn">Follow up</span>' : ''}
      </div>
    </article>`;
  }

  function jobsTable(jobs) {
    if (!jobs.length) return '<div class="card empty-big"><h3>No matches</h3><p>Try a different search.</p></div>';
    return `<div class="card table-wrap"><table>
      <thead><tr><th>Company</th><th>Role</th><th>Status</th><th>Applied</th><th>Follow-up</th><th>Source</th><th></th></tr></thead>
      <tbody>${jobs.map(j => `<tr data-act="editJob" data-id="${j.id}">
        <td><div class="cell-co"><span class="logo" style="--h:${hue(j.company)}">${esc((j.company || '?')[0].toUpperCase())}</span>${esc(j.company)}</div></td>
        <td>${esc(j.role)}${j.location ? `<br><small class="hint">${esc(j.location)}</small>` : ''}</td>
        <td><select class="input" data-change="jobStatus" data-id="${j.id}" aria-label="Status">${opts(F.STATUSES.map(s => [s.id, s.label]), j.status)}</select></td>
        <td>${j.applied ? fmtShort(j.applied) : '—'}</td>
        <td>${j.followUp ? `<span class="${F.needsFollowUp(j) ? 'tag tag-warn' : ''}">${fmtShort(j.followUp)}</span>` : '—'}</td>
        <td>${esc(j.source || '—')}</td>
        <td>${j.link ? `<a href="${esc(j.link)}" target="_blank" rel="noopener">Posting ↗</a>` : ''}</td>
      </tr>`).join('')}</tbody></table></div>`;
  }

  function jobModal(id, prefillLink) {
    const j = state.jobs.find(x => x.id === id) || { status: 'applied', applied: dayKey(), source: 'LinkedIn', link: prefillLink || '' };
    const sources = ['LinkedIn', 'Handshake', 'Indeed', 'Company site', 'Referral', 'Career fair', 'Other'];
    openModal({
      title: id ? 'Edit application' : 'New application',
      body: `<div class="autofill">
          <label class="field"><span>Job posting link <em class="af-hint">paste it, and we fill in the rest ✨</em></span>
            <div class="af-row">
              <input class="input" type="url" name="link" placeholder="https://… (LinkedIn, Indeed, Greenhouse, Lever, Workday, any career site)" value="${esc(j.link || '')}">
              <button type="button" class="btn" data-role="autofill">✨ Auto-fill</button>
            </div>
          </label>
          <div class="af-status" aria-live="polite"></div>
        </div>
        <div class="form-grid">
        ${field('Company', `<input class="input" name="company" required placeholder="e.g. Acme Labs" value="${esc(j.company || '')}">`)}
        ${field('Role', `<input class="input" name="role" required placeholder="e.g. Software Engineer Intern" value="${esc(j.role || '')}">`)}
        ${field('Status', `<select class="input" name="status">${opts(F.STATUSES.map(s => [s.id, s.label]), j.status)}</select>`)}
        ${field('Location', `<input class="input" name="location" placeholder="Remote · NYC · Hybrid" value="${esc(j.location || '')}">`)}
        ${field('Date applied', `<input class="input" type="date" name="applied" value="${esc(j.applied || '')}">`)}
        ${field('Follow-up on', `<input class="input" type="date" name="followUp" value="${esc(j.followUp || '')}">`)}
        ${field('Source', `<select class="input" name="source">${opts(sources.map(s => [s, s]), j.source)}</select>`)}
        ${field('Salary / pay', `<input class="input" name="salary" placeholder="$45/hr · $120k" value="${esc(j.salary || '')}">`)}
        ${field('Notes', `<textarea class="input" name="notes" placeholder="Recruiter name, interview prep, referral contact…">${esc(j.notes || '')}</textarea>`, true)}
      </div>`,
      onSubmit(d) {
        const data = {
          company: d.company.trim(), role: d.role.trim(), status: d.status, location: d.location.trim(),
          applied: d.applied, followUp: d.followUp, source: d.source, salary: d.salary.trim(),
          link: /^https?:\/\//i.test(d.link.trim()) ? d.link.trim() : '', notes: d.notes.trim(), updated: new Date().toISOString()
        };
        if (!data.applied && data.status !== 'wishlist') data.applied = dayKey();
        if (!id && !data.followUp && data.status !== 'wishlist') data.followUp = addDays(data.applied, 7); // default nudge in a week
        if (id) Object.assign(j, data);
        else state.jobs.push({ id: uid(), ...data });
        commit(id ? 'Application updated' : 'Application added 🚀');
      },
      onDelete: id ? () => { state.jobs = state.jobs.filter(x => x.id !== id); commit('Application deleted'); } : null,
      onOpen: form => {
        bindAutofill(form);
        if (prefillLink) runAutofill(form, true);
      }
    });
  }

  /* ---------- link auto-fill ---------- */
  const AF_FIELDS = ['role', 'company', 'location', 'salary', 'source'];

  function bindAutofill(form) {
    const link = form.elements.link;
    link.addEventListener('paste', () => setTimeout(() => runAutofill(form, true), 0));
    link.addEventListener('change', () => { if (link.dataset.done !== link.value) runAutofill(form, false); });
    form.querySelector('[data-role="autofill"]').addEventListener('click', () => runAutofill(form, true));
    // a field the user edits is theirs — never overwrite it again
    AF_FIELDS.forEach(k => form.elements[k]?.addEventListener('input', e => { delete e.target.dataset.auto; e.target.dataset.touched = '1'; }));
    form.elements.source.addEventListener('change', e => { e.target.dataset.touched = '1'; });
    form.addEventListener('click', async e => {
      if (!e.target.closest('[data-role="grant"]')) return;
      if (await FJ.requestPageAccess()) runAutofill(form, false);
    });
  }

  async function runAutofill(form, gesture) {
    const link = form.elements.link;
    const url = link.value.trim();
    const status = form.querySelector('.af-status');
    const btn = form.querySelector('[data-role="autofill"]');
    if (!url) { status.className = 'af-status'; status.textContent = ''; return; }
    if (!FJ.fromUrl(url)) { status.className = 'af-status warn'; status.textContent = "That doesn't look like a web link."; return; }

    let canRead = await FJ.canReadPages();
    // first time in the extension: ask once (needs the paste/click gesture)
    if (!canRead && FJ.isExt() && gesture && !state.settings.askedPageAccess) {
      state.settings.askedPageAccess = true; F.save(state); lastSaved = JSON.stringify(state);
      canRead = await FJ.requestPageAccess();
    }
    link.dataset.done = url;
    status.className = 'af-status loading';
    status.innerHTML = '<i class="spin"></i> Reading the job posting…';
    btn.disabled = true;
    const res = await FJ.lookup(url, { readPage: canRead });
    btn.disabled = false;
    if (link.value.trim() !== url) return; // user changed the link meanwhile

    const filled = [];
    for (const k of AF_FIELDS) {
      const el = form.elements[k], v = res.fields[k];
      if (!el || !v) continue;
      if (el.value.trim() && el.dataset.auto !== '1' && !(k === 'source' && !el.dataset.touched)) continue;
      el.value = v; el.dataset.auto = '1';
      el.classList.remove('af-flash'); void el.offsetWidth; el.classList.add('af-flash');
      if (k !== 'source') filled.push(k === 'role' ? 'role' : k);
    }
    link.value = res.fields.link || url;
    const notes = form.elements.notes;
    const extra = [res.extra.type && res.extra.type[0].toUpperCase() + res.extra.type.slice(1), res.extra.posted && 'Posted ' + fmtShort(res.extra.posted)].filter(Boolean).join(' · ');
    if (extra && !notes.value.trim()) { notes.value = extra; filled.push('details'); }

    const list = filled.length ? filled.join(', ').replace(/, ([^,]*)$/, ' and $1') : '';
    const grant = '<button type="button" class="linkish" data-role="grant">Allow Frostbyte to read job pages</button>';
    if (res.quality === 'full') {
      status.className = 'af-status ok';
      status.textContent = `✓ Filled ${list} from ${res.via}. Double-check and hit Save.`;
    } else if (FJ.isExt() && !canRead) {
      status.className = 'af-status warn';
      status.innerHTML = `${list ? `Filled ${esc(list)} from the link. ` : ''}${grant} to fill in the role and location automatically.`;
    } else if (!FJ.isExt()) {
      status.className = 'af-status warn';
      status.textContent = `${list ? `Filled ${list} from the link. ` : ''}Websites can't read other sites, so the Chrome extension version does full auto-fill. Fill the rest in below.`;
    } else {
      status.className = 'af-status warn';
      status.textContent = `${list ? `Filled ${list}. ` : ''}That page didn't share its details (it may need a login). Fill in the rest below.`;
    }
    if (!form.elements.role.value) form.elements.role.focus();
  }

  function moveJob(id, status) {
    const j = state.jobs.find(x => x.id === id);
    if (!j || j.status === status) return;
    j.status = status;
    j.updated = new Date().toISOString();
    if (status !== 'wishlist' && !j.applied) j.applied = dayKey();
    commit(status === 'offer' ? 'An offer! 🎉 Congratulations!' : `Moved to ${statusOf(status).label}`);
  }

  function bindBoardDnD() {
    const board = $('.board');
    if (!board) return;
    board.addEventListener('dragstart', e => {
      const card = e.target.closest('.job');
      if (!card) return;
      e.dataTransfer.setData('text/plain', card.dataset.id);
      e.dataTransfer.effectAllowed = 'move';
      requestAnimationFrame(() => card.classList.add('dragging'));
    });
    board.addEventListener('dragend', e => e.target.closest('.job')?.classList.remove('dragging'));
    board.addEventListener('dragover', e => {
      const col = e.target.closest('.col');
      if (!col) return;
      e.preventDefault();
      board.querySelectorAll('.drag-over').forEach(c => c !== col && c.classList.remove('drag-over'));
      col.classList.add('drag-over');
    });
    board.addEventListener('dragleave', e => {
      const col = e.target.closest('.col');
      if (col && !col.contains(e.relatedTarget)) col.classList.remove('drag-over');
    });
    board.addEventListener('drop', e => {
      const col = e.target.closest('.col');
      if (!col) return;
      e.preventDefault();
      col.classList.remove('drag-over');
      moveJob(e.dataTransfer.getData('text/plain'), col.dataset.status);
    });
  }

  function exportCsv() {
    const cols = ['company', 'role', 'status', 'location', 'applied', 'followUp', 'source', 'salary', 'link', 'notes'];
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [cols.join(','), ...state.jobs.map(j => cols.map(c => q(c === 'status' ? statusOf(j.status).label : j[c])).join(','))].join('\n');
    download(`frostbyte-applications-${dayKey()}.csv`, csv, 'text/csv');
  }

  function download(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ============================================================
     JOB FEED (resume-matched, refreshed daily)
     ============================================================ */
  const FF = window.FrostFeed;
  const FB = window.FrostBridge;
  let feed = null;           // cached feed object from storage
  let feedLoading = false;
  let feedTab = 'best';
  let feedQuery = '';
  let feedNewOnly = false;
  let pageAccess = null;     // extension host permission granted?

  async function loadFeed() {
    feed = await F.getKey(FF.FEED_KEY);
    if (!feed && window.FROST_DEMO_FEED) feed = window.FROST_DEMO_FEED;
    pageAccess = FJ.isExt() ? await FJ.canReadPages() : null;
  }
  F.onKey(FF.FEED_KEY, v => { feed = v; feedLoading = false; if (view === 'feed') render(); else renderChrome(); });

  function sinceText(iso) {
    if (!iso) return 'never';
    const m = Math.round((Date.now() - new Date(iso)) / 60000);
    return m < 2 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
  }

  function viewFeed() {
    const p = state.profile;
    const hasResume = !!(p.resumeText || p.skills.length || window.FROST_DEMO_FEED);
    if (!hasResume) return feedOnboarding();
    const items = (feed?.items || [])
      .filter(x => !feedNewOnly || x.isNew)
      .filter(x => !feedQuery || (x.title + ' ' + x.company + ' ' + x.location + ' ' + x.matched.join(' ')).toLowerCase().includes(feedQuery.toLowerCase()));
    if (feedTab === 'new') items.sort((a, b) => (b.posted || '').localeCompare(a.posted || ''));
    const srcCount = Object.keys(feed?.status || {}).length;
    const newCount = (feed?.items || []).filter(x => x.isNew).length;

    return `
    <header class="page-head">
      <div>
        <p class="eyebrow">Job feed</p>
        <h1>Fresh roles that fit you</h1>
        <p class="sub">Matched to ${esc(p.resumeName || 'your resume')} · refreshed daily · ${feed ? `updated ${sinceText(feed.updated)}, ${feed.scanned} postings scanned from ${srcCount} sources` : 'not scanned yet'}</p>
      </div>
      <div class="head-actions">
        <button class="btn" data-act="toggleProfile">⚙ Matching</button>
        <button class="btn btn-primary" data-act="refreshFeed"${feedLoading ? ' disabled' : ''}>${feedLoading ? '<i class="spin"></i> Scanning…' : '↻ Refresh now'}</button>
      </div>
    </header>
    ${feedNotice()}
    <div class="feed-layout${state.settings.profileOpen === false ? ' is-closed' : ''}">
      <div>
        <div class="toolbar">
          <div class="search">${ICON.search}<input class="input" id="feedSearch" type="search" placeholder="Filter by title, company, skill…" value="${esc(feedQuery)}" aria-label="Filter feed"></div>
          <div class="seg">
            <button class="${feedTab === 'best' ? 'is-active' : ''}" data-act="feedTab" data-id="best">Best match</button>
            <button class="${feedTab === 'new' ? 'is-active' : ''}" data-act="feedTab" data-id="new">Newest</button>
          </div>
          <label class="switch"><input type="checkbox" data-change="feedNewOnly"${feedNewOnly ? ' checked' : ''}> New only (${newCount})</label>
        </div>
        <div id="feedList" class="feed-list">${feedList(items)}</div>
      </div>
      <aside class="stack feed-side">
        ${profileCard()}
        ${sourcesCard()}
      </aside>
    </div>`;
  }

  function feedNotice() {
    if (window.FROST_DEMO_FEED && !FJ.isExt()) return `<div class="notice">These are <b>sample matches</b> so you can see how the feed looks. Install the Chrome extension to get your real daily feed: browsers don't let regular websites read other job sites.</div>`;
    if (FJ.isExt() && !pageAccess) return `<div class="notice">Frostbyte needs permission to read job boards before it can fetch your feed. <button class="btn btn-sm btn-primary" data-act="grantFeed">Allow access</button></div>`;
    if (!FJ.isExt() && feed && Object.values(feed.status || {}).every(v => v === 'error')) return `<div class="notice">This website version couldn't reach the job boards (browsers block it). The Chrome extension version fetches your feed every day.</div>`;
    return '';
  }

  function feedList(items) {
    if (feedLoading && !feed) return `<div class="card empty-big"><p><i class="spin"></i> Scanning company boards, The Muse and Remotive…</p></div>`;
    if (!feed) return `<div class="card empty-big"><img src="assets/pip.svg" alt=""><h3>Ready when you are</h3><p>Hit “Refresh now” to scan today's postings. After that, Frostbyte checks for new ones automatically every day.</p><button class="btn btn-primary" data-act="refreshFeed">↻ Find my matches</button></div>`;
    if (!items.length) return `<div class="card empty-big"><h3>No matches here</h3><p>Try fewer filters, add more target roles, or follow more companies.</p></div>`;
    return items.map(x => `<article class="card fjob${x.isNew ? ' is-new' : ''}">
      <div class="match ${x.score >= 75 ? 'hi' : x.score >= 55 ? 'mid' : ''}" title="Match score"><b>${x.score}</b><small>% match</small></div>
      <div class="fjob-main">
        <div class="fjob-title"><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a>${x.isNew ? '<span class="chip">New</span>' : ''}</div>
        <div class="fjob-meta"><b>${esc(x.company)}</b>${x.location ? ` · ${esc(x.location)}` : ''}${x.posted ? ` · ${ago(x.posted)}` : ''}${x.salary ? ` · ${esc(x.salary)}` : ''}</div>
        <div class="fjob-skills">${x.why.map(w => `<span class="tag tag-why">${esc(w)}</span>`).join('')}${x.matched.map(s => `<span class="tag">${esc(s)}</span>`).join('')}<span class="fjob-src">via ${esc(x.source)}</span></div>
      </div>
      <div class="fjob-act">
        ${x.saved ? '<span class="tag tag-ok">✓ In tracker</span>' : `<button class="btn btn-sm" data-act="feedSave" data-id="${esc(x.id)}">☆ Save</button>`}
        <a class="btn btn-sm btn-primary" href="${esc(x.url)}" target="_blank" rel="noopener">Apply ↗</a>
        <button class="icon-btn" data-act="feedHide" data-id="${esc(x.id)}" title="Not interested" aria-label="Hide">${ICON.x}</button>
      </div>
    </article>`).join('');
  }

  function profileCard() {
    const p = state.profile;
    const chips = (list, act) => list.map((s, i) => `<span class="pchip">${esc(s)}<button data-act="${act}" data-id="${i}" aria-label="Remove ${esc(s)}">×</button></span>`).join('');
    return `<section class="card">
      <div class="card-head"><h2>Matching profile</h2><label class="hint linkish-label">Replace resume<input type="file" accept=".pdf,.txt,.md,text/plain,application/pdf" data-change="resumeFile" hidden></label></div>
      <div class="pgroup"><span>Target roles</span><div class="pchips">${chips(p.roles, 'roleDel')}<form data-form="roleAdd" class="pchip-add"><input name="v" placeholder="+ add role" aria-label="Add role"></form></div></div>
      <div class="pgroup"><span>Skills from your resume (${p.skills.length})</span><div class="pchips">${chips(p.skills, 'skillDel')}<form data-form="skillAdd" class="pchip-add"><input name="v" placeholder="+ add skill" list="skillList" aria-label="Add skill"></form></div>
        <datalist id="skillList">${FF.SKILLS.map(s => `<option value="${esc(s.label)}">`).join('')}</datalist></div>
      <div class="form-grid tight">
        ${field('Level', `<select class="input" data-change="pLevel">${opts(Object.entries(FF.LEVELS).map(([k, v]) => [k, v.label]), p.level)}</select>`)}
        ${field('Posted within', `<select class="input" data-change="pAge">${opts([['3', '3 days'], ['7', '7 days'], ['14', '14 days'], ['30', '30 days']], String(p.maxAgeDays))}</select>`)}
        ${field('Locations (comma separated)', `<input class="input" data-change="pLoc" value="${esc(p.locations)}" placeholder="New York, Boston, Austin">`, true)}
      </div>
      <label class="switch" style="margin-top:12px"><input type="checkbox" data-change="pRemote"${p.remoteOk ? ' checked' : ''}> Include remote roles</label>
    </section>`;
  }

  function sourcesCard() {
    const p = state.profile, st = feed?.status || {};
    const count = n => st[n] === undefined ? '' : st[n] === 'error' ? '<span class="src-err">couldn\'t load</span>' : `<span class="hint">${st[n]} jobs</span>`;
    const info = FF.SOURCE_INFO;
    return `<section class="card">
      <div class="card-head"><h2>Where jobs come from</h2><span class="hint">reputable sources only</span></div>
      <ul class="sources">
        <li><div><b>${info[0].name}</b> <span class="chip" style="--chip:var(--good)">${info[0].trust}</span><p>${info[0].about}</p></div></li>
      </ul>
      <div class="pchips companies">${p.companies.map((c, i) => `<span class="pchip">${esc(c.name)} ${count(c.name)}<button data-act="coDel" data-id="${i}" aria-label="Unfollow ${esc(c.name)}">×</button></span>`).join('')}</div>
      <form data-form="coAdd" class="co-add"><input class="input" name="v" placeholder="Follow a company: paste any job link from its Greenhouse, Lever or Ashby board" aria-label="Follow company"><button class="btn btn-sm">Follow</button></form>
      <ul class="sources">${info.slice(1).map(s => `<li>
        <label class="switch"><input type="checkbox" data-change="src" data-id="${s.id}"${p.sources[s.id] ? ' checked' : ''}></label>
        <div><b><a href="${s.url}" target="_blank" rel="noopener">${s.name}</a></b> <span class="chip" style="--chip:var(--c2)">${s.trust}</span> ${count(s.name)}<p>${s.about}</p></div></li>`).join('')}</ul>
      <p class="hint fine">🛡 Postings with common scam signs (upfront fees, "interview on Telegram", check deposits) are filtered out${feed?.flagged ? `: ${feed.flagged} removed on the last scan` : ''}. Your resume is only read on this device.</p>
    </section>`;
  }

  function feedOnboarding() {
    return `
    <header class="page-head"><div><p class="eyebrow">Job feed</p><h1>Fresh roles, matched to your resume</h1>
      <p class="sub">Upload your resume once. Every day Frostbyte scans reputable job boards and ranks new postings by how well they fit you. It's free and private.</p></div></header>
    <div class="feed-layout">
      <section class="card onboard">
        <label class="drop" id="dropZone">
          <input type="file" accept=".pdf,.txt,.md,text/plain,application/pdf" data-change="resumeFile" hidden>
          <img src="assets/pip.svg" alt="">
          <b>Drop your resume here</b>
          <span>PDF or text file · read on your device, never uploaded</span>
          <span class="btn btn-primary">Choose file</span>
        </label>
        <p class="or">or paste it</p>
        <form data-form="resumePaste"><textarea class="input" name="text" rows="6" placeholder="Paste your resume text…"></textarea><button class="btn btn-primary" style="margin-top:10px">Find my matches</button></form>
      </section>
      <aside class="stack">${sourcesCard()}</aside>
    </div>`;
  }

  async function readResumeFile(file) {
    if (!file) return;
    if (file.size > 8e6) { toast('That file is too big (max 8 MB)'); return; }
    let text = '';
    try {
      if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
        toast('Reading your PDF…');
        const pdfjs = await import(new URL('lib/pdfjs/pdf.min.mjs', location.href).href);
        pdfjs.GlobalWorkerOptions.workerSrc = new URL('lib/pdfjs/pdf.worker.min.mjs', location.href).href;
        const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
        for (let i = 1; i <= Math.min(pdf.numPages, 6); i++) {
          const c = await (await pdf.getPage(i)).getTextContent();
          text += c.items.map(it => it.str + (it.hasEOL ? '\n' : ' ')).join('') + '\n';
        }
      } else text = await file.text();
    } catch (e) { toast("Couldn't read that file. Try pasting the text instead"); return; }
    setResume(text, file.name);
  }

  function setResume(text, name) {
    text = String(text || '').replace(/\s+\n/g, '\n').trim();
    if (text.length < 80) { toast('That resume looks empty. Try pasting the text'); return; }
    const p = state.profile;
    p.resumeText = text.slice(0, 40000);
    p.resumeName = name || 'pasted resume';
    p.skills = FF.extractSkills(text);
    if (!p.roles.length) p.roles = FF.guessRoles(text);
    commit(`Found ${p.skills.length} skills in your resume ✨`);
    refreshFeed();
  }

  async function refreshFeed() {
    if (feedLoading) return;
    if (FJ.isExt() && !pageAccess) {
      pageAccess = await FJ.requestPageAccess();
      if (!pageAccess) { render(); return; }
    }
    feedLoading = true; if (view === 'feed') render();
    try {
      if (FJ.isExt()) {
        const r = await chrome.runtime.sendMessage({ type: 'refreshFeed' });
        if (r?.skipped === 'no permission') toast('Allow access first');
      } else {
        feed = await FF.refresh(state, { manual: true });
      }
    } catch (e) { toast('Refresh failed. Check your connection'); }
    feedLoading = false;
    if (view === 'feed') render();
  }

  async function patchFeed(fn) {
    if (!feed) return;
    fn(feed);
    await F.setKey(FF.FEED_KEY, feed);
    if (view === 'feed') { $('#feedList').innerHTML = feedList(currentFeedItems()); }
  }
  function currentFeedItems() {
    const items = (feed?.items || []).filter(x => !feedNewOnly || x.isNew)
      .filter(x => !feedQuery || (x.title + ' ' + x.company + ' ' + x.location + ' ' + x.matched.join(' ')).toLowerCase().includes(feedQuery.toLowerCase()));
    if (feedTab === 'new') items.sort((a, b) => (b.posted || '').localeCompare(a.posted || ''));
    return items;
  }

  /* ---------- Claude connection (settings card) ---------- */
  function claudeCard() {
    const b = state.settings.bridge || {};
    const recent = (state.activity || []).slice(0, 6);
    return `<section class="card claude-card">
      <h2>🤖 Connect Claude</h2>
      <p>Let Claude update Frostbyte while you work together. It can check off tasks you finish, log applications, move goals forward and tell you what's left today. It runs on your own computer and it's free.</p>
      ${FJ.isExt() ? '' : '<div class="notice">The Claude connection works in the Chrome extension version.</div>'}
      <ol class="steps">
        <li>In the Frostbyte folder, run <code>node mcp/frostbyte-mcp.mjs --setup</code> (needs <a href="https://nodejs.org" target="_blank" rel="noopener">Node.js</a>).</li>
        <li>Copy the config it prints into <b>Claude Desktop → Settings → Developer → Edit Config</b> (or run the <code>claude mcp add</code> line for Claude Code), then restart Claude.</li>
        <li>Paste your connection code below and switch on sync.</li>
      </ol>
      <div class="form-grid">
        ${field('Connection code', `<input class="input" data-change="bridgeToken" value="${esc(b.token || '')}" placeholder="fb-…" autocomplete="off" spellcheck="false">`)}
        ${field('Port', `<input class="input" type="number" data-change="bridgePort" value="${b.port || 47613}">`)}
      </div>
      <div class="accent-row">
        <label class="switch"><input type="checkbox" data-change="bridgeOn"${b.enabled ? ' checked' : ''}${FJ.isExt() ? '' : ' disabled'}> Sync with Claude</label>
        <span class="bridge-status" id="bridgeStatus"></span>
        <button class="btn btn-sm" data-act="bridgeSync" style="margin-left:auto"${b.enabled ? '' : ' disabled'}>Sync now</button>
      </div>
      <p class="hint fine">Try asking Claude: “What's on my Frostbyte list today?”, “I just applied to Figma's design intern role, log it”, or “we finished my resume, check it off”.</p>
      ${recent.length ? `<div class="activity"><b>Recent changes from Claude</b>${recent.map(a => `<div><span>${esc(a.text)}</span><small>${sinceText(a.at)}</small></div>`).join('')}</div>` : ''}
    </section>`;
  }

  async function paintBridgeStatus() {
    const el = $('#bridgeStatus');
    if (!el) return;
    const b = state.settings.bridge || {};
    if (!b.enabled) { el.innerHTML = '<i class="dot off"></i> Off'; return; }
    const s = await F.getKey(FB.STATUS_KEY) || {};
    el.innerHTML = s.ok ? `<i class="dot on"></i> Connected · synced ${sinceText(s.lastSync)}` : s.error ? `<i class="dot err"></i> ${esc(s.error)}` : '<i class="dot"></i> Waiting for first sync…';
  }
  F.onKey(FB.STATUS_KEY, () => paintBridgeStatus());

  /* ============================================================
     SETTINGS
     ============================================================ */
  function viewSettings() {
    const s = state.settings;
    return `
    <header class="page-head">
      <div><p class="eyebrow">Settings</p><h1>Make it yours</h1><p class="sub">Themes, break dates and backups. Everything is stored locally on this device.</p></div>
    </header>
    <div class="settings">
      <section class="card">
        <h2>Theme</h2><p>Pick a vibe. You can also set your own accent color.</p>
        <div class="themes">${F.THEMES.map(t => `<button class="theme-opt${t.id === s.theme ? ' is-active' : ''}" data-act="setTheme" data-id="${t.id}">
          <div class="sw">${t.swatch.map(c => `<i style="background:${c}"></i>`).join('')}</div><span>${t.name}</span></button>`).join('')}</div>
        <div class="accent-row">
          <label class="switch"><input type="checkbox" data-change="useAccent"${s.accent ? ' checked' : ''}> Custom accent</label>
          <input type="color" data-change="accent" value="${esc(s.accent || '#7dd3fc')}" aria-label="Accent color"${s.accent ? '' : ' disabled'}>
          <label class="switch" style="margin-left:auto"><input type="checkbox" data-change="snow"${s.snow ? ' checked' : ''}> Falling snow</label>
        </div>
      </section>

      ${claudeCard()}

      <section class="card">
        <h2>Profile &amp; break</h2><p>Used for greetings, the countdown and goal pacing.</p>
        <div class="form-grid">
          ${field('Your name', `<input class="input" data-change="name" value="${esc(s.name)}" placeholder="What should Pip call you?">`, true)}
          ${field('Break starts', `<input class="input" type="date" data-change="breakStart" value="${esc(s.breakStart)}">`)}
          ${field('Break ends', `<input class="input" type="date" data-change="breakEnd" value="${esc(s.breakEnd)}">`)}
        </div>
      </section>

      <section class="card">
        <h2>Backup &amp; data</h2><p>Export a JSON backup, move it to another computer, or start fresh.</p>
        <div class="btn-row">
          <button class="btn" data-act="exportJson">${ICON.download} Export backup</button>
          <label class="btn">Import backup<input type="file" accept="application/json" data-change="importJson" hidden></label>
          <button class="btn btn-danger" data-act="reset">Reset everything</button>
        </div>
      </section>
    </div>`;
  }

  /* ============================================================
     MODAL
     ============================================================ */
  function openModal({ title, body, onSubmit, onDelete, onOpen }) {
    const m = $('#modal');
    m.innerHTML = `<div class="modal-backdrop" data-act="closeModal"></div>
      <form class="modal-card" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <header><h2>${esc(title)}</h2><button type="button" class="icon-btn" data-act="closeModal" aria-label="Close">${ICON.x}</button></header>
        <div class="modal-body">${body}</div>
        <footer>${onDelete ? '<button type="button" class="btn btn-danger" data-role="del">Delete</button>' : ''}
          <span class="spacer"></span>
          <button type="button" class="btn" data-act="closeModal">Cancel</button>
          <button class="btn btn-primary">Save</button></footer>
      </form>`;
    m.hidden = false;
    requestAnimationFrame(() => m.classList.add('open'));
    const form = m.querySelector('form');
    form.addEventListener('submit', e => {
      e.preventDefault();
      onSubmit(Object.fromEntries(new FormData(form)));
      closeModal();
    });
    m.querySelector('[data-role="del"]')?.addEventListener('click', () => {
      if (confirm('Delete this permanently?')) { onDelete(); closeModal(); }
    });
    setTimeout(() => form.querySelector('input, select, textarea')?.focus(), 60);
    onOpen?.(form);
  }
  function closeModal() {
    const m = $('#modal');
    m.classList.remove('open');
    setTimeout(() => { m.hidden = true; m.innerHTML = ''; }, 220);
  }

  /* ============================================================
     RENDER + ROUTING
     ============================================================ */
  function renderChrome() {
    F.applyTheme(state);
    document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('is-active', a.dataset.nav === view));
    const due = state.jobs.filter(F.needsFollowUp).length;
    const badge = $('#followBadge');
    badge.hidden = !due; badge.textContent = due;
    const fb = $('#feedBadge'), fn = (feed?.items || []).filter(x => x.isNew && x.score >= 55).length;
    fb.hidden = !fn; fb.textContent = fn;
    const b = F.breakInfo(state);
    $('#miniBreak').innerHTML = b.phase === 'during'
      ? `<b>${b.left}</b><p>days of break left</p><div class="bar"><span style="width:${b.pct}%"></span></div>`
      : b.phase === 'before' ? `<b>${b.untilStart}</b><p>days until break</p><div class="bar"><span style="width:0"></span></div>`
        : `<b>Done ✓</b><p>break complete</p><div class="bar"><span style="width:100%"></span></div>`;
    $('#themeDots').innerHTML = F.THEMES.map(t =>
      `<button class="dot-btn${t.id === state.settings.theme ? ' is-active' : ''}" data-act="setTheme" data-id="${t.id}" title="${t.name}" aria-label="${t.name} theme" style="background:linear-gradient(135deg, ${t.swatch[0]} 50%, ${t.swatch[1]} 50%)"></button>`).join('');
    snow(state.settings.snow);
  }

  function render() {
    renderChrome();
    const main = $('#view');
    const html = { today: viewToday, goals: viewGoals, jobs: viewJobs, feed: viewFeed, settings: viewSettings }[view]();
    const focusId = document.activeElement?.id;
    main.innerHTML = html;
    if (view === 'jobs') bindBoardDnD();
    if (view === 'settings') paintBridgeStatus();
    if (view === 'feed') { bindDrop(); if (FJ.isExt() && feed?.newCount) chrome.runtime.sendMessage({ type: 'clearBadge' }).catch(() => {}); }
    if (focusId === 'feedSearch') { const s = $('#feedSearch'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
    if (focusId === 'jobSearch') { const s = $('#jobSearch'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
  }

  function route() {
    const [v, sub] = (location.hash.slice(1) || 'today').split('/');
    const next = ['today', 'goals', 'jobs', 'feed', 'settings'].includes(v) ? v : 'today';
    const changed = next !== view;
    view = next;
    render();
    if (changed) { window.scrollTo({ top: 0 }); $('#view').focus({ preventScroll: true }); }
    if (sub === 'new') {
      history.replaceState(null, '', '#' + view);
      if (view === 'jobs') jobModal(); else if (view === 'goals') goalModal();
    }
  }

  function bindDrop() {
    const z = $('#dropZone');
    if (!z) return;
    ['dragenter', 'dragover'].forEach(ev => z.addEventListener(ev, e => { e.preventDefault(); z.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => z.addEventListener(ev, () => z.classList.remove('over')));
    z.addEventListener('drop', e => { e.preventDefault(); readResumeFile(e.dataTransfer.files[0]); });
  }

  let snowOn = null;
  function snow(on) {
    if (on === snowOn) return;
    snowOn = on;
    const el = $('#snow');
    el.innerHTML = on ? Array.from({ length: 34 }, () => {
      const s = (Math.random() * 3 + 2).toFixed(1);
      return `<i style="left:${(Math.random() * 100).toFixed(1)}%;--s:${s}px;--o:${(Math.random() * .25 + .1).toFixed(2)};--d:${(Math.random() * 14 + 12).toFixed(1)}s;--delay:-${(Math.random() * 26).toFixed(1)}s;--x:${(Math.random() * 80 - 40).toFixed(0)}px"></i>`;
    }).join('') : '';
  }

  /* ============================================================
     EVENTS (delegated)
     ============================================================ */
  const actions = {
    toggleHabit: id => { F.toggleHabit(state, id); commit(); },
    delHabit: id => { state.habits = state.habits.filter(h => h.id !== id); commit('Habit removed'); },
    toggleTask: id => {
      const t = state.tasks.find(x => x.id === id);
      t.done = !t.done; t.doneOn = t.done ? dayKey() : null;
      commit(t.done ? 'Nice! ✓' : null);
    },
    delTask: id => { state.tasks = state.tasks.filter(t => t.id !== id); commit('Task removed'); },
    newGoal: () => goalModal(),
    editGoal: id => goalModal(id),
    goalStep: (id, el) => {
      const g = state.goals.find(x => x.id === id);
      const before = +g.current || 0;
      g.current = Math.max(0, before + Number(el.dataset.n));
      commit(before < g.target && g.current >= g.target ? `Goal complete: ${g.title} 🎉` : null);
    },
    newJob: () => jobModal(),
    editJob: id => jobModal(id),
    jobsView: id => { state.settings.jobsView = id; commit(); },
    exportCsv,
    setTheme: id => { state.settings.theme = id; commit(); },
    closeModal,
    refreshFeed: () => refreshFeed(),
    grantFeed: async () => { pageAccess = await FJ.requestPageAccess(); if (pageAccess) refreshFeed(); else render(); },
    toggleProfile: () => { state.settings.profileOpen = state.settings.profileOpen === false; commit(); },
    feedTab: id => { feedTab = id; render(); },
    feedSave: id => {
      const x = feed?.items.find(i => i.id === id); if (!x) return;
      if (!state.jobs.some(j => j.link === x.url)) state.jobs.push({ id: uid(), company: x.company, role: x.title, status: 'wishlist', location: x.location, link: x.url, applied: '', followUp: '', source: /muse/i.test(x.source) ? 'Other' : 'Company site', salary: x.salary || '', notes: `From job feed · ${x.score}% match`, updated: new Date().toISOString() });
      commit('Saved to your wishlist ☆');
      patchFeed(f => { const it = f.items.find(i => i.id === id); if (it) it.saved = true; });
    },
    feedHide: id => {
      state.profile.hidden = [...(state.profile.hidden || []), id].slice(-1000);
      F.save(state); lastSaved = JSON.stringify(state);
      patchFeed(f => { f.items = f.items.filter(i => i.id !== id); });
    },
    roleDel: i => { state.profile.roles.splice(+i, 1); commit(); },
    skillDel: i => { state.profile.skills.splice(+i, 1); commit(); },
    coDel: i => { state.profile.companies.splice(+i, 1); commit(); },
    bridgeSync: async () => { if (FJ.isExt()) { const r = await chrome.runtime.sendMessage({ type: 'bridgeSync' }); toast(r?.ok ? (r.applied ? `Applied ${r.applied} update${r.applied > 1 ? 's' : ''} from Claude 🤖` : 'Synced ✓ nothing new') : (r?.error || 'Sync failed')); } },
    exportJson: () => download(`frostbyte-backup-${dayKey()}.json`, JSON.stringify(state, null, 2), 'application/json'),
    reset: () => {
      if (!confirm('Reset all tasks, goals and applications? This cannot be undone.')) return;
      state = F.defaults(); commit('Fresh start ✨');
    }
  };

  document.addEventListener('click', e => {
    if (e.target.closest('a[target="_blank"]')) return; // let posting links open without triggering edit
    const el = e.target.closest('[data-act]');
    if (!el || el.tagName === 'SELECT') return;
    const fn = actions[el.dataset.act];
    if (fn) { e.preventDefault(); fn(el.dataset.id, el, e); }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !$('#modal').hidden) closeModal();
    const card = e.target.closest?.('.job');
    if (card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); jobModal(card.dataset.id); }
    if (e.key === 'n' && !e.metaKey && !e.ctrlKey && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && $('#modal').hidden) {
      if (view === 'jobs') jobModal(); else if (view === 'goals') goalModal();
      else $('[data-form="addTask"] input')?.focus();
      e.preventDefault();
    }
  });

  document.addEventListener('submit', e => {
    const form = e.target.closest('[data-form]');
    if (!form) return;
    e.preventDefault();
    const d = Object.fromEntries(new FormData(form));
    const v = (d.v || '').trim();
    if (form.dataset.form === 'roleAdd' && v) { if (!state.profile.roles.includes(v)) state.profile.roles.push(v); commit(); return; }
    if (form.dataset.form === 'skillAdd' && v) { if (!state.profile.skills.includes(v)) state.profile.skills.push(v); commit(); return; }
    if (form.dataset.form === 'coAdd') {
      const c = FF.companyFromLink(v);
      if (!c) { toast('Paste a job link from boards.greenhouse.io, jobs.lever.co or jobs.ashbyhq.com'); return; }
      if (!state.profile.companies.some(x => x.ats === c.ats && x.slug === c.slug)) state.profile.companies.push(c);
      commit(`Following ${c.name}`); return;
    }
    if (form.dataset.form === 'resumePaste') { setResume(d.text, 'pasted resume'); return; }
    if (form.dataset.form === 'pasteJob') {
      const url = (d.url || '').trim();
      if (!FJ.fromUrl(url)) { toast('Paste a full link starting with https://'); return; }
      form.reset();
      jobModal(null, url);
      return;
    }
    const title = (d.title || '').trim();
    if (!title) return;
    if (form.dataset.form === 'addHabit') state.habits.push({ id: uid(), title, emoji: (d.emoji || '').trim() || '✨' });
    if (form.dataset.form === 'addTask') state.tasks.push({ id: uid(), title, priority: d.priority || 'med', date: dayKey(), done: false });
    commit();
    requestAnimationFrame(() => $(`[data-form="${form.dataset.form}"] input[name="title"]`)?.focus());
  });

  document.addEventListener('paste', e => {
    if (view !== 'jobs' || !$('#modal').hidden) return;
    const inPasteBox = e.target.closest?.('[data-form="pasteJob"]');
    if (!inPasteBox && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    const text = (e.clipboardData?.getData('text') || '').trim();
    if (!FJ.fromUrl(text)) return;
    e.preventDefault();
    if (inPasteBox) e.target.value = '';
    jobModal(null, text);
  });

  document.addEventListener('input', e => {
    if (e.target.id === 'feedSearch') { feedQuery = e.target.value; $('#feedList').innerHTML = feedList(currentFeedItems()); }
    if (e.target.id === 'jobSearch') {
      jobQuery = e.target.value;
      $('#jobsBody').innerHTML = jobsBody();
      bindBoardDnD();
    }
  });

  document.addEventListener('change', async e => {
    const el = e.target.closest('[data-change]');
    if (!el) return;
    const s = state.settings;
    switch (el.dataset.change) {
      case 'jobStatus': moveJob(el.dataset.id, el.value); break;
      case 'resumeFile': readResumeFile(el.files[0]); break;
      case 'feedNewOnly': feedNewOnly = el.checked; $('#feedList').innerHTML = feedList(currentFeedItems()); break;
      case 'pLevel': state.profile.level = el.value; commit('Saved. Refresh to re-rank'); break;
      case 'pAge': state.profile.maxAgeDays = +el.value; commit('Saved. Refresh to re-rank'); break;
      case 'pLoc': state.profile.locations = el.value; commit('Saved. Refresh to re-rank'); break;
      case 'pRemote': state.profile.remoteOk = el.checked; commit(); break;
      case 'src': state.profile.sources[el.dataset.id] = el.checked; commit(); break;
      case 'bridgeToken': s.bridge = { ...(s.bridge || {}), token: el.value.trim() }; commit('Saved'); break;
      case 'bridgePort': s.bridge = { ...(s.bridge || {}), port: +el.value || 47613 }; commit(); break;
      case 'bridgeOn': {
        if (el.checked) {
          if (!(s.bridge?.token)) { el.checked = false; toast('Paste your connection code first'); break; }
          if (!(await FJ.canReadPages()) && !(await FJ.requestPageAccess())) { el.checked = false; toast('Frostbyte needs permission to talk to the connector'); break; }
        }
        s.bridge = { ...(s.bridge || {}), enabled: el.checked }; await commit(el.checked ? 'Claude sync on 🤖' : 'Claude sync off');
        if (el.checked) actions.bridgeSync();
        break;
      }
      case 'name': s.name = el.value.trim(); commit('Saved'); break;
      case 'breakStart': case 'breakEnd':
        if (el.value) { s[el.dataset.change] = el.value; if (s.breakEnd < s.breakStart) s.breakEnd = s.breakStart; commit('Break dates saved'); }
        break;
      case 'useAccent': s.accent = el.checked ? ($('[data-change="accent"]').value || '#7dd3fc') : ''; commit(); break;
      case 'accent': s.accent = el.value; commit(); break;
      case 'snow': s.snow = el.checked; commit(); break;
      case 'importJson': {
        const file = el.files[0];
        if (!file) return;
        try {
          const data = JSON.parse(await file.text());
          if (!data || !Array.isArray(data.jobs)) throw new Error('bad');
          state = F.migrate(data); commit('Backup restored ✓');
        } catch { toast('That file is not a Frostbyte backup'); }
        break;
      }
    }
  });

  // live accent preview while dragging the color picker
  document.addEventListener('input', e => {
    if (e.target.matches('[data-change="accent"]')) { state.settings.accent = e.target.value; F.applyTheme(state); }
  });

  // refresh at midnight so habits reset without reloading
  let today = dayKey();
  setInterval(() => { if (dayKey() !== today) { today = dayKey(); render(); } }, 60_000);

  window.addEventListener('hashchange', route);
  await loadFeed();
  route();
  if (FJ.isExt() && state.settings.bridge?.enabled) chrome.runtime.sendMessage({ type: 'bridgeSync' }).catch(() => {});
})();
