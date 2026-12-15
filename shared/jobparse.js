/*
 * Frostbyte — job link auto-fill.
 *
 * Paste a job URL → we combine three sources, best first:
 *   1. The posting page itself: schema.org JobPosting JSON-LD (used by LinkedIn,
 *      Indeed, Greenhouse, Lever, Workday, most career sites for Google Jobs),
 *      falling back to <title>/Open Graph tags.
 *   2. Public ATS APIs (Greenhouse, Lever, Ashby), which allow cross-origin reads.
 *   3. The URL itself (ATS slug or domain → company, host → source).
 *
 * Reading arbitrary pages needs the optional host permission (extension only);
 * the user grants it once. Without it we still use 2 + 3.
 */
(function (global) {
  'use strict';

  /*
   * Self-contained on purpose: the popup injects this exact function into the
   * active tab with chrome.scripting.executeScript, so it can't use outer helpers.
   */
  function extractFromDoc(doc, url) {
    doc = doc || document;
    url = url || location.href;
    const clean = s => String(s == null ? '' : s)
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;|&amp;|&#39;|&quot;|&lt;|&gt;/g, m => ({ '&nbsp;': ' ', '&amp;': '&', '&#39;': "'", '&quot;': '"', '&lt;': '<', '&gt;': '>' }[m]))
      .replace(/\s+/g, ' ').trim();
    const meta = n => (doc.querySelector(`meta[property="${n}"],meta[name="${n}"]`) || {}).content || '';
    const out = { role: '', company: '', location: '', salary: '', posted: '', type: '', found: '', parts: null, desc: '' };

    // ---- 1. schema.org JobPosting ----
    const nodes = [];
    const walk = o => {
      if (!o || typeof o !== 'object') return;
      if (Array.isArray(o)) { o.forEach(walk); return; }
      nodes.push(o);
      if (o['@graph']) walk(o['@graph']);
    };
    doc.querySelectorAll('script[type="application/ld+json"]').forEach(s => { try { walk(JSON.parse(s.textContent)); } catch (e) { /* bad JSON */ } });
    const job = nodes.find(n => [].concat(n['@type'] || []).some(t => String(t).toLowerCase() === 'jobposting'));

    if (job) {
      out.found = 'schema';
      out.role = clean(job.title || job.name);
      const org = [].concat(job.hiringOrganization || [])[0];
      out.company = clean(typeof org === 'string' ? org : org && org.name);
      const name = x => (x && typeof x === 'object' ? x.name : x) || '';
      const locs = [].concat(job.jobLocation || []).map(l => {
        const a = (l && l.address) || l;
        if (typeof a === 'string') return clean(a);
        const city = [name(a && a.addressLocality), name(a && a.addressRegion)].filter(Boolean).join(', ');
        return clean(city || name(a && a.addressCountry));
      }).filter(Boolean);
      const remote = /telecommute|remote/i.test(JSON.stringify(job.jobLocationType || '') + JSON.stringify(job.applicantLocationRequirements || ''));
      out.location = [remote ? 'Remote' : ''].concat([...new Set(locs)]).filter(Boolean).slice(0, 2).join(' · ');

      const bs = job.baseSalary || job.estimatedSalary;
      const sal = [].concat(bs || [])[0];
      if (sal) {
        const v = typeof sal.value === 'object' ? sal.value : sal;
        const cur = sal.currency || v.currency || 'USD';
        const sym = cur === 'USD' ? '$' : cur === 'EUR' ? '€' : cur === 'GBP' ? '£' : cur + ' ';
        const unit = String(v.unitText || sal.unitText || '').toUpperCase();
        const money = n => { n = Number(n); if (!isFinite(n) || !n) return ''; return n >= 1000 ? sym + Math.round(n / 1000) + 'k' : sym + (Math.round(n * 100) / 100); };
        const lo = money(v.minValue != null ? v.minValue : v.value), hi = money(v.maxValue);
        const per = unit === 'HOUR' ? '/hr' : unit === 'YEAR' ? '/yr' : unit === 'MONTH' ? '/mo' : '';
        if (lo) out.salary = (hi && hi !== lo ? lo + '–' + hi : lo) + per;
      }
      out.posted = String(job.datePosted || '').slice(0, 10);
      out.desc = clean(job.description).slice(0, 20000);
      out.type = [].concat(job.employmentType || []).join(', ').replace(/_/g, ' ').toLowerCase();
    }

    // ---- 2. title / Open Graph fallback ----
    if (!out.role || !out.company) {
      let t = clean(meta('og:title') || doc.title).replace(/^\(\d+\)\s*/, '');
      let m = t.match(/^(.+?) hiring (.+?)(?: in (.+?))?(?:\s*\|\s*LinkedIn)?$/i);
      if (m) {
        out.company = out.company || m[1]; out.role = out.role || m[2]; out.location = out.location || m[3] || '';
      } else {
        t = t.replace(/\s*[|–—-]\s*(LinkedIn|Indeed(\.com)?|Glassdoor|Handshake|Wellfound|Built ?In.*|Careers?|Jobs?)\s*$/i, '');
        m = t.match(/^(?:Job Application for\s+)?(.+?)\s+(?:at|@)\s+(.+)$/i);
        if (m) { out.role = out.role || m[1]; out.company = out.company || m[2]; }
        else {
          const parts = t.split(/\s+[|–—-]\s+/).map(clean).filter(Boolean);
          if (parts.length >= 2) {
            out.parts = parts;
            out.role = out.role || parts[0];
            out.company = out.company || (parts.length === 3 ? parts[1] : parts[parts.length - 1]);
            if (parts.length === 3 && !out.location) out.location = parts[2];
          } else if (t && !/^(careers?|jobs?|home)$/i.test(t)) out.role = out.role || t;
        }
      }
      out.company = out.company || clean(meta('og:site_name'));
      if (!out.found && (out.role || out.company)) out.found = 'meta';
    }
    if (!out.desc && doc.body) out.desc = clean(doc.body.innerText || doc.body.textContent || '').slice(0, 20000);
    return out;
  }

  /* ---------- visa / work authorization ---------- */
  // 'citizen' = citizenship or security clearance required, 'no' = no sponsorship, 'yes' = sponsors, '' = not mentioned
  const VISA = {
    citizen: /(u\.?s\.? citizen(ship)?\s*(is\s*|status\s*)?(required|only)|must (be|hold) (a )?u\.?s\.? citizen|only u\.?s\.? citizens|citizenship (is )?required|requires? u\.?s\.? citizenship|(active|current|existing)?\s*(secret|top secret|ts\/sci|ts\/sci with poly|public trust) (security )?clearance|security clearance (is )?(required|needed)|ability to (obtain|maintain) (a |an )?(u\.?s\.? )?(government |security )?clearance|eligib(le|ility) (for|to obtain) (a )?(security )?clearance|clearance required|\bitar\b|export[- ]control(led)?(regulations)?.{0,60}u\.?s\.? person|must be a u\.?s\.? person|\bu\.?s\.? persons? (only|status)|green card holders? only)/i,
    no: /(no (visa |immigration |h-?1b )?sponsorship|not (be )?(able|eligible|offering|providing|sponsoring) (to )?(provide |offer |support )?(visa |immigration |employment )?(sponsorship|visas?)|(will|do|does|can|are|is) not (be )?(able to )?(provide|offer|sponsor|support)( (visa|immigration|work authorization|employment))?( sponsorship)?\b|without (the )?(need for |requiring )?(current or future |now or in the future,? )?(visa |immigration |employer )?sponsorship|not sponsor(ing)? (visas?|h-?1b|work)|sponsorship (is |will )?not (be )?(available|offered|provided|considered)|unable to (provide |offer )?sponsor|(must|should) (not require|be legally authorized to work in the (u\.?s\.?|united states) without))/i,
    yes: /(visa sponsorship (is |will be )?(available|offered|provided|possible)|(we|company) (will |can |do |is able to )?sponsor (visas?|h-?1b|work)|sponsorship (is )?available|offers? (visa |h-?1b )?sponsorship|h-?1b (visa )?sponsorship (available|offered|provided)|open to sponsor|immigration support|\b(stem )?opt\b.{0,40}(welcome|eligible|accepted|encouraged|considered)|(welcome|accept|consider)s?.{0,40}\b(opt|cpt)\b|willing to sponsor)/i
  };
  function classifyVisa(text, field) {
    const f = String(field || '').toLowerCase();
    if (/citizenship is required|u\.?s\.? citizenship/.test(f)) return 'citizen';
    if (/does not offer|no sponsorship/.test(f)) return 'no';
    if (/offers sponsorship/.test(f)) return 'yes';
    const t = String(text || '');
    if (!t) return '';
    if (VISA.citizen.test(t)) return 'citizen';
    if (VISA.no.test(t)) return 'no';
    if (VISA.yes.test(t)) return 'yes';
    return '';
  }
  const VISA_LABEL = { yes: '🛂 Sponsors visa', no: '🚫 No sponsorship', citizen: '🇺🇸 Citizens / clearance only' };

  /* ---------- URL heuristics ---------- */
  const nice = s => decodeURIComponent(s || '').replace(/[-_+]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).trim();

  function fromUrl(raw) {
    let u;
    try { u = new URL(String(raw || '').trim()); } catch (e) { return null; }
    if (!/^https?:$/.test(u.protocol)) return null;
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    const seg = u.pathname.split('/').filter(Boolean);
    const r = { link: u.href, host, source: 'Company site', company: '', ats: '', atsCompany: '', jobId: '' };

    if (/(^|\.)linkedin\.com$/.test(host)) r.source = 'LinkedIn';
    else if (/(^|\.)indeed\./.test(host)) r.source = 'Indeed';
    else if (/joinhandshake\.com$/.test(host)) r.source = 'Handshake';
    else if (/glassdoor\.|wellfound\.com|builtin/.test(host)) r.source = 'Other';

    let m;
    if (/(^|\.)greenhouse\.io$/.test(host)) {
      r.ats = 'greenhouse';
      r.atsCompany = seg[0] === 'embed' ? u.searchParams.get('for') : seg[0];
      const i = seg.indexOf('jobs');
      r.jobId = (i >= 0 && seg[i + 1]) || u.searchParams.get('token') || u.searchParams.get('gh_jid') || '';
    } else if (/^jobs\.(eu\.)?lever\.co$/.test(host)) {
      r.ats = 'lever'; r.atsCompany = seg[0]; r.jobId = seg[1] || '';
    } else if (host === 'jobs.ashbyhq.com') {
      r.ats = 'ashby'; r.atsCompany = seg[0]; r.jobId = seg[1] || '';
    } else if ((m = host.match(/^([^.]+)\.wd\d+\.myworkdayjobs\.com$/))) {
      r.ats = 'workday';
      const site = seg.find(s => !/^[a-z]{2}(-[a-z]{2})?$/i.test(s) && s !== 'job' && s !== 'details');
      r.atsCompany = site ? host + '/' + site : '';
      r.company = nice(m[1]);
    } else if ((m = host.match(/^([^.]+)\.bamboohr\.com$/))) {
      r.ats = 'bamboohr'; r.atsCompany = m[1];
    } else if ((m = host.match(/^([^.]+)\.recruitee\.com$/))) {
      r.ats = 'recruitee'; r.atsCompany = m[1];
    } else if (host === 'jobs.smartrecruiters.com' || host === 'apply.workable.com') {
      r.ats = host.includes('workable') ? 'workable' : 'smartrecruiters'; r.atsCompany = seg[0];
    }

    if (r.atsCompany && !r.company) r.company = nice(r.atsCompany.split('/')[0].split('.')[0]);
    else if (!r.company && r.source === 'Company site') {
      const parts = host.split('.');
      const core = parts.length > 2 ? parts[parts.length - 2] : parts[0];
      if (!/^(google|icims|taleo|jobvite|bamboohr|ultipro|paylocity|adp|oraclecloud|successfactors|co|com)$/.test(core)) r.company = nice(core);
    }
    return r;
  }

  /* ---------- public ATS APIs (CORS-friendly, no permission needed) ---------- */
  async function getJson(url, ms = 8000) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(url, { signal: ctl.signal, credentials: 'omit' });
      return r.ok ? await r.json() : null;
    } catch (e) { return null; } finally { clearTimeout(t); }
  }

  async function fromAts(info) {
    if (!info || !info.atsCompany) return null;
    const co = encodeURIComponent(info.atsCompany);
    if (info.ats === 'greenhouse' && info.jobId) {
      const j = await getJson(`https://boards-api.greenhouse.io/v1/boards/${co}/jobs/${encodeURIComponent(info.jobId)}`);
      if (j && j.title) return { role: j.title, company: j.company_name || '', location: (j.location && j.location.name) || '', desc: String(j.content || '').replace(/&lt;|&gt;|&amp;|&quot;|&#39;/g, ' ').replace(/<[^>]+>/g, ' '), via: 'Greenhouse' };
    }
    if (info.ats === 'lever' && info.jobId) {
      const j = await getJson(`https://api.lever.co/v0/postings/${co}/${encodeURIComponent(info.jobId)}`);
      if (j && j.text) {
        const c = j.categories || {};
        const loc = [j.workplaceType === 'remote' ? 'Remote' : '', c.location].filter(Boolean).join(' · ');
        return { role: j.text, location: loc, type: (c.commitment || '').toLowerCase(), desc: j.descriptionPlain || '', via: 'Lever' };
      }
    }
    if (info.ats === 'ashby' && info.jobId) {
      const b = await getJson(`https://api.ashbyhq.com/posting-api/job-board/${co}`);
      const j = b && (b.jobs || []).find(x => x.id === info.jobId);
      if (j) return { role: j.title, location: [j.isRemote ? 'Remote' : '', j.location].filter(Boolean).join(' · '), type: (j.employmentType || '').toLowerCase(), desc: j.descriptionPlain || '', via: 'Ashby' };
    }
    return null;
  }

  /* ---------- reading the posting page (extension + permission) ---------- */
  const ORIGINS = ['https://*/*', 'http://*/*'];
  const isExt = () => typeof chrome !== 'undefined' && !!(chrome.permissions && chrome.runtime && chrome.runtime.id);

  async function canReadPages() {
    if (!isExt()) return false;
    try { return await chrome.permissions.contains({ origins: ORIGINS }); } catch (e) { return false; }
  }
  // Must be called from a click/paste handler (Chrome requires a user gesture).
  async function requestPageAccess() {
    if (!isExt()) return false;
    try { return await chrome.permissions.request({ origins: ORIGINS }); } catch (e) { return false; }
  }

  async function fromPage(url) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 10000);
    try {
      const r = await fetch(url, { signal: ctl.signal, credentials: 'omit' });
      if (!r.ok) return null;
      const html = await r.text();
      const doc = new DOMParser().parseFromString(html, 'text/html');
      return extractFromDoc(doc, url);
    } catch (e) { return null; } finally { clearTimeout(t); }
  }

  /* ---------- merge ---------- */
  const same = (a, b) => a && b && a.toLowerCase().replace(/[^a-z0-9]/g, '') === b.toLowerCase().replace(/[^a-z0-9]/g, '');

  function merge(info, page, ats) {
    page = page && (page.role || page.company) ? { ...page } : null;
    // "Company - Role" titles (e.g. Lever): swap if the "role" is really the company.
    if (page && page.found === 'meta' && page.parts && info && info.company && same(page.role, info.company)) {
      page.role = page.parts[1] || ''; page.company = page.parts[0];
    }
    const pick = k => (page && page.found === 'schema' && page[k]) || (ats && ats[k]) || (page && page[k]) || (k === 'company' && info && info.company) || '';
    const fields = {
      role: pick('role'), company: pick('company'), location: pick('location'), salary: pick('salary'),
      source: (info && info.source) || 'Company site', link: (info && info.link) || ''
    };
    const extra = { posted: (page && page.posted) || '', type: (page && page.type) || (ats && ats.type) || '', visa: classifyVisa((page && page.desc) || (ats && ats.desc) || '') };
    const via = page && page.found === 'schema' ? 'the job posting' : ats ? ats.via : page ? 'the page title' : 'the link';
    const quality = fields.role && fields.company ? 'full' : fields.company || fields.role ? 'partial' : 'none';
    return { fields, extra, via, quality };
  }

  async function lookup(url, opts = {}) {
    const info = fromUrl(url);
    if (!info) return null;
    const [ats, page] = await Promise.all([fromAts(info), opts.readPage ? fromPage(info.link) : Promise.resolve(null)]);
    return { ...merge(info, page, ats), info, readPage: !!opts.readPage };
  }

  const looksLikeJobUrl = url => {
    const i = fromUrl(url);
    return !!i && (!!i.ats || /\/(jobs?|careers?|positions?|openings?|postings?|vacanc|requisition)|jobs\/view|viewjob|jk=|gh_jid=/i.test(i.link));
  };

  global.FrostJobs = { classifyVisa, VISA_LABEL, extractFromDoc, fromUrl, fromAts, fromPage, merge, lookup, canReadPages, requestPageAccess, looksLikeJobUrl, isExt };
})(typeof window !== 'undefined' ? window : globalThis);
