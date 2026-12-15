/*
 * Frostbyte — encouraging pop-ups when an application moves forward
 * (or gets rejected; job hunting is hard, and Pip is on your side).
 */
(function (global) {
  'use strict';

  const pick = a => a[Math.floor(Math.random() * a.length)];

  const MSG = {
    applied: {
      title: ['Application sent! 🚀', 'Another one out the door! ✉️', 'Look at you go! ✨', 'Shipped it! 📬'],
      body: [
        '{company} has your resume now. Every “apply” is a chance you actually took.',
        "Consistency beats luck, and you're being consistent. Proud of you.",
        "Future you is going to be so glad you hit submit today.",
        "That's how it's done. Grab a snack, you earned it.",
        'One more door knocked on. The right one will open.'
      ]
    },
    assessment: {
      title: ['Assessment unlocked! 🧩', 'They want to see more! 👀', 'You passed the resume screen! 🎯'],
      body: [
        '{company} sent you an assessment. Your resume made it past the first cut, which most applicants never do.',
        'Breathe, read each question twice, and trust what you know. You are ready for this.',
        'This means they see potential in you. Go show them they were right.'
      ]
    },
    interview: {
      title: ['INTERVIEW! 🎉', 'You landed an interview! 🌟', 'They want to meet you! 🙌'],
      body: [
        'Out of everyone who applied to {company}, they picked you to talk to. That is huge.',
        "Prep a little, then just be yourself. That's exactly who they invited.",
        'All that applying is paying off. Go get it!'
      ]
    },
    offer: {
      title: ['YOU GOT AN OFFER!!! 🏆', 'Offer from {company}! 🥳', 'You did it!!! 🎊'],
      body: [
        'Every application, every assessment, every nervous interview led right here. Celebrate this one loudly.',
        '{company} wants you on the team. Take a moment to soak it in. You earned every bit of it.',
        'This is what persistence looks like. So, so proud of you.'
      ]
    },
    rejected: {
      title: ["Their loss. 💙", 'Hey, you did something brave. 🌱', 'Not this one, and that is okay. 🫶', 'Plot twist pending. ✨'],
      body: [
        "A “no” from {company} isn't a verdict on you. It just wasn't the right fit at the right time.",
        "Rejections are part of everyone's story, even the people you look up to. Keep going.",
        "You put yourself out there, and that takes real courage. The right yes is still coming.",
        "Every no gets you one step closer to your yes. Rest if you need to, then keep going.",
        "It stings, and that's allowed. It doesn't change how capable you are."
      ]
    }
  };

  const MILESTONES = { 1: 'Your very first application! The hardest one is done.', 5: '5 applications! You are officially in motion.', 10: '10 applications! Double digits!', 25: '25 applications. That is serious dedication.', 50: '50 applications! Most people never get this far.', 75: '75 applications. Unstoppable.', 100: '100 applications!!! Legendary persistence.' };

  function ensureStyles() {
    if (document.getElementById('cheer-css')) return;
    const s = document.createElement('style');
    s.id = 'cheer-css';
    s.textContent = `
.cheer { position: fixed; z-index: 90; right: 24px; bottom: 24px; width: min(360px, calc(100vw - 32px)); display: grid; grid-template-columns: 64px 1fr; gap: 14px; align-items: start;
  padding: 18px 18px 20px; border-radius: 22px; background: var(--surface-solid); border: 1px solid var(--border-strong); box-shadow: 0 24px 60px -18px rgba(0,0,0,.6), 0 0 0 1px rgba(var(--c1-rgb), .15);
  transform: translateY(30px) scale(.94); opacity: 0; transition: transform .45s cubic-bezier(.2,1.4,.4,1), opacity .3s; overflow: hidden; cursor: pointer; }
.cheer.show { transform: none; opacity: 1; }
.cheer.compact { right: 50%; transform: translate(50%, -30px) scale(.94); top: 12px; bottom: auto; width: calc(100vw - 24px); }
.cheer.compact.show { transform: translate(50%, 0); }
.cheer img { width: 64px; height: 64px; animation: pipHop 1s cubic-bezier(.3,1.6,.5,1) 2; }
.cheer.sad img { animation: pipHug 2.4s ease-in-out infinite; }
.cheer b { display: block; font-size: 16px; font-weight: 800; letter-spacing: -.01em; margin-bottom: 4px; }
.cheer p { margin: 0; color: var(--muted); font-size: 13px; line-height: 1.5; }
.cheer .ms { margin-top: 8px; font-size: 12px; font-weight: 700; color: var(--c1); }
.cheer .cl { position: absolute; top: 8px; right: 10px; border: 0; background: none; color: var(--faint); font-size: 18px; cursor: pointer; }
.cheer .tm { position: absolute; left: 0; bottom: 0; height: 3px; background: linear-gradient(90deg, var(--c1), var(--c2)); animation: cheerTimer var(--t, 6s) linear forwards; }
.cheer.sad .tm { background: linear-gradient(90deg, #93c5fd, #f0abfc); }
.cheer-fx { position: fixed; inset: 0; pointer-events: none; z-index: 89; overflow: hidden; }
.cheer-fx i { position: absolute; left: var(--x); top: -20px; width: 8px; height: 12px; border-radius: 2px; background: var(--c); animation: cheerFall var(--d) cubic-bezier(.2,.6,.4,1) forwards; animation-delay: var(--dl); }
.cheer-fx i.heart { width: auto; height: auto; background: none; font-size: var(--s); }
@keyframes cheerFall { to { transform: translate(var(--dx), 110vh) rotate(var(--r)); opacity: .9; } }
@keyframes cheerTimer { from { width: 100%; } to { width: 0; } }
@keyframes pipHop { 0%,100% { transform: none; } 40% { transform: translateY(-12px) rotate(-8deg); } 70% { transform: translateY(0) rotate(6deg); } }
@keyframes pipHug { 0%,100% { transform: rotate(-3deg); } 50% { transform: rotate(3deg) scale(1.03); } }
@media (prefers-reduced-motion: reduce) { .cheer img, .cheer-fx { animation: none !important; display: none; } }`;
    document.head.appendChild(s);
  }

  function burst(kind) {
    const fx = document.createElement('div');
    fx.className = 'cheer-fx';
    const sad = kind === 'rejected';
    const n = kind === 'offer' ? 140 : kind === 'interview' ? 90 : sad ? 18 : 55;
    const colors = ['var(--c1)', 'var(--c2)', 'var(--good)', 'var(--warn)', 'var(--bad)', '#fff'];
    fx.innerHTML = Array.from({ length: n }, (_, i) => {
      const st = `--x:${Math.random() * 100}%;--dx:${(Math.random() * 160 - 80).toFixed(0)}px;--r:${(Math.random() * 900).toFixed(0)}deg;--d:${(sad ? 4 + Math.random() * 3 : 1.8 + Math.random() * 1.6).toFixed(2)}s;--dl:${(Math.random() * (sad ? 1.5 : .5)).toFixed(2)}s;--c:${colors[i % colors.length]};--s:${(14 + Math.random() * 12).toFixed(0)}px`;
      return sad ? `<i class="heart" style="${st}">${pick(['💙', '🤍', '❄️', '🫶'])}</i>` : `<i style="${st}"></i>`;
    }).join('');
    document.body.appendChild(fx);
    setTimeout(() => fx.remove(), sad ? 8000 : 4000);
  }

  let current = null;
  function show(kind, info = {}) {
    if (!MSG[kind] || typeof document === 'undefined') return;
    ensureStyles();
    current?.remove();
    const fill = s => s.replace(/\{company\}/g, info.company || 'They');
    let milestone = '';
    if (kind === 'applied' && MILESTONES[info.total]) milestone = '🎯 ' + MILESTONES[info.total];
    if (kind === 'rejected' && info.total >= 3) milestone = `You've sent ${info.total} applications${info.responses ? ` and heard back ${info.responses} times` : ''}. That's real progress.`;
    if (kind === 'interview' && info.interviews > 1) milestone = `That's interview #${info.interviews}! 🔥`;
    const sad = kind === 'rejected';
    const el = document.createElement('div');
    el.className = 'cheer' + (sad ? ' sad' : '') + (info.compact ? ' compact' : '');
    el.setAttribute('role', 'status');
    el.style.setProperty('--t', (sad ? 9 : 6) + 's');
    el.innerHTML = `<img src="assets/pip.svg" alt=""><div><b>${fill(pick(MSG[kind].title))}</b><p>${fill(pick(MSG[kind].body))}</p>${milestone ? `<div class="ms">${milestone}</div>` : ''}</div><button class="cl" aria-label="Close">×</button><span class="tm"></span>`;
    document.body.appendChild(el);
    current = el;
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('show')));
    burst(kind);
    const close = () => { el.classList.remove('show'); setTimeout(() => el.remove(), 400); if (current === el) current = null; };
    el.addEventListener('click', close);
    setTimeout(close, (sad ? 9 : 6) * 1000);
  }

  // Call after a status change; builds the stats line from current state.
  function forStatus(state, status, job, opts = {}) {
    if (state.settings && state.settings.cheers === false) return;
    const F = global.Frost;
    const s = F.jobStats(state);
    const responses = state.jobs.filter(j => ['assessment', 'interview', 'offer', 'rejected'].includes(j.status)).length;
    show(status, { company: job && job.company, total: s.total, interviews: s.interviews, responses, compact: opts.compact });
  }

  global.FrostCheer = { show, forStatus };
})(typeof window !== 'undefined' ? window : globalThis);
