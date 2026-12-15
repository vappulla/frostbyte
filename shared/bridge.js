/*
 * Frostbyte ⇄ AI agent bridge (extension side). Works with any MCP client
 * (Claude, Codex, Gemini CLI, Cursor, Copilot…) or plain HTTP scripts.
 *
 * A tiny local MCP server (mcp/frostbyte-mcp.mjs) lets Claude call tools like
 * add_task / complete_task / log_application. It queues those as "ops" on
 * http://127.0.0.1:47613. This file polls that queue, applies each op to your
 * Frostbyte data, acknowledges it, and sends back a snapshot so Claude can
 * answer "what's left today?". Everything stays on your computer.
 */
(function (global) {
  'use strict';

  const STATUS_KEY = 'frostbyte:bridge';
  const F = () => global.Frost;
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  // Best fuzzy match by word overlap (title words found in the query, and vice versa).
  function best(list, query, get) {
    const q = norm(query);
    if (!q) return null;
    const qw = new Set(q.split(' '));
    let top = null, topScore = 0;
    for (const item of list) {
      const t = norm(get(item));
      if (!t) continue;
      if (t === q) return item;
      const tw = t.split(' ');
      const hit = tw.filter(w => qw.has(w)).length;
      let sc = hit / Math.max(tw.length, qw.size);
      if (t.includes(q) || q.includes(t)) sc += 0.5;
      if (sc > topScore) { topScore = sc; top = item; }
    }
    return topScore >= 0.34 ? top : null;
  }

  const agentOf = op => String(op.agent || 'Claude').slice(0, 24);

  const VALID_STATUS = ['wishlist', 'applied', 'assessment', 'interview', 'offer', 'rejected'];
  const statusId = s => { const v = norm(s).replace(/ /g, ''); return VALID_STATUS.find(x => v.startsWith(x.slice(0, 5))) || (/(oa|test|assess|hackerrank)/.test(v) ? 'assessment' : /reject|declin/.test(v) ? 'rejected' : null); };

  function applyOp(st, op) {
    const Fr = F();
    const today = Fr.dayKey();
    switch (op.type) {
      case 'addTask': {
        const title = String(op.title || '').trim();
        if (!title) return 'skipped: empty task';
        st.tasks.push({ id: Fr.uid(), title, priority: ['high', 'med', 'low'].includes(op.priority) ? op.priority : 'med', date: /^\d{4}-\d{2}-\d{2}$/.test(op.date || '') ? op.date : today, done: false, via: agentOf(op) });
        return `Added task "${title}"`;
      }
      case 'complete': {
        const tasks = Fr.tasksForDay(st, today).filter(t => !t.done);
        const habits = st.habits.filter(h => !Fr.habitDone(st, h.id, today));
        const t = best(tasks, op.title, x => x.title);
        const h = !t && best(habits, op.title, x => x.title);
        if (t) { t.done = true; t.doneOn = today; t.via = t.via || agentOf(op); return `Checked off "${t.title}"`; }
        if (h) { Fr.toggleHabit(st, h.id, today); return `Checked off habit "${h.title}"`; }
        // nothing matched: record it as a finished task so the work still counts
        st.tasks.push({ id: Fr.uid(), title: String(op.title).trim(), priority: 'med', date: today, done: true, doneOn: today, via: agentOf(op) });
        return `Logged "${op.title}" as done`;
      }
      case 'addJob': {
        const company = String(op.company || '').trim(), role = String(op.role || '').trim();
        if (!company || !role) return 'skipped: need company and role';
        const status = statusId(op.status) || 'applied';
        const existing = st.jobs.find(j => (op.link && j.link === op.link) || (norm(j.company) === norm(company) && norm(j.role) === norm(role)));
        const now = new Date().toISOString();
        if (existing) { existing.status = status; existing.updated = now; return `Updated ${company} – ${role} to ${status}`; }
        st.jobs.push({
          id: Fr.uid(), company, role, status, location: op.location || '', link: /^https?:\/\//.test(op.link || '') ? op.link : '',
          applied: status === 'wishlist' ? '' : today, followUp: status === 'wishlist' ? '' : Fr.addDays(today, 7),
          source: op.source || 'Other', salary: op.salary || '', notes: op.notes || '', updated: now, via: agentOf(op)
        });
        return `Logged ${company} – ${role} (${status})`;
      }
      case 'jobStatus': {
        const status = statusId(op.status);
        if (!status) return `skipped: unknown status "${op.status}"`;
        const pool = st.jobs.filter(j => norm(j.company).includes(norm(op.company)) || norm(op.company).includes(norm(j.company)));
        const j = op.role ? best(pool, op.role, x => x.role) || pool[0] : pool[0];
        if (!j) return `skipped: no application at "${op.company}"`;
        j.status = status; j.updated = new Date().toISOString();
        return `${j.company} – ${j.role} → ${status}`;
      }
      case 'goal': {
        const g = best(st.goals, op.title, x => x.title);
        if (!g) return `skipped: no goal like "${op.title}"`;
        if (g.auto === 'jobs') return `"${g.title}" updates itself from the job tracker`;
        const before = Number(g.current) || 0;
        g.current = Math.max(0, op.set != null ? Number(op.set) : before + (Number(op.delta) || 1));
        return `"${g.title}": ${before} → ${g.current}/${g.target}`;
      }
      case 'addHabit': {
        const title = String(op.title || '').trim();
        if (!title) return 'skipped';
        st.habits.push({ id: Fr.uid(), title, emoji: op.emoji || '✨' });
        return `Added daily habit "${title}"`;
      }
      default: return `skipped: unknown op ${op.type}`;
    }
  }

  function snapshot(st) {
    const Fr = F();
    const t = Fr.dayKey();
    return {
      at: new Date().toISOString(), date: t, name: st.settings.name || '',
      habits: st.habits.map(h => ({ title: h.title, done: Fr.habitDone(st, h.id, t), streak: Fr.streak(st, h.id) })),
      tasks: Fr.tasksForDay(st, t).map(x => ({ title: x.title, done: !!x.done, priority: x.priority, carriedFrom: x.date < t ? x.date : null })),
      goals: st.goals.map(g => ({ title: g.title, current: Fr.goalCurrent(st, g), target: g.target, unit: g.unit, due: g.due })),
      jobs: [...st.jobs].sort((a, b) => (b.updated || '').localeCompare(a.updated || '')).slice(0, 80)
        .map(j => ({ company: j.company, role: j.role, status: j.status, visa: j.visa || '', applied: j.applied, followUp: j.followUp, followUpDue: Fr.needsFollowUp(j) })),
      stats: Fr.jobStats(st), breakInfo: Fr.breakInfo(st), period: Fr.periodOf(st).name, progress: Fr.todayProgress(st)
    };
  }

  async function call(cfg, path, body) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 4000);
    try {
      const r = await fetch(`http://127.0.0.1:${cfg.port || 47613}${path}`, {
        method: body ? 'POST' : 'GET', signal: ctl.signal, credentials: 'omit',
        headers: { 'X-Frostbyte-Token': cfg.token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined
      });
      if (r.status === 401) throw new Error('Wrong connection code');
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally { clearTimeout(timer); }
  }

  let running = false;
  async function sync() {
    const Fr = F();
    const st0 = await Fr.load();
    const cfg = st0.settings.bridge || {};
    if (!cfg.enabled || !cfg.token) return { skipped: true };
    if (running) return { busy: true };
    running = true;
    const status = (await Fr.getKey(STATUS_KEY)) || {};
    try {
      const { ops = [] } = await call(cfg, '/ops');
      let st = st0;
      const applied = new Set(status.appliedIds || []);
      const ack = [], log = [];
      if (ops.length) {
        st = await Fr.load(); // freshest copy right before writing
        for (const op of ops) {
          ack.push(op.id);
          if (applied.has(op.id)) continue;
          applied.add(op.id);
          const text = applyOp(st, op);
          log.push({ at: new Date().toISOString(), text, via: agentOf(op) });
        }
        st.activity = [...log.reverse(), ...(st.activity || [])].slice(0, 40);
        await Fr.save(st);
      }
      await call(cfg, '/sync', { ack, results: log.map(l => l.text), snapshot: snapshot(st) });
      await Fr.setKey(STATUS_KEY, { ok: true, lastSync: new Date().toISOString(), error: '', appliedIds: [...applied].slice(-300), lastApplied: log.length ? log[0].at : status.lastApplied || '' });
      return { ok: true, applied: log.length };
    } catch (e) {
      const msg = e.name === 'AbortError' || /fetch/i.test(e.message) ? 'Connector not running (start your AI agent)' : e.message;
      await Fr.setKey(STATUS_KEY, { ...status, ok: false, error: msg, lastTry: new Date().toISOString() });
      return { ok: false, error: msg };
    } finally { running = false; }
  }

  global.FrostBridge = { STATUS_KEY, sync, applyOp, snapshot, statusId };
})(typeof window !== 'undefined' ? window : globalThis);
