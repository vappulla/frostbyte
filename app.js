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
    const prevStatus = new Map(state.jobs.map(j => [j.id, j.status]));
    state = F.migrate(next);
    render();
    // cheer for stage changes made elsewhere (popup, Claude)
    const moved = state.jobs.filter(j => j.status !== 'wishlist' && prevStatus.get(j.id) !== j.status);
    if (moved.length && window.FrostCheer) FrostCheer.forStatus(state, moved[moved.length - 1].status, moved[moved.length - 1]);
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
        <h1>${F.greeting()}, ${esc(name)} ${esc(F.periodOf(state).emoji)}</h1>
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
      ${x.via ? `<span class="tag tag-ai" title="Added or completed by ${esc(viaName(x.via))}">🤖 ${esc(viaName(x.via))}</span>` : ''}
      ${carried ? `<span class="tag">from ${fmtShort(x.date)}</span>` : ''}
      <button class="icon-btn" data-act="delTask" data-id="${x.id}" aria-label="Delete task">${ICON.x}</button>
    </li>`;
  }

  function breakCard() {
    const b = F.breakInfo(state);
    const { breakStart: a, breakEnd: e } = state.settings;
    const big = b.phase === 'before' ? b.untilStart : b.phase === 'after' ? '✓' : b.left;
    const P = F.periodOf(state);
    const label = b.phase === 'before' ? `day${b.untilStart === 1 ? '' : 's'} until ${esc(P.name)}`
      : b.phase === 'after' ? `${esc(P.name)} complete, nice work` : `day${b.left === 1 ? '' : 's'} left in ${esc(P.name)}`;
    return `<section class="card break-card">
      <span class="flake" aria-hidden="true">${esc(P.emoji)}</span>
      <div class="card-head"><h2>${esc(P.emoji)} ${esc(P.name)}</h2><a href="#settings" class="hint">Change season</a></div>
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
    const inbox = feed.items.filter(x => !trackedStatus(x)).sort((a, b) => b.score - a.score);
    const top = inbox.slice(0, 3);
    if (!top.length) return '';
    return `<section class="card"><div class="card-head"><h2>Top matches · ${inbox.length} in inbox</h2><a class="hint" href="#feed">See all →</a></div>
      ${top.map(x => `<div class="mini-goal"><div class="row"><span><b>${x.score}%</b> · ${esc(x.title)}</span></div><span class="hint">${esc(x.company)}${x.location ? ' · ' + esc(x.location) : ''}</span></div>`).join('')}</section>`;
  }
  const viaName = v => v === 'claude' ? 'Claude' : v;
  function claudeMini() {
    const a = (state.activity || []).slice(0, 4);
    if (!a.length) return '';
    return `<section class="card"><div class="card-head"><h2>🤖 From your AI agent</h2><a class="hint" href="#settings">Settings</a></div>
      <div class="activity">${a.map(x => `<div><span><b>${esc(viaName(x.via))}:</b> ${esc(x.text)}</span><small>${sinceText(x.at)}</small></div>`).join('')}</div></section>`;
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
        <p class="eyebrow">${esc(F.periodOf(state).name)} goals</p>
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
        ${j.visa ? `<span class="tag visa-${j.visa}" title="${FJ.VISA_LABEL[j.visa]}">${FJ.VISA_LABEL[j.visa].split(' ')[0]}</span>` : ''}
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
          <input type="hidden" name="visa" value="${esc(j.visa || '')}">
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
          link: /^https?:\/\//i.test(d.link.trim()) ? d.link.trim() : '', notes: d.notes.trim(), visa: d.visa || '', updated: new Date().toISOString()
        };
        if (!data.applied && data.status !== 'wishlist') data.applied = dayKey();
        if (!id && !data.followUp && data.status !== 'wishlist') data.followUp = addDays(data.applied, 7); // default nudge in a week
        const before = id ? j.status : null;
        if (id) Object.assign(j, data);
        else state.jobs.push({ id: uid(), ...data });
        const changed = data.status !== before && data.status !== 'wishlist';
        commit(changed ? null : id ? 'Application updated' : 'Saved to wishlist ☆');
        if (changed) FrostCheer.forStatus(state, data.status, data);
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
    form.elements.visa.value = res.extra.visa || '';
    const visaNote = res.extra.visa ? ` ${FJ.VISA_LABEL[res.extra.visa]}.` : '';

    const list = filled.length ? filled.join(', ').replace(/, ([^,]*)$/, ' and $1') : '';
    const grant = '<button type="button" class="linkish" data-role="grant">Allow Frostbyte to read job pages</button>';
    if (res.quality === 'full') {
      status.className = 'af-status ok';
      status.textContent = `✓ Filled ${list} from ${res.via}.${visaNote} Double-check and hit Save.`;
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
    commit();
    if (status === 'wishlist') toast('Moved to Wishlist'); else FrostCheer.forStatus(state, status, j);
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
  let feedTab = 'new', feedTabChosen = false;
  let feedSort = 'score';
  let feedQuery = '';
  let feedLimit = 25;
  let feedSource = 'all';
  const expandedCos = new Set();
  const srcFamily = x => /GitHub/i.test(x.source) ? 'github' : /Muse/i.test(x.source) ? 'muse' : /Remotive/i.test(x.source) ? 'remotive' : 'company';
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
    const c = feedCounts();
    if (!feedTabChosen) feedTab = c.new ? 'new' : 'inbox';
    const srcCount = Object.keys(feed?.status || {}).length;
    const tabs = [['new', 'New', c.new], ['inbox', 'Inbox', c.inbox], ['saved', 'Saved', c.saved], ['applied', 'Applied', c.applied]];

    return `
    <header class="page-head">
      <div>
        <p class="eyebrow">Job feed</p>
        <h1>Fresh roles that fit you</h1>
        <p class="sub">Matched to ${esc(p.resumeName || 'your resume')} · ${feed ? `last scan ${sinceText(feed.updated)}: ${feed.scanned} postings from ${srcCount} sources, ${feed.added ?? 0} new` : 'not scanned yet'}. Matches stay in your inbox until you act on them.</p>
      </div>
      <div class="head-actions">
        <button class="btn" data-act="toggleProfile">⚙ Matching</button>
        <button class="btn btn-primary" data-act="refreshFeed"${feedLoading ? ' disabled' : ''}>${feedLoading ? '<i class="spin"></i> Scanning…' : '↻ Refresh now'}</button>
      </div>
    </header>
    ${feedNotice()}
    ${scanReport()}
    <div class="feed-layout${state.settings.profileOpen === false ? ' is-closed' : ''}">
      <div>
        <div class="ftabs" role="tablist">${tabs.map(([id, label, n]) => `<button role="tab" class="${feedTab === id ? 'is-active' : ''}" data-act="feedTab" data-id="${id}">${label}<span>${n}</span></button>`).join('')}</div>
        <div class="toolbar">
          <div class="search">${ICON.search}<input class="input" id="feedSearch" type="search" placeholder="Filter by title, company, skill, location…" value="${esc(feedQuery)}" aria-label="Filter feed"></div>
          <select class="input sort-sel" data-change="feedSort" aria-label="Sort">${opts([['score', 'Best match'], ['date', 'Newest posted']], feedSort)}</select>
          ${feedTab === 'inbox' || feedTab === 'new' ? `<button class="btn btn-sm" data-act="bulkDismiss" title="Clear out weak matches">Dismiss below 50%</button>` : ''}
        </div>
        ${sourceChips()}
        ${visaBar()}
        <div id="feedList" class="feed-list">${feedList()}</div>
      </div>
      <aside class="stack feed-side">
        ${profileCard()}
        ${sourcesCard()}
      </aside>
    </div>`;
  }

  // The tracker is the source of truth: a feed job whose link is in the tracker is Saved (wishlist) or Applied.
  function trackedStatus(x) {
    const j = state.jobs.find(k => k.link === x.url);
    return !j ? null : j.status === 'wishlist' ? 'saved' : 'applied';
  }
  function bucket(x) { return trackedStatus(x) || (x.isNew ? 'new' : 'inbox'); }
  function feedCounts() {
    const c = { new: 0, inbox: 0, saved: 0, applied: 0 };
    for (const x of feed?.items || []) { const b = bucket(x); if ((b === 'new' || b === 'inbox') && visaBlocked(x) && !showVisaHidden) continue; c[b]++; if (b === 'new') c.inbox++; }
    return c;
  }

  // Work-authorization filter (display-time, so changing it is instant)
  function visaBlocked(x) {
    const v = state.profile.visa || 'any';
    return (v === 'need' && (x.visa === 'no' || x.visa === 'citizen')) || (v === 'nocitizen' && x.visa === 'citizen');
  }
  let showVisaHidden = false;
  function currentFeedItems() {
    const q = feedQuery.toLowerCase();
    const items = (feed?.items || []).filter(x => {
      const b = bucket(x);
      if (feedTab === 'inbox' ? !(b === 'inbox' || b === 'new') : b !== feedTab) return false;
      if (!showVisaHidden && !trackedStatus(x) && visaBlocked(x)) return false;
      if (feedSource !== 'all' && srcFamily(x) !== feedSource) return false;
      return !q || (x.title + ' ' + x.company + ' ' + x.location + ' ' + (x.matched || []).join(' ')).toLowerCase().includes(q);
    });
    const grouped = feedSort !== 'date' && (feedTab === 'inbox' || feedTab === 'new');
    items.sort(feedSort === 'date' ? (a, b) => (b.posted || '').localeCompare(a.posted || '') || b.score - a.score
      : grouped ? (a, b) => (b.firstSeen || '').localeCompare(a.firstSeen || '') || b.score - a.score
      : (a, b) => b.score - a.score);
    return items;
  }

  function feedList() {
    if (feedLoading && !feed) return `<div class="card empty-big"><p><i class="spin"></i> Scanning company boards, GitHub lists, The Muse and Remotive…</p></div>`;
    if (!feed) return `<div class="card empty-big"><img src="assets/pip.svg" alt=""><h3>Ready when you are</h3><p>Hit “Refresh now” to scan today's postings. After that Frostbyte checks for new ones every day and keeps them here until you act.</p><button class="btn btn-primary" data-act="refreshFeed">↻ Find my matches</button></div>`;
    const items = currentFeedItems();
    if (!items.length) {
      const msg = { new: ['No new matches since the last scan', 'Everything from earlier scans is waiting in your Inbox.'], inbox: ['Inbox zero 🎉', 'You have gone through every match. New ones arrive with the next daily scan.'], saved: ['Nothing saved yet', 'Tap ☆ Save on a match to keep it here (it also lands in your Job Tracker wishlist).'], applied: ['No applications from the feed yet', 'After you apply, tap “Yes, I applied” and the job moves here and into your tracker.'] }[feedTab];
      return `<div class="card empty-big"><h3>${msg[0]}</h3><p>${msg[1]}</p></div>`;
    }
    // group by the day each job first showed up, so the list reads like a timeline
    // Variety: show at most 2 roles per company (per day group); the rest fold behind "+N more at Company"
    const collapse = feedTab === 'inbox' || feedTab === 'new';
    const seen = {}, extra = {};
    const visible = [];
    for (const x of items) {
      const g = feedSort === 'date' || !collapse ? '' : dayLabel(x.firstSeen);
      const key = g + '|' + (x.company || '').toLowerCase();
      seen[key] = (seen[key] || 0) + 1;
      if (collapse && seen[key] > 2 && !expandedCos.has(key)) { extra[key] = (extra[key] || 0) + 1; continue; }
      visible.push({ x, g, key });
    }
    const shown = visible.slice(0, feedLimit);
    let html = '', lastGroup = '';
    shown.forEach(({ x, g, key }, i) => {
      if (g && g !== lastGroup) { html += `<h3 class="fgroup">${g}</h3>`; lastGroup = g; }
      html += feedCard(x);
      const lastOfCo = !shown.slice(i + 1).some(o => o.key === key);
      if (lastOfCo && extra[key]) html += `<button class="more-co" data-act="expandCo" data-id="${esc(key)}">+${extra[key]} more role${extra[key] > 1 ? 's' : ''} at ${esc(x.company)}</button>`;
      else if (lastOfCo && expandedCos.has(key) && seen[key] > 2) html += `<button class="more-co" data-act="expandCo" data-id="${esc(key)}">Show fewer from ${esc(x.company)}</button>`;
    });
    if (visible.length > feedLimit) html += `<button class="btn more-btn" data-act="feedMore">Show ${Math.min(25, visible.length - feedLimit)} more · ${visible.length - feedLimit} left</button>`;
    return html;
  }

  function dayLabel(d) {
    if (!d) return 'Earlier';
    const n = diffDays(d, dayKey());
    return n <= 0 ? 'Found today' : n === 1 ? 'Found yesterday' : n < 7 ? `Found ${new Date(F.parseDay(d)).toLocaleDateString(undefined, { weekday: 'long' })}` : `Found ${fmtShort(d)}`;
  }

  function feedCard(x) {
    const st = trackedStatus(x);
    const stale = feed?.day && x.lastSeen && diffDays(x.lastSeen, feed.day) >= 2;
    const actions = st === 'applied' ? '<span class="tag tag-ok">✓ Applied</span>'
      : x.opened && !st ? `<span class="ask">Applied?</span><button class="btn btn-sm btn-primary" data-act="feedApplied" data-id="${esc(x.id)}">Yes, I applied</button>`
      : `${st === 'saved' ? `<button class="btn btn-sm" data-act="feedApplied" data-id="${esc(x.id)}">✓ Mark applied</button>` : `<button class="btn btn-sm" data-act="feedSave" data-id="${esc(x.id)}">☆ Save</button>`}
         <a class="btn btn-sm btn-primary" href="${esc(x.url)}" target="_blank" rel="noopener" data-open="${esc(x.id)}">Apply ↗</a>`;
    return `<article class="card fjob${x.isNew && !st ? ' is-new' : ''}${stale ? ' is-stale' : ''}">
      <div class="match ${x.score >= 75 ? 'hi' : x.score >= 55 ? 'mid' : ''}" title="Match score"><b>${x.score}</b><small>% match</small></div>
      <div class="fjob-main">
        <div class="fjob-title"><a href="${esc(x.url)}" target="_blank" rel="noopener" data-open="${esc(x.id)}">${esc(x.title)}</a>${x.isNew && !st ? '<span class="chip">New</span>' : ''}${stale ? `<span class="tag" title="Not in the latest scan">may be closed</span>` : ''}</div>
        <div class="fjob-meta"><b>${esc(x.company)}</b>${x.location ? ` · ${esc(x.location)}` : ''}${x.posted ? ` · posted ${ago(x.posted).toLowerCase()}` : ''}${x.salary ? ` · ${esc(x.salary)}` : ''}</div>
        <div class="fjob-skills">${(x.why || []).map(w => `<span class="tag tag-why">${esc(w)}</span>`).join('')}${x.visa ? `<span class="tag visa-${x.visa}">${FJ.VISA_LABEL[x.visa]}</span>` : ''}${x.category ? `<span class="tag">${esc(x.category)}</span>` : ''}${(x.matched || []).map(s => `<span class="tag">${esc(s)}</span>`).join('')}<span class="fjob-src">via ${esc(x.source)}</span></div>
      </div>
      <div class="fjob-act">${actions}
        ${st === 'applied' ? '' : `<button class="icon-btn" data-act="feedHide" data-id="${esc(x.id)}" title="Not interested" aria-label="Dismiss">${ICON.x}</button>`}
      </div>
    </article>`;
  }

  function scanReport() {
    if (!feed?.status) return '';
    const st = feed.status, err = feed.errors || {};
    const failed = Object.keys(st).filter(k => st[k] === 'error');
    const cats = FF.roleCategories(state.profile.roles);
    const roleWarn = state.profile.sources.github !== false && !cats.size
      ? `<div class="scan-warn">⚠️ Your target roles (${esc(state.profile.roles.join(', ') || 'none')}) don't match any GitHub list category. Add a role like <b>software engineer</b>, <b>data analyst</b>, <b>product manager</b> or <b>hardware engineer</b> under ⚙ Matching.</div>` : '';
    return `<details class="scan-report"${failed.length || roleWarn ? ' open' : ''}>
      <summary>📋 Last scan ${sinceText(feed.updated)}: ${feed.scanned} postings checked, ${feed.kept ?? feed.items.length} matched${failed.length ? ` · <b class="bad">${failed.length} source${failed.length > 1 ? 's' : ''} failed</b>` : ' · all sources OK'}</summary>
      <div class="scan-grid">${Object.entries(st).map(([k, v]) => `<span class="${v === 'error' ? 'bad' : ''}">${v === 'error' ? '✗' : '✓'} ${esc(k)} <small>${v === 'error' ? esc(err[k] || 'couldn\'t load') : `${v} found · ${(feed.keptBySource || {})[k] ?? 0} matched`}</small></span>`).join('')}</div>
      ${roleWarn}
      ${failed.length ? '<button class="btn btn-sm" data-act="refreshFeed">↻ Retry</button>' : ''}
    </details>`;
  }

  function sourceChips() {
    const base = (feed?.items || []).filter(x => { const b = bucket(x); return (feedTab === 'inbox' ? (b === 'inbox' || b === 'new') : b === feedTab) && (showVisaHidden || trackedStatus(x) || !visaBlocked(x)); });
    const n = f => base.filter(x => f === 'all' || srcFamily(x) === f).length;
    const list = [['all', 'All sources'], ['github', '🐙 GitHub lists'], ['company', '🏢 Company boards'], ['muse', 'The Muse'], ['remotive', 'Remotive']];
    return `<div class="src-chips">${list.map(([id, label]) => `<button class="${feedSource === id ? 'is-active' : ''}" data-act="feedSource" data-id="${id}">${label} <span>${n(id)}</span></button>`).join('')}</div>`;
  }

  function visaBar() {
    const v = state.profile.visa || 'any';
    if (v === 'any') return '';
    const hidden = (feed?.items || []).filter(x => !trackedStatus(x) && visaBlocked(x)).length;
    const label = v === 'need' ? 'Needs visa sponsorship' : 'No citizenship/clearance-only roles';
    return `<div class="visa-bar">🛂 <b>${label}</b> · ${hidden ? `${hidden} job${hidden > 1 ? 's' : ''} ${showVisaHidden ? 'shown anyway (marked)' : 'hidden'}` : 'nothing hidden yet'}
      ${hidden ? `<button class="linkish" data-act="toggleVisaHidden">${showVisaHidden ? 'Hide them' : 'Show them'}</button>` : ''}
      <span class="hint">· Jobs that don't mention sponsorship stay visible, so check the posting.</span></div>`;
  }

  function feedNotice() {
    if (window.FROST_DEMO_FEED && !FJ.isExt()) return `<div class="notice">These are <b>sample matches</b> so you can see how the feed looks. Install the Chrome extension to get your real daily feed: browsers don't let regular websites read other job sites.</div>`;
    if (FJ.isExt() && !pageAccess) return `<div class="notice">Frostbyte needs permission to read job boards before it can fetch your feed. <button class="btn btn-sm btn-primary" data-act="grantFeed">Allow access</button></div>`;
    if (!FJ.isExt() && feed && Object.values(feed.status || {}).every(v => v === 'error')) return `<div class="notice">This website version couldn't reach the job boards (browsers block it). The Chrome extension version fetches your feed every day.</div>`;
    return '';
  }

  function trackFromFeed(x, status) {
    let j = state.jobs.find(k => k.link === x.url);
    const now = new Date().toISOString();
    if (j) { j.status = status; j.updated = now; if (status !== 'wishlist' && !j.applied) { j.applied = dayKey(); j.followUp = j.followUp || addDays(dayKey(), 7); } }
    else state.jobs.push({ id: uid(), company: x.company, role: x.title, status, location: x.location, link: x.url, applied: status === 'wishlist' ? '' : dayKey(), followUp: status === 'wishlist' ? '' : addDays(dayKey(), 7), source: /github/i.test(x.source) ? 'Other' : /muse|remotive/i.test(x.source) ? 'Other' : 'Company site', salary: x.salary || '', notes: `From job feed · ${x.score}% match · via ${x.source}`, visa: x.visa || '', updated: now });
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
        ${field('Work authorization', `<select class="input" data-change="pVisa">${opts([['any', 'Show all jobs'], ['nocitizen', 'Hide citizenship / clearance-only jobs'], ['need', 'I need visa sponsorship (F-1, OPT, H-1B…)']], p.visa || 'any')}</select>`, true)}
        ${field('Keep unapplied matches for', `<select class="input" data-change="pKeep">${opts([['14', '14 days'], ['30', '30 days'], ['60', '60 days'], ['90', '90 days']], String(p.keepDays || 30))}</select>`, true)}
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
      <div class="co-head"><b>Following ${p.companies.length} compan${p.companies.length === 1 ? 'y' : 'ies'}</b><button class="btn btn-sm btn-primary" data-act="browseCos">🔎 Browse ${companyDirCount ? companyDirCount.toLocaleString() + ' ' : ''}companies</button></div>
      <div class="pchips companies">${p.companies.slice(0, showAllCos ? 999 : 12).map(c => `<span class="pchip">${esc(c.name)} ${count(c.name)}<button data-act="coDel" data-id="${p.companies.indexOf(c)}" aria-label="Unfollow ${esc(c.name)}">×</button></span>`).join('')}${p.companies.length > 12 ? `<button class="linkish" data-act="toggleAllCos">${showAllCos ? 'show fewer' : `+${p.companies.length - 12} more`}</button>` : ''}</div>
      <form data-form="coAdd" class="co-add"><input class="input" name="v" placeholder="Follow a company: paste any job link from its careers site (Workday, Greenhouse, Lever, Ashby, Workable…)" aria-label="Follow company"><button class="btn btn-sm">Follow</button></form>
      <ul class="sources">${info.slice(1).map(s => `<li>
        <label class="switch"><input type="checkbox" data-change="src" data-id="${s.id}"${p.sources[s.id] ? ' checked' : ''}></label>
        <div><b><a href="${s.url}" target="_blank" rel="noopener">${s.name}</a></b> <span class="chip" style="--chip:var(--c2)">${s.trust}</span> ${count(s.name)}<p>${s.about}</p></div></li>`).join('')}</ul>
      <p class="hint fine">🛡 Postings with common scam signs (upfront fees, "interview on Telegram", check deposits) are filtered out${feed?.flagged ? `: ${feed.flagged} removed on the last scan` : ''}. Your resume is only read on this device.</p>
    </section>`;
  }

  /* ---------- company directory (built from the GitHub lists' employer links) ---------- */
  const ATS_NAME = { workday: 'Workday', greenhouse: 'Greenhouse', lever: 'Lever', ashby: 'Ashby', smartrecruiters: 'SmartRecruiters', workable: 'Workable', bamboohr: 'BambooHR', recruitee: 'Recruitee' };
  let companyDir = null, companyDirCount = 1883, showAllCos = false, dirFilter = 'all', dirQuery = '';
  async function loadDir() {
    if (companyDir) return companyDir;
    if (window.FROST_COMPANIES) companyDir = window.FROST_COMPANIES;
    else { try { companyDir = await (await fetch('shared/companies.json')).json(); } catch { companyDir = []; } }
    companyDirCount = companyDir.length;
    return companyDir;
  }
  const isFollowed = c => state.profile.companies.some(x => x.ats === c.a && x.slug.toLowerCase() === c.s.toLowerCase());
  function dirRows() {
    const q = dirQuery.trim().toLowerCase();
    return (companyDir || []).filter(c => (dirFilter === 'all' || (dirFilter === 'g' ? c.g : dirFilter === 'i' ? c.i : isFollowed(c))) && (!q || c.n.toLowerCase().includes(q)));
  }
  function dirList() {
    const rows = dirRows();
    const shown = rows.slice(0, 80);
    return `${shown.map(c => {
      const f = isFollowed(c);
      return `<div class="dir-row"><span class="logo" style="--h:${hue(c.n)}">${esc(c.n[0].toUpperCase())}</span>
        <div><b>${esc(c.n)}</b><small>${[c.g ? `${c.g} new-grad` : '', c.i ? `${c.i} intern` : ''].filter(Boolean).join(' · ')} role${c.c > 1 ? 's' : ''} on the lists · ${ATS_NAME[c.a] || c.a}</small></div>
        <button type="button" class="btn btn-sm${f ? '' : ' btn-primary'}" data-act="coFollow" data-id="${esc(c.a + '|' + c.s)}">${f ? '✓ Following' : '+ Follow'}</button></div>`;
    }).join('') || '<p class="hint">No companies match. Try another name, or paste any careers link in the Job Feed.</p>'}
    ${rows.length > shown.length ? `<p class="hint">Showing 80 of ${rows.length}. Type to narrow down.</p>` : ''}`;
  }
  async function browseCompanies() {
    await loadDir();
    dirQuery = ''; dirFilter = 'all';
    openModal({
      title: 'Follow companies',
      submitLabel: 'Done', hideCancel: true,
      body: `<p class="hint" style="margin:0 0 12px">${companyDir.length.toLocaleString()} companies with public careers boards, taken from the GitHub new-grad and internship lists. Following one adds <b>all</b> its open roles to your daily feed, with full descriptions for better matching.</p>
        <div class="dir-tools">
          <input class="input" id="dirSearch" placeholder="Search companies… (e.g. Anthropic, SpaceX, Duolingo)" autocomplete="off">
          <div class="seg">${[['all', 'All'], ['g', 'Hiring new grads'], ['i', 'Hiring interns'], ['f', 'Following']].map(([k, l]) => `<button type="button" class="${dirFilter === k ? 'is-active' : ''}" data-act="dirFilter" data-id="${k}">${l}</button>`).join('')}</div>
        </div>
        <button type="button" class="btn btn-sm" data-act="followTop" style="margin:10px 0">⭐ Follow the 20 most active hiring companies</button>
        <div class="dir-list" id="dirList">${dirList()}</div>
        <p class="hint" id="dirNote">${followNote()}</p>`,
      onSubmit() { if (state.profile.companies.length) toast('Saved. Hit “Refresh now” to scan your companies'); }
    });
  }
  function followNote() {
    const n = state.profile.companies.length;
    return n > 80 ? `⚠️ Following ${n} companies. Scans will take longer (each board is checked daily).` : `Following ${n} compan${n === 1 ? 'y' : 'ies'}.`;
  }
  function refreshDir() { const l = $('#dirList'); if (l) l.innerHTML = dirList(); const n = $('#dirNote'); if (n) n.textContent = followNote(); }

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
      // Run the scan right here in the page: Chrome can stop the background worker during big downloads.
      feed = await FF.refresh(await F.load(), { manual: true });
      const gh = feed.status['GitHub lists'];
      toast(gh === 'error' ? '⚠️ GitHub lists didn\'t load. See the scan report' : `Scan done: ${feed.kept} matches from ${Object.keys(feed.keptBySource || {}).length} sources`);
    } catch (e) { toast('Refresh failed. Check your connection'); }
    feedLoading = false;
    if (view === 'feed') render();
  }

  async function patchFeed(fn) {
    if (!feed) return;
    fn(feed);
    await F.setKey(FF.FEED_KEY, feed);
    if (view === 'feed') render();
  }

  /* ---------- Claude connection (settings card) ---------- */
  function claudeCard() {
    const b = state.settings.bridge || {};
    const recent = (state.activity || []).slice(0, 6);
    return `<section class="card claude-card">
      <h2>🤖 Connect an AI agent</h2>
      <p>Let your AI assistant update Frostbyte while you work together. It can check off tasks you finish, log applications, move goals forward and tell you what's left today. It works with any agent that supports MCP, the open standard: <b>Claude</b>, <b>Codex</b> (OpenAI), <b>Gemini CLI</b>, <b>Cursor</b>, <b>VS Code Copilot</b>, <b>Windsurf</b>, <b>Cline</b> and more. It runs on your computer and it's free.</p>
      ${FJ.isExt() ? '' : '<div class="notice">The agent connection works in the Chrome extension version.</div>'}
      <ol class="steps">
        <li>In the Frostbyte folder, run <code>node mcp/frostbyte-mcp.mjs --setup</code> (needs <a href="https://nodejs.org" target="_blank" rel="noopener">Node.js</a>).</li>
        <li>It prints a one-line command or config for each agent. Add it to yours (e.g. <code>codex mcp add …</code>, <code>gemini mcp add …</code>, <code>claude mcp add …</code>), then restart the agent.</li>
        <li>Paste your connection code below and switch on sync.</li>
      </ol>
      <div class="form-grid">
        ${field('Connection code', `<input class="input" data-change="bridgeToken" value="${esc(b.token || '')}" placeholder="fb-…" autocomplete="off" spellcheck="false">`)}
        ${field('Port', `<input class="input" type="number" data-change="bridgePort" value="${b.port || 47613}">`)}
      </div>
      <div class="accent-row">
        <label class="switch"><input type="checkbox" data-change="bridgeOn"${b.enabled ? ' checked' : ''}${FJ.isExt() ? '' : ' disabled'}> Sync with my agent</label>
        <span class="bridge-status" id="bridgeStatus"></span>
        <button class="btn btn-sm" data-act="bridgeSync" style="margin-left:auto"${b.enabled ? '' : ' disabled'}>Sync now</button>
      </div>
      <p class="hint fine">Try asking your agent: “What's on my Frostbyte list today?”, “I just applied to Figma's design intern role, log it”, or “we finished my resume, check it off”. ChatGPT on the web only connects to internet-hosted servers, so use Codex for OpenAI.</p>
      ${recent.length ? `<div class="activity"><b>Recent changes from your agents</b>${recent.map(a => `<div><span><b>${esc(viaName(a.via))}:</b> ${esc(a.text)}</span><small>${sinceText(a.at)}</small></div>`).join('')}</div>` : ''}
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
      <div><p class="eyebrow">Settings</p><h1>Make it yours</h1><p class="sub">Themes, your season and backups. Everything is stored locally on this device.</p></div>
    </header>
    <div class="settings">
      <section class="card">
        <h2>Theme</h2><p>Pick a vibe. You can also set your own accent color.</p>
        <div class="themes">${F.THEMES.map(t => `<button class="theme-opt${t.id === s.theme ? ' is-active' : ''}" data-act="setTheme" data-id="${t.id}">
          <div class="sw">${t.swatch.map(c => `<i style="background:${c}"></i>`).join('')}</div><span>${t.name}</span></button>`).join('')}</div>
        <div class="accent-row">
          <label class="switch"><input type="checkbox" data-change="useAccent"${s.accent ? ' checked' : ''}> Custom accent</label>
          <input type="color" data-change="accent" value="${esc(s.accent || '#7dd3fc')}" aria-label="Accent color"${s.accent ? '' : ' disabled'}>
          <label class="switch" style="margin-left:auto"><input type="checkbox" data-change="snow"${s.snow ? ' checked' : ''}> Falling ${F.periodOf(state).fx === 'snow' ? 'snow' : F.periodOf(state).fx}</label>
        </div>
      </section>

      ${claudeCard()}

      <section class="card">
        <h2>Profile &amp; season</h2><p>Pick what you're in right now: a break, a semester or anything else. It drives the countdown, goal pacing and the falling effect.</p>
        <div class="seasons">${F.PERIODS.map(p => `<button class="season${(s.period?.preset || 'winter') === p.id ? ' is-active' : ''}" data-act="setSeason" data-id="${p.id}"><span>${p.emoji}</span>${p.id === 'custom' ? 'Custom' : p.name}</button>`).join('')}</div>
        <div class="form-grid">
          ${field('Season name', `<input class="input" data-change="periodName" value="${esc(F.periodOf(state).name)}" placeholder="e.g. Co-op Term, Thesis Sprint">`)}
          ${field('Emoji', `<input class="input" data-change="periodEmoji" value="${esc(F.periodOf(state).emoji)}" maxlength="4">`)}
          ${field('Your name', `<input class="input" data-change="name" value="${esc(s.name)}" placeholder="What should Pip call you?">`, true)}
          <label class="switch field full"><input type="checkbox" data-change="cheers"${s.cheers !== false ? ' checked' : ''}> Encouraging pop-ups from Pip when an application moves forward (or gets rejected)</label>
          ${field('Starts', `<input class="input" type="date" data-change="breakStart" value="${esc(s.breakStart)}">`)}
          ${field('Ends', `<input class="input" type="date" data-change="breakEnd" value="${esc(s.breakEnd)}">`)}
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
  function openModal({ title, body, onSubmit, onDelete, onOpen, submitLabel = 'Save', hideCancel = false }) {
    const m = $('#modal');
    m.innerHTML = `<div class="modal-backdrop" data-act="closeModal"></div>
      <form class="modal-card" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <header><h2>${esc(title)}</h2><button type="button" class="icon-btn" data-act="closeModal" aria-label="Close">${ICON.x}</button></header>
        <div class="modal-body">${body}</div>
        <footer>${onDelete ? '<button type="button" class="btn btn-danger" data-role="del">Delete</button>' : ''}
          <span class="spacer"></span>
          ${hideCancel ? '' : '<button type="button" class="btn" data-act="closeModal">Cancel</button>'}
          <button class="btn btn-primary">${submitLabel}</button></footer>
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
    const fb = $('#feedBadge'), fn = (feed?.items || []).filter(x => x.isNew && x.score >= 55 && !trackedStatus(x)).length;
    fb.hidden = !fn; fb.textContent = fn;
    const b = F.breakInfo(state);
    const P = F.periodOf(state);
    $('#brandSub').textContent = P.name.toLowerCase() + ' HQ';
    const ver = (() => { try { return chrome.runtime.getManifest().version; } catch { return 'web'; } })();
    if (!$('#ver')) $('.side-foot').insertAdjacentHTML('beforeend', `<small id="ver" class="ver">Frostbyte v${ver}</small>`);
    document.title = `Frostbyte · ${P.name} HQ`;
    $('#miniBreak').innerHTML = b.phase === 'during'
      ? `<b>${P.emoji} ${b.left}</b><p>days left in ${esc(P.name)}</p><div class="bar"><span style="width:${b.pct}%"></span></div>`
      : b.phase === 'before' ? `<b>${P.emoji} ${b.untilStart}</b><p>days until ${esc(P.name)}</p><div class="bar"><span style="width:0"></span></div>`
        : `<b>Done ✓</b><p>${esc(P.name)} complete</p><div class="bar"><span style="width:100%"></span></div>`;
    $('#themeDots').innerHTML = F.THEMES.map(t =>
      `<button class="dot-btn${t.id === state.settings.theme ? ' is-active' : ''}" data-act="setTheme" data-id="${t.id}" title="${t.name}" aria-label="${t.name} theme" style="background:linear-gradient(135deg, ${t.swatch[0]} 50%, ${t.swatch[1]} 50%)"></button>`).join('');
    snow(state.settings.snow ? F.periodOf(state).fx || 'snow' : '');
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
  // Falling effect follows the season: snow ❄, petals 🌸, sparkles ✨, leaves 🍂, or your custom emoji.
  function snow(kind) {
    if (kind === snowOn) return;
    snowOn = kind;
    const el = $('#snow');
    const glyph = kind && kind !== 'snow';
    el.innerHTML = kind ? Array.from({ length: glyph ? 18 : 34 }, () => {
      const s = glyph ? (Math.random() * 8 + 12).toFixed(0) : (Math.random() * 3 + 2).toFixed(1);
      return `<i class="${glyph ? 'g' : ''}" style="left:${(Math.random() * 100).toFixed(1)}%;--s:${s}px;--o:${(glyph ? Math.random() * .35 + .35 : Math.random() * .25 + .1).toFixed(2)};--d:${(Math.random() * 14 + (glyph ? 16 : 12)).toFixed(1)}s;--delay:-${(Math.random() * 26).toFixed(1)}s;--x:${(Math.random() * 120 - 60).toFixed(0)}px">${glyph ? esc(kind) : ''}</i>`;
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
    setSeason: id => {
      const p = F.PERIODS.find(x => x.id === id); const s = state.settings;
      const oldEnd = s.breakEnd;
      s.period = { preset: id, name: id === 'custom' ? (s.period?.name || 'My Season') : p.name, emoji: id === 'custom' ? (s.period?.emoji || '⭐') : p.emoji };
      const d = F.presetDates(id);
      if (d) { s.breakStart = d.start; s.breakEnd = d.end; }
      // move goal deadlines that were tied to the old season end
      state.goals.forEach(g => { if (!g.due || g.due === oldEnd) g.due = s.breakEnd; });
      if (p.theme && confirm(`Switch to ${p.name}! Also use the matching ${F.THEMES.find(t => t.id === p.theme).name} theme?`)) s.theme = p.theme;
      commit(`${p.emoji} Season set to ${s.period.name}${d ? ` (${fmtShort(d.start)} – ${fmtShort(d.end)})` : '. Set your dates below'}`);
    },
    closeModal,
    refreshFeed: () => refreshFeed(),
    grantFeed: async () => { pageAccess = await FJ.requestPageAccess(); if (pageAccess) refreshFeed(); else render(); },
    toggleProfile: () => { state.settings.profileOpen = state.settings.profileOpen === false; commit(); },
    feedTab: id => { feedTab = id; feedTabChosen = true; feedLimit = 25; render(); },
    toggleVisaHidden: () => { showVisaHidden = !showVisaHidden; render(); },
    browseCos: () => browseCompanies(),
    toggleAllCos: () => { showAllCos = !showAllCos; render(); },
    dirFilter: (id, el) => { dirFilter = id; el.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('is-active', b === el)); refreshDir(); },
    coFollow: id => {
      const [a, s] = id.split('|');
      const c = companyDir.find(x => x.a === a && x.s === s); if (!c) return;
      const list = state.profile.companies;
      const i = list.findIndex(x => x.ats === a && x.slug.toLowerCase() === s.toLowerCase());
      if (i >= 0) list.splice(i, 1); else list.push({ ats: a, slug: s, name: c.n });
      commit(); refreshDir();
    },
    followTop: () => {
      const pool = (companyDir || []).filter(c => dirFilter === 'i' ? c.i : dirFilter === 'g' ? c.g : true).filter(c => !isFollowed(c)).slice(0, 20);
      pool.forEach(c => state.profile.companies.push({ ats: c.a, slug: c.s, name: c.n }));
      commit(`Following ${pool.length} more companies ⭐`); refreshDir();
    },
    feedSource: id => { feedSource = id; feedLimit = 25; render(); },
    expandCo: id => { expandedCos.has(id) ? expandedCos.delete(id) : expandedCos.add(id); $('#feedList').innerHTML = feedList(); },
    feedMore: () => { feedLimit += 25; $('#feedList').innerHTML = feedList(); },
    feedApplied: id => {
      const x = feed?.items.find(i => i.id === id); if (!x) return;
      trackFromFeed(x, 'applied'); commit();
      FrostCheer.forStatus(state, 'applied', x);
    },
    bulkDismiss: () => {
      const weak = (feed?.items || []).filter(x => !trackedStatus(x) && x.score < 50);
      if (!weak.length) { toast('No matches below 50% 👍'); return; }
      if (!confirm(`Dismiss ${weak.length} weaker match${weak.length > 1 ? 'es' : ''}?`)) return;
      const ids = new Set(weak.map(x => x.id));
      state.profile.hidden = [...(state.profile.hidden || []), ...ids].slice(-3000);
      F.save(state); lastSaved = JSON.stringify(state);
      patchFeed(f => { f.items = f.items.filter(i => !ids.has(i.id)); });
      toast(`Cleared ${ids.size} 🧹`);
    },
    feedSave: id => {
      const x = feed?.items.find(i => i.id === id); if (!x) return;
      trackFromFeed(x, 'wishlist'); commit('Saved ☆ It\'s in your tracker wishlist too');
    },
    feedHide: id => {
      state.profile.hidden = [...(state.profile.hidden || []), id].slice(-3000);
      F.save(state); lastSaved = JSON.stringify(state);
      patchFeed(f => { f.items = f.items.filter(i => i.id !== id); });
    },
    roleDel: i => { state.profile.roles.splice(+i, 1); commit(); },
    skillDel: i => { state.profile.skills.splice(+i, 1); commit(); },
    coDel: i => { state.profile.companies.splice(+i, 1); commit(); },
    bridgeSync: async () => { if (FJ.isExt()) { const r = await chrome.runtime.sendMessage({ type: 'bridgeSync' }); toast(r?.ok ? (r.applied ? `Applied ${r.applied} update${r.applied > 1 ? 's' : ''} from your agent 🤖` : 'Synced ✓ nothing new') : (r?.error || 'Sync failed')); } },
    exportJson: () => download(`frostbyte-backup-${dayKey()}.json`, JSON.stringify(state, null, 2), 'application/json'),
    reset: () => {
      if (!confirm('Reset all tasks, goals and applications? This cannot be undone.')) return;
      state = F.defaults(); commit('Fresh start ✨');
    }
  };

  document.addEventListener('click', e => {
    const ext = e.target.closest('a[target="_blank"]');
    if (ext) { // let posting links open without triggering edit; remember feed jobs you opened
      const fid = ext.dataset.open;
      if (fid && feed) { const it = feed.items.find(i => i.id === fid); if (it && !it.opened) setTimeout(() => patchFeed(() => { it.opened = true; }), 300); }
      return;
    }
    const el = e.target.closest('[data-act]');
    if (!el || el.tagName === 'SELECT') return;
    const fn = actions[el.dataset.act];
    if (fn) { e.preventDefault(); fn(el.dataset.id, el, e); }
  });

  document.addEventListener('keydown', e => {
    if (e.target.id === 'dirSearch' && e.key === 'Enter') { e.preventDefault(); return; }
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
      if (!c) { toast('That careers site isn\'t supported yet. Try a Workday, Greenhouse, Lever, Ashby, SmartRecruiters, Workable, BambooHR or Recruitee link'); return; }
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
    if (e.target.id === 'dirSearch') { dirQuery = e.target.value; refreshDir(); }
    if (e.target.id === 'feedSearch') { feedQuery = e.target.value; feedLimit = 25; $('#feedList').innerHTML = feedList(); }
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
      case 'feedSort': feedSort = el.value; feedLimit = 25; $('#feedList').innerHTML = feedList(); break;
      case 'pKeep': state.profile.keepDays = +el.value; commit('Saved'); break;
      case 'pVisa': state.profile.visa = el.value; showVisaHidden = false; commit(el.value === 'need' ? '🛂 Hiding no-sponsorship & citizenship-only jobs' : el.value === 'nocitizen' ? 'Hiding citizenship/clearance-only jobs' : 'Showing all jobs'); break;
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
        s.bridge = { ...(s.bridge || {}), enabled: el.checked }; await commit(el.checked ? 'Agent sync on 🤖' : 'Agent sync off');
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
      case 'periodName': s.period = { ...(s.period || { preset: 'custom' }), name: el.value.trim() || F.periodOf(state).name }; commit('Saved'); break;
      case 'periodEmoji': s.period = { ...(s.period || { preset: 'custom' }), emoji: el.value.trim() || '⭐' }; commit('Saved'); break;
      case 'cheers': s.cheers = el.checked; commit(); if (el.checked) FrostCheer.show('applied', { company: 'Pip' }); break;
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
  loadDir().then(() => { if (view === 'feed') render(); });
  route();
  if (FJ.isExt() && state.settings.bridge?.enabled) chrome.runtime.sendMessage({ type: 'bridgeSync' }).catch(() => {});
})();
