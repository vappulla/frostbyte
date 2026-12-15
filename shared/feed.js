/*
 * Frostbyte — daily job feed matched to your resume.
 *
 * 100% free, no API keys, no server:
 *   • Companies you follow on Greenhouse / Lever / Ashby (public job-board APIs)
 *   • The Muse (entry-level + internships, US-heavy)
 *   • Remotive (remote jobs)
 *   • SimplifyJobs new-grad + internship lists on GitHub (community-maintained, daily)
 *
 * Your resume never leaves your computer: skills are extracted locally and each
 * posting is scored locally. Runs in the background service worker once a day,
 * and on demand from the Job Feed page. Works in a service worker (no DOM).
 */
(function (global) {
  'use strict';

  const FEED_KEY = 'frostbyte:feed';

  /* ---------- skills dictionary ---------- */
  // [label, regex source, flags]  (case-insensitive unless flags say otherwise)
  const SKILLS = [
    ['Python', '\\bpython\\b'], ['Java', '\\bjava\\b'], ['JavaScript', '\\bjavascript\\b|\\bES6\\b'], ['TypeScript', '\\btypescript\\b'],
    ['C++', '\\bc\\+\\+|\\bcpp\\b'], ['C#', '\\bc#|\\.net\\b|\\bdotnet\\b'], ['Go', '\\b[Gg]olang\\b|\\bGo\\b(?=[ ,/)]|$)', ''], ['Rust', '\\brust\\b'],
    ['Kotlin', '\\bkotlin\\b'], ['Swift', '\\bswift(ui)?\\b'], ['Ruby', '\\bruby\\b|\\brails\\b'], ['PHP', '\\bphp\\b'], ['Scala', '\\bscala\\b'],
    ['R', '\\bR\\b(?= (programming|language|studio)|,|/)|\\b[Rr][Ss]tudio\\b|\\btidyverse\\b', ''], ['MATLAB', '\\bmatlab\\b'], ['SQL', '\\bsql\\b'],
    ['Bash', '\\bbash\\b|\\bshell script'], ['HTML', '\\bhtml5?\\b'], ['CSS', '\\bcss3?\\b|\\bsass\\b|\\btailwind'],
    ['React', '\\breact(\\.js|js)?\\b'], ['Next.js', '\\bnext\\.?js\\b'], ['Vue', '\\bvue(\\.js)?\\b'], ['Angular', '\\bangular\\b'], ['Svelte', '\\bsvelte\\b'],
    ['Node.js', '\\bnode(\\.js|js)?\\b'], ['Express', '\\bexpress(\\.js)?\\b'], ['Django', '\\bdjango\\b'], ['Flask', '\\bflask\\b'], ['FastAPI', '\\bfastapi\\b'],
    ['Spring', '\\bspring( boot)?\\b'], ['GraphQL', '\\bgraphql\\b'], ['REST APIs', '\\brest(ful)?\\b( ?apis?)?'], ['gRPC', '\\bgrpc\\b'],
    ['PostgreSQL', '\\bpostgres(ql)?\\b'], ['MySQL', '\\bmysql\\b'], ['MongoDB', '\\bmongo(db)?\\b'], ['Redis', '\\bredis\\b'], ['Firebase', '\\bfirebase\\b'],
    ['Supabase', '\\bsupabase\\b'], ['DynamoDB', '\\bdynamo(db)?\\b'], ['Snowflake', '\\bsnowflake\\b'], ['BigQuery', '\\bbigquery\\b'],
    ['AWS', '\\baws\\b|amazon web services|\\bec2\\b|\\blambda\\b|\\bs3\\b'], ['GCP', '\\bgcp\\b|google cloud'], ['Azure', '\\bazure\\b'],
    ['Docker', '\\bdocker\\b'], ['Kubernetes', '\\bkubernetes\\b|\\bk8s\\b'], ['Terraform', '\\bterraform\\b'], ['CI/CD', 'ci/cd|\\bgithub actions\\b|\\bjenkins\\b'],
    ['Linux', '\\blinux\\b|\\bunix\\b'], ['Git', '\\bgit(hub|lab)?\\b'], ['Microservices', '\\bmicroservices?\\b'], ['Distributed systems', 'distributed systems?'],
    ['Machine learning', 'machine learning|\\bml\\b'], ['Deep learning', 'deep learning|neural net'], ['PyTorch', '\\bpytorch\\b'], ['TensorFlow', '\\btensorflow\\b|\\bkeras\\b'],
    ['scikit-learn', 'scikit|sklearn'], ['LLMs', '\\bllms?\\b|large language model|\\bgpt\\b|langchain|\\brag\\b'], ['NLP', '\\bnlp\\b|natural language'],
    ['Computer vision', 'computer vision|\\bopencv\\b'], ['Pandas', '\\bpandas\\b'], ['NumPy', '\\bnumpy\\b'], ['Spark', '\\b(py)?spark\\b'],
    ['Airflow', '\\bairflow\\b'], ['dbt', '\\bdbt\\b'], ['ETL', '\\betl\\b|data pipelines?'], ['Statistics', '\\bstatistic(s|al)\\b'],
    ['A/B testing', 'a/b test|experimentation'], ['Tableau', '\\btableau\\b'], ['Power BI', 'power ?bi'], ['Excel', '\\bexcel\\b|spreadsheets?'],
    ['Data visualization', 'data visuali[sz]ation'], ['Data analysis', 'data analy(sis|tics)'], ['iOS', '\\bios\\b'], ['Android', '\\bandroid\\b'],
    ['React Native', 'react native'], ['Flutter', '\\bflutter\\b'], ['Unity', '\\bunity\\b'], ['Figma', '\\bfigma\\b'], ['UX design', '\\bux\\b|user experience|user research'],
    ['UI design', '\\bui design|interface design|visual design'], ['Prototyping', 'prototyp'], ['Product management', 'product management|product manager|roadmap'],
    ['Agile', '\\bagile\\b|\\bscrum\\b|\\bjira\\b'], ['Security', 'cyber ?security|\\bsecurity\\b|\\bsoc\\b|penetration'], ['Networking', '\\bnetworking\\b|tcp/ip'],
    ['Embedded', '\\bembedded\\b|firmware|\\brtos\\b'], ['FPGA', '\\bfpga\\b|verilog|vhdl'], ['CAD', '\\bcad\\b|solidworks|autocad'],
    ['Testing', 'unit test|\\bjest\\b|\\bpytest\\b|\\bcypress\\b|\\bselenium\\b|\\bqa\\b'], ['Salesforce', '\\bsalesforce\\b'], ['SEO', '\\bseo\\b'],
    ['Marketing', '\\bmarketing\\b'], ['Financial modeling', 'financial model|\\bdcf\\b|valuation'], ['Accounting', '\\baccounting\\b|\\bgaap\\b'],
    ['Communication', 'communication skills|public speaking'], ['Leadership', '\\bleadership\\b|\\bled a team\\b']
  ].map(([label, src, flags]) => ({ label, re: new RegExp(src, flags === undefined ? 'i' : flags) }));

  const ROLE_PATTERNS = [
    'software engineer', 'software developer', 'frontend engineer', 'backend engineer', 'full stack', 'data scientist', 'data analyst',
    'data engineer', 'machine learning engineer', 'ml engineer', 'product designer', 'ux designer', 'ui designer', 'product manager',
    'business analyst', 'financial analyst', 'security engineer', 'devops engineer', 'site reliability', 'mobile engineer', 'ios engineer',
    'android engineer', 'qa engineer', 'research scientist', 'quantitative', 'marketing', 'mechanical engineer', 'electrical engineer'
  ];

  const LEVELS = {
    student: { good: /\b(intern(ship)?|co-?op|new (college )?grad(uate)?|college grad(uate)?|university grad(uate)?|grad|graduate|entry[- ]level|junior|jr\.?|associate|early (career|talent)|campus|residency|class of 20\d\d|20(2[6-9]) start|\bI\b(?!\w))\b/i, label: 'Internships + new grad' },
    intern: { good: /\b(intern(ship)?|co-?op|summer (20\d\d|analyst|associate))\b/i, label: 'Internships' },
    newgrad: { good: /\b(new (college )?grad(uate)?|college grad(uate)?|university grad(uate)?|grad|graduate|entry[- ]level|junior|jr\.?|associate|early (career|talent)|campus|class of 20\d\d|20(2[6-9]) start|\bI\b(?!\w))\b/i, label: 'New grad / entry' },
    entry: { good: /\b(entry[- ]level|junior|jr\.?|associate|\bI\b(?!\w)|\bII\b)\b/i, label: 'Early career (0–2 yrs)' },
    any: { good: null, label: 'Any level' }
  };
  const SENIOR = /\b(senior|sr\.?|staff|principal|lead|manager|director|head of|vp|architect|distinguished|\bIII\b|\bIV\b)\b/i;
  const INTERN = /\b(intern(ship)?|co-?op)\b/i;

  /* ---------- text helpers (no DOM, so they work in the service worker) ---------- */
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', mdash: '—', ndash: '–', hellip: '…' };
  const decode = s => String(s || '').replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
    if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return isFinite(n) ? String.fromCodePoint(n) : m; }
    return ENT[e.toLowerCase()] ?? m;
  });
  const toText = html => decode(decode(String(html || '')).replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9+#]+/g, ' ').trim();

  function extractSkills(text) {
    const t = String(text || '');
    return SKILLS.filter(s => s.re.test(t)).map(s => s.label);
  }
  function guessRoles(text) {
    const t = norm(text);
    const found = ROLE_PATTERNS.filter(r => t.includes(r));
    return found.length ? found.slice(0, 4) : ['software engineer'];
  }

  /* ---------- sources ---------- */
  async function getJson(url, ms = 15000) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(url, { signal: ctl.signal, credentials: 'omit' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally { clearTimeout(t); }
  }
  const toDay = d => { if (!d) return ''; const x = new Date(typeof d === 'number' && d < 1e12 ? d * 1000 : d); return isNaN(x) ? '' : x.toISOString().slice(0, 10); };

  const GH_LISTS = {
    newgrad: { url: 'https://raw.githubusercontent.com/SimplifyJobs/New-Grad-Positions/dev/.github/scripts/listings.json', pre: 'sg', source: 'New-grad list · GitHub' },
    intern: { url: 'https://raw.githubusercontent.com/SimplifyJobs/Summer2027-Internships/dev/.github/scripts/listings.json', pre: 'si', source: 'Internship list · GitHub' }
  };
  async function githubList(which, p) {
    const L = GH_LISTS[which];
    let list;
    try { list = await getJson(L.url, 90000); }
    catch (e) { await new Promise(r => setTimeout(r, 1500)); list = await getJson(L.url, 90000); } // one retry
    const cutoff = Date.now() / 1000 - (p.maxAgeDays || 14) * 86400;
    return (Array.isArray(list) ? list : []).filter(x => x.active && x.is_visible !== false && (x.date_posted || 0) >= cutoff).map(x => {
      const locs = x.locations || [];
      return {
        id: L.pre + ':' + x.id, title: x.title, company: x.company_name, url: x.url, posted: toDay(x.date_posted),
        location: locs.slice(0, 2).join(' · ') + (locs.length > 2 ? ` +${locs.length - 2}` : ''),
        category: x.category || '', sponsorField: x.sponsorship || '',
        text: '', curated: which, source: L.source
      };
    });
  }

  // "Posted Today" / "Posted Yesterday" / "Posted 3 Days Ago" / "Posted 30+ Days Ago"
  function workdayDate(s) {
    const t = String(s || '').toLowerCase();
    const d = new Date();
    if (/today/.test(t)) return toDay(d);
    if (/yesterday/.test(t)) { d.setDate(d.getDate() - 1); return toDay(d); }
    const m = t.match(/(\d+)\+?\s*days?/);
    if (m) { d.setDate(d.getDate() - Number(m[1])); return toDay(d); }
    return '';
  }

  const SOURCES = {
    async greenhouse(c) {
      const j = await getJson(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(c.slug)}/jobs?content=true`);
      return (j.jobs || []).map(x => ({
        id: 'gh:' + x.id, title: x.title, company: x.company_name || c.name, location: x.location?.name || '',
        url: x.absolute_url, posted: toDay(x.first_published || x.updated_at), text: toText(x.content), source: c.name + ' · Greenhouse'
      }));
    },
    async lever(c) {
      const j = await getJson(`https://api.lever.co/v0/postings/${encodeURIComponent(c.slug)}?mode=json`);
      return (Array.isArray(j) ? j : []).map(x => ({
        id: 'lv:' + x.id, title: x.text, company: c.name, url: x.hostedUrl,
        location: [x.workplaceType === 'remote' ? 'Remote' : '', x.categories?.location].filter(Boolean).join(' · '),
        posted: toDay(x.createdAt), text: (x.descriptionPlain || '') + ' ' + (x.lists || []).map(l => toText(l.content)).join(' '), source: c.name + ' · Lever'
      }));
    },
    async ashby(c) {
      const j = await getJson(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(c.slug)}?includeCompensation=true`);
      return (j.jobs || []).filter(x => x.isListed !== false).map(x => ({
        id: 'ab:' + x.id, title: x.title, company: c.name, url: x.jobUrl || x.applyUrl,
        location: [x.isRemote ? 'Remote' : '', x.location].filter(Boolean).join(' · '), posted: toDay(x.publishedAt),
        text: x.descriptionPlain || toText(x.descriptionHtml), salary: x.compensation?.compensationTierSummary || '', source: c.name + ' · Ashby'
      }));
    },
    // Workday: the public "cxs" search API its own career sites use. slug = "<host>/<site>"
    async workday(c, p) {
      const [host, site] = c.slug.split('/');
      const tenant = host.split('.')[0];
      const terms = [...new Set([(p.roles && p.roles[0]) || 'software', p.level === 'intern' ? 'intern' : p.level === 'any' ? '' : 'new grad'])].filter(t => t !== undefined);
      const out = [];
      for (const term of terms) {
        for (const offset of [0, 20]) {
          const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 15000);
          let j;
          try {
            const r = await fetch(`https://${host}/wday/cxs/${tenant}/${site}/jobs`, { method: 'POST', signal: ctl.signal, credentials: 'omit', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ appliedFacets: {}, limit: 20, offset, searchText: term }) });
            if (!r.ok) throw new Error('HTTP ' + r.status);
            j = await r.json();
          } finally { clearTimeout(t); }
          const list = j.jobPostings || [];
          for (const x of list) out.push({
            id: 'wd:' + tenant + ':' + (x.bulletFields && x.bulletFields[0] || x.externalPath), title: x.title, company: c.name,
            location: x.locationsText || '', url: `https://${host}/${site}${x.externalPath}`, posted: workdayDate(x.postedOn), text: '', source: c.name + ' · Workday'
          });
          if (list.length < 20) break;
        }
      }
      return out;
    },
    async smartrecruiters(c) {
      const j = await getJson(`https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(c.slug)}/postings?limit=100`);
      return (j.content || []).map(x => ({
        id: 'sr:' + x.id, title: x.name, company: (x.company && x.company.name) || c.name, url: `https://jobs.smartrecruiters.com/${encodeURIComponent(c.slug)}/${x.id}`,
        location: [x.location && x.location.remote ? 'Remote' : '', [x.location && x.location.city, x.location && x.location.region].filter(Boolean).join(', ')].filter(Boolean).join(' · '),
        posted: toDay(x.releasedDate), text: '', source: c.name + ' · SmartRecruiters'
      }));
    },
    async workable(c) {
      const j = await getJson(`https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(c.slug)}?details=true`);
      return (j.jobs || []).map(x => ({
        id: 'wk:' + (x.shortcode || x.id), title: x.title, company: j.name || c.name, url: x.url || x.shortlink || `https://apply.workable.com/${c.slug}/j/${x.shortcode}/`,
        location: [x.telecommuting ? 'Remote' : '', [x.city, x.state].filter(Boolean).join(', ')].filter(Boolean).join(' · '),
        posted: toDay(x.published_on || x.created_at), text: toText(x.description), source: c.name + ' · Workable'
      }));
    },
    async bamboohr(c) {
      const j = await getJson(`https://${encodeURIComponent(c.slug)}.bamboohr.com/careers/list`);
      return (j.result || []).map(x => ({
        id: 'bh:' + c.slug + ':' + x.id, title: x.jobOpeningName, company: c.name, url: `https://${c.slug}.bamboohr.com/careers/${x.id}`,
        location: [x.isRemote ? 'Remote' : '', x.location ? [x.location.city, x.location.state].filter(Boolean).join(', ') : ''].filter(Boolean).join(' · '),
        posted: '', text: '', source: c.name + ' · BambooHR'
      }));
    },
    async recruitee(c) {
      const j = await getJson(`https://${encodeURIComponent(c.slug)}.recruitee.com/api/offers/`);
      return (j.offers || []).map(x => ({
        id: 'rc:' + x.id, title: x.title, company: x.company_name || c.name, url: x.careers_url,
        location: [x.remote ? 'Remote' : '', x.location].filter(Boolean).join(' · '), posted: toDay(x.published_at || x.created_at),
        text: toText(x.description) + ' ' + toText(x.requirements), source: c.name + ' · Recruitee'
      }));
    },
    async themuse(p) {
      const lv = p.level === 'intern' ? ['Internship'] : p.level === 'any' ? ['Internship', 'Entry Level', 'Mid Level'] : ['Entry Level', 'Internship'];
      const qs = lv.map(l => 'level=' + encodeURIComponent(l)).join('&');
      const pages = await Promise.allSettled([1, 2, 3].map(n => getJson(`https://www.themuse.com/api/public/jobs?${qs}&page=${n}&descending=true`)));
      return pages.filter(r => r.status === 'fulfilled').flatMap(r => r.value.results || []).map(x => ({
        id: 'mu:' + x.id, title: x.name, company: x.company?.name || '', location: (x.locations || []).map(l => l.name).slice(0, 2).join(' · '),
        url: x.refs?.landing_page, posted: toDay(x.publication_date), text: toText(x.contents), source: 'The Muse'
      }));
    },
    async github(p) {
      const want = p.level === 'intern' ? ['intern'] : p.level === 'newgrad' || p.level === 'entry' ? ['newgrad'] : ['newgrad', 'intern'];
      const res = await Promise.allSettled(want.map(w => githubList(w, p)));
      if (res.every(r => r.status === 'rejected')) throw res[0].reason;
      return res.filter(r => r.status === 'fulfilled').flatMap(r => r.value);
    },
    async remotive(p) {
      const q = encodeURIComponent((p.roles[0] || 'software'));
      const j = await getJson(`https://remotive.com/api/remote-jobs?limit=150&search=${q}`);
      return (j.jobs || []).map(x => ({
        id: 're:' + x.id, title: x.title, company: x.company_name, location: 'Remote' + (x.candidate_required_location ? ' · ' + x.candidate_required_location : ''),
        url: x.url, posted: toDay(x.publication_date), text: toText(x.description), salary: x.salary || '', source: 'Remotive'
      }));
    }
  };

  /* ---------- trust ---------- */
  // Only reputable sources are used. On top of that, drop postings with classic scam signals.
  const SCAM = /(pay (a|the) (fee|deposit)|training fee|registration fee|send (you )?a check|cashier'?s check|purchase (your own )?equipment and (be|get) reimbursed|interview (via|on|over) (telegram|whatsapp|google hangouts)|contact (us )?on (telegram|whatsapp)|wire transfer|crypto(currency)? payment|no experience.{0,40}\$\d{3,}.{0,20}(per|a) (day|week)|work from home.{0,40}\$\d{3,}.{0,20}(per|a) day)/i;
  const SOURCE_INFO = [
    { id: 'companies', name: 'Company career boards', url: 'https://www.greenhouse.com', trust: 'Direct from employer',
      about: 'Official careers sites companies run themselves on Workday, Greenhouse, Lever, Ashby, SmartRecruiters, Workable, BambooHR and Recruitee (used by NVIDIA, Stripe, OpenAI, SpaceX and thousands more). Every posting comes straight from the employer.' },
    { id: 'github', name: 'New-grad & internship lists (GitHub)', url: 'https://github.com/SimplifyJobs/New-Grad-Positions', trust: 'Community-verified',
      about: 'The open-source SimplifyJobs lists that most CS students use, updated daily by Simplify and student contributors. Every entry links to the employer\'s own application page.' },
    { id: 'themuse', name: 'The Muse', url: 'https://www.themuse.com', trust: 'Curated job site',
      about: 'A well-known career site that partners directly with employers. Strong for internships and entry-level roles, mostly in the US.' },
    { id: 'remotive', name: 'Remotive', url: 'https://remotive.com', trust: 'Hand-reviewed remote board',
      about: 'A long-running remote-jobs board whose team reviews listings by hand before they go live.' }
  ];

  /* ---------- scoring ---------- */
  function roleCategories(roles) {
    const out = new Set();
    for (const r of roles.map(norm)) {
      if (/data|machine learning|\bml\b|\bai\b|research|analyst|scientist/.test(r)) out.add('AI/ML/Data');
      if (/software|frontend|backend|full stack|developer|mobile|ios|android|devops|reliability|security|qa|engineer/.test(r) && !/hardware|electrical|mechanical/.test(r)) out.add('Software');
      if (/product manager|product management|\bpm\b|designer|ux|ui/.test(r)) out.add('Product');
      if (/hardware|electrical|embedded|mechanical|fpga/.test(r)) out.add('Hardware');
      if (/quant/.test(r)) out.add('Quant');
    }
    return out;
  }

  function score(job, p, skillSet) {
    const title = job.title || '';
    const nt = norm(title);
    let s = 0;
    const why = [];

    // role fit (title)
    const roleHit = p.roles.find(r => nt.includes(norm(r)));
    const wantCats = roleCategories(p.roles);
    const catHit = job.category && wantCats.has(job.category);
    if (roleHit) { s += 42; why.push('Role match'); }
    else if (catHit) { s += 30; why.push(job.category + ' role'); }
    else {
      const words = new Set(p.roles.flatMap(r => norm(r).split(' ')).filter(w => w.length > 2 && !['engineer', 'analyst', 'manager'].includes(w)));
      const partial = nt.split(' ').some(w => words.has(w));
      const generic = p.roles.some(r => norm(r).split(' ').some(w => ['engineer', 'analyst', 'designer', 'developer', 'scientist'].includes(w) && nt.includes(w)));
      if (partial) s += 24; else if (generic) s += 14;
    }

    // category fit (GitHub lists tag each role)
    if (job.category && wantCats.size) s += catHit ? 10 : -14;

    // level fit
    const lvl = LEVELS[p.level] || LEVELS.any;
    if (job.curated) {
      if (SENIOR.test(title)) s -= 45;
      s += 20; why.push(job.curated === 'intern' ? 'Internship list' : 'New-grad list');
    } else if (p.level !== 'any') {
      if (SENIOR.test(title)) s -= 45;
      if (p.level === 'intern' && !INTERN.test(title)) s -= 25;
      if ((p.level === 'newgrad' || p.level === 'entry') && INTERN.test(title)) s -= 20;
      if (lvl.good && lvl.good.test(title)) { s += 20; why.push(lvl.label); }
    }

    // skills overlap (title + description)
    const hay = title + ' ' + (job.text || '').slice(0, 12000);
    const matched = SKILLS.filter(k => skillSet.has(k.label) && k.re.test(hay)).map(k => k.label);
    // Curated lists have no description: give neutral skill credit instead of zero
    if (!job.text) s += job.curated ? 15 : 12;
    else s += Math.min(38, matched.length * 6.5);

    // location
    const locs = p.locations.split(/[,;]/).map(x => x.trim().toLowerCase()).filter(Boolean);
    const jl = (job.location || '').toLowerCase();
    const remote = /remote|anywhere/.test(jl);
    if (locs.length) {
      if (locs.some(l => jl.includes(l)) || (remote && p.remoteOk)) s += 6;
      else if (jl) s -= 18;
    } else if (remote && p.remoteOk) s += 3;

    // work authorization
    // (restricted jobs are hidden by the display filter, not scored down, so turning the filter off brings them back)
    if (p.visa === 'need' && job.visa === 'yes') { s += 8; why.push('Sponsors visa'); }

    return { score: Math.max(0, Math.min(99, Math.round(s))), matched, why };
  }

  /* ---------- refresh ---------- */
  async function mapLimit(items, n, fn) {
    const out = []; let i = 0;
    await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) { const k = i++; out[k] = await fn(items[k]).then(v => ({ ok: true, v }), e => ({ ok: false, e })); }
    }));
    return out;
  }

  async function refresh(state, opts = {}) {
    const p = state.profile;
    const prev = (await global.Frost.getKey(FEED_KEY)) || { items: [] };
    const skillSet = new Set(p.skills);
    const roles = p.roles.length ? p.roles : guessRoles(p.resumeText);
    const prof = { ...p, roles };

    const tasks = [
      ...p.companies.filter(c => SOURCES[c.ats]).map(c => ({ name: c.name, run: () => SOURCES[c.ats](c, prof) })),
      ...['github', 'themuse', 'remotive'].filter(k => p.sources[k]).map(k => ({ name: { github: 'GitHub lists', themuse: 'The Muse', remotive: 'Remotive' }[k], run: () => SOURCES[k](prof) }))
    ];
    const results = await mapLimit(tasks, 4, t => t.run());
    const status = {};
    let raw = [];
    const errors = {};
    results.forEach((r, i) => {
      status[tasks[i].name] = r.ok ? r.v.length : 'error';
      if (r.ok) raw = raw.concat(r.v);
      else errors[tasks[i].name] = String(r.e && (r.e.name === 'AbortError' ? 'timed out' : r.e.message) || 'failed').slice(0, 80);
    });

    const cutoff = new Date(Date.now() - (p.maxAgeDays || 14) * 864e5).toISOString().slice(0, 10);
    const hidden = new Set(p.hidden || []);
    const seen = new Set();
    const items = [];
    let flagged = 0;
    for (const j of raw) {
      if (!j.title || !j.url || hidden.has(j.id)) continue;
      if (j.posted && j.posted < cutoff) continue;
      if (SCAM.test(j.title + ' ' + (j.text || '').slice(0, 15000))) { flagged++; continue; }
      const dedupe = norm(j.company + ' ' + j.title + ' ' + j.location);
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);
      j.visa = global.FrostJobs ? global.FrostJobs.classifyVisa(j.text, j.sponsorField) : '';
      const sc = score(j, prof, skillSet);
      if (sc.score < 30) continue;
      items.push({
        id: j.id, title: j.title, company: j.company, location: j.location, url: j.url, posted: j.posted, salary: j.salary || '',
        source: j.source, score: sc.score, matched: sc.matched.slice(0, 6), why: sc.why, category: j.category || '', visa: j.visa || ''
      });
    }
    // ---- merge into the archive: nothing is lost on refresh ----
    const Fr = global.Frost;
    const today = Fr.dayKey();
    const arch = new Map((prev.items || []).map(x => [x.id, { firstSeen: today, lastSeen: today, ...x, isNew: false }]));
    let added = 0;
    for (const it of items) {
      const old = arch.get(it.id);
      if (old) Object.assign(old, it, { firstSeen: old.firstSeen, lastSeen: today, isNew: false, opened: old.opened });
      else { arch.set(it.id, { ...it, firstSeen: today, lastSeen: today, isNew: true }); added++; }
    }
    const keep = p.keepDays || 30;
    const tracked = new Set(state.jobs.map(j => j.link));
    let all = [...arch.values()].filter(x => !hidden.has(x.id))
      .filter(x => x.lastSeen >= Fr.addDays(today, tracked.has(x.url) ? -90 : -keep));
    // cap the inbox so it never overflows: best + newest first
    // keep variety: at most 25 roles per company, 500 total
    const perCo = {};
    const inbox = all.filter(x => !tracked.has(x.url))
      .sort((a, b) => b.score - a.score || (b.firstSeen || '').localeCompare(a.firstSeen || ''))
      .filter(x => { const k = norm(x.company); perCo[k] = (perCo[k] || 0) + 1; return perCo[k] <= 25; })
      .slice(0, 500);
    all = [...inbox, ...all.filter(x => tracked.has(x.url))];
    const feed = {
      updated: new Date().toISOString(), day: today, scanned: raw.length, flagged, status, errors, added, items: all,
      kept: items.length, keptBySource: items.reduce((o, x) => { const k = /GitHub/.test(x.source) ? 'GitHub lists' : /Muse/.test(x.source) ? 'The Muse' : /Remotive/.test(x.source) ? 'Remotive' : x.company; o[k] = (o[k] || 0) + 1; return o; }, {}),
      newCount: all.filter(x => x.isNew && x.score >= 55).length, manual: !!opts.manual
    };
    await global.Frost.setKey(FEED_KEY, feed);
    return feed;
  }

  /* ---------- follow a company from any of its job links ---------- */
  function companyFromLink(url) {
    const info = global.FrostJobs && global.FrostJobs.fromUrl(url);
    if (info && SOURCES[info.ats] && info.atsCompany && !['themuse', 'remotive', 'github'].includes(info.ats)) return { ats: info.ats, slug: info.atsCompany, name: info.company };
    return null;
  }

  global.FrostFeed = { FEED_KEY, SOURCE_INFO, roleCategories, SKILLS, LEVELS, extractSkills, guessRoles, score, refresh, companyFromLink, toText, SOURCES };
})(typeof window !== 'undefined' ? window : globalThis);
