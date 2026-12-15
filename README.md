<div align="center">

<img src="assets/pip.svg" width="96" alt="Pip the penguin">

# Frostbyte ❄️

**A cozy productivity hub for students: daily habits, winter break goals, a job tracker with link auto-fill, a resume-matched daily job feed, and a Claude (MCP) connector, all in one Chrome extension.**

Vanilla JavaScript · Chrome Manifest V3 · Zero dependencies · 100% local & private

[Live demo](#-run-it-as-a-website-github-pages) · [Install](#-install-the-chrome-extension) · [Features](#-features) · [Claude connector](mcp/README.md) · [Architecture](#-architecture)

<img src="docs/today.png" alt="Frostbyte dashboard, Today view" width="880">

</div>

---

## ✨ Features

### 🧊 Toolbar popup
Click the penguin (or press <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd>) to get a quick look at your day: a progress ring, checkable habits and tasks, a quick-add box, goal progress, and a confetti burst when you finish everything.

<img src="docs/popup.png" alt="Popup" width="300">

### ☀️ Today: habits + tasks
- **Daily habits** reset every morning and build 🔥 **streaks**
- **One-off tasks** with priorities. Unfinished tasks **carry over** to the next day automatically
- **Consistency heatmap** showing the last 4 weeks of habit completion
- A **winter break countdown** showing how far through your break you are

### 🎯 Winter break goals
- Measurable goals (target + unit + deadline) with one-click **+ / −** progress
- **Pace tracking** tells you whether you're *on pace* or *behind* based on time elapsed
- **Auto-tracked goals**: link a goal (e.g. "Send 40 applications") to the Job Tracker and it updates itself

<img src="docs/goals.png" alt="Goals view (Winter Berry theme)" width="880">

### 💼 Job application tracker
- **Paste a link → auto-fill.** Drop in any job URL and Frostbyte fills in the role, company, location, pay, source and posting date. It reads the posting's `schema.org/JobPosting` data (the same data Google Jobs uses), plus the public Greenhouse / Lever / Ashby APIs, and falls back to the page title and URL
- **"Save this job" from any tab.** On a job page, the popup detects the posting and saves it to your Wishlist or logs it as Applied in one click, with a follow-up set for a week later
- **Kanban board** with drag-and-drop across stages: Wishlist → Applied → Assessment → Interview → Offer / Rejected
- **Table view** with inline status changes
- **Pipeline stats**: total, this week, in progress, interviews, offers, response rate
- **Follow-up reminders**: overdue follow-ups are flagged on cards and in the sidebar badge
- Instant **search**, plus **CSV export** for spreadsheets

<img src="docs/jobs.png" alt="Job tracker board" width="880">

<img src="docs/autofill.png" alt="Paste a link and the application auto-fills" width="620">

### 🔎 Daily job feed, matched to your resume
- Upload your resume (PDF or text). Skills and target roles are extracted **on your device**
- Every day the background worker scans reputable sources and ranks new postings with a **match score** based on role fit, level fit (internships + new grad by default), skill overlap and location
- Save a match to your tracker in one click, hide ones you don't want, and get a toolbar badge when new strong matches arrive
- **Scam filter** drops postings with classic red flags (upfront fees, "interview on Telegram", check deposits)

**Sources (all free, no API keys, reputable only):**

| Source | What it is | Why it's trustworthy |
|---|---|---|
| Company career boards on [Greenhouse](https://www.greenhouse.com), [Lever](https://www.lever.co), [Ashby](https://www.ashbyhq.com) | Official job boards run by the employers themselves. Follows Stripe, Figma, Airbnb, Discord, Robinhood, Palantir, Ramp, Linear and OpenAI by default, and you can follow any other company by pasting one of its job links | Postings come **directly from the employer** |
| [The Muse](https://www.themuse.com) | Established career site with internship and entry-level filters (US-heavy) | Partners directly with employers |
| [Remotive](https://remotive.com) | Long-running remote-jobs board | Listings are **hand-reviewed** before publishing |

<img src="docs/feed.png" alt="Job feed matched to a resume" width="880">

### 🤖 Connect Claude (MCP)
A zero-dependency [MCP server](mcp/README.md) lets Claude Desktop or Claude Code update Frostbyte while you work. It can check off a task when you finish it together, log the application you just sent, add progress to a goal, or tell you what's left today. Claude's changes are tagged 🤖 in the UI. Everything stays on your machine and is protected by a secret connection code. [Setup guide →](mcp/README.md)

<img src="docs/claude.png" alt="Changes from Claude in Frostbyte" width="880">

### 🎨 Themes
Six hand-tuned themes (**Midnight Frost, Aurora, Hot Cocoa, Winter Berry, Snow Day, Sakura Latte**), a **custom accent color** picker, and optional falling snow. You can switch themes from Settings, the sidebar dots, or the popup.

| Snow Day | Hot Cocoa |
|---|---|
| <img src="docs/today-light.png" width="430"> | <img src="docs/jobs-cocoa.png" width="430"> |

### 🔒 Private by design
No accounts, no servers, no analytics. Your resume is parsed locally and never uploaded. Permissions: `storage`, `alarms` (daily feed refresh), plus `activeTab` + `scripting` so the popup can read the job page you're on when you click it. Reading pasted links, job boards and the local Claude connector uses one **optional** host permission that Chrome asks you for once. Data lives in `chrome.storage.local` (extension) or `localStorage` (website). You can **export/import a JSON backup** anytime.

---

## 🚀 Install the Chrome extension

1. Download or clone this repo
   ```bash
   git clone https://github.com/<your-username>/frostbyte.git
   ```
2. Open **chrome://extensions** in Chrome
3. Turn on **Developer mode** (top-right)
4. Click **Load unpacked** and select the `frostbyte` folder
5. Pin it: click the 🧩 puzzle icon → pin **Frostbyte**

> Tip: right-click the icon → **Options** to open the full dashboard.

## 🌐 Run it as a website (GitHub Pages)

The same code runs as a normal website, so you can host a live demo for your portfolio:

1. Push the repo to GitHub
2. **Settings → Pages → Build and deployment → Deploy from a branch → `main` / root**
3. Visit `https://<your-username>.github.io/frostbyte/`

Locally: `python3 -m http.server` then open `http://localhost:8000`.

---

## 🏗 Architecture

```
frostbyte/
├── manifest.json        # MV3 manifest: popup, options page, Alt+Shift+F shortcut
├── popup.html / .js     # Toolbar popup (370px)
├── app.html / .js       # Full dashboard: Today · Goals · Jobs · Settings (hash router)
├── index.html           # Redirect for GitHub Pages
├── shared/store.js      # Storage adapter + domain logic shared by popup & dashboard
├── shared/jobparse.js   # Job link auto-fill: JSON-LD JobPosting, ATS APIs, URL heuristics
├── shared/feed.js       # Daily job feed: sources, resume skill extraction, match scoring, scam filter
├── shared/bridge.js     # Applies Claude's queued changes + sends dashboard snapshots back
├── background.js        # Service worker: daily feed alarm, toolbar badge, Claude sync every 30s
├── mcp/                 # Zero-dependency MCP server for Claude Desktop / Claude Code
├── lib/pdfjs/           # Mozilla pdf.js (Apache-2.0) for reading PDF resumes locally
├── styles/
│   ├── theme.css        # Design tokens for 6 themes + shared components
│   ├── app.css          # Dashboard layout
│   └── popup.css        # Popup layout
└── assets/              # Pip the penguin (SVG) + extension icons
```

**Design decisions**

- **One codebase, two runtimes.** `store.js` detects `chrome.storage` and otherwise falls back to `localStorage`, so the extension and the GitHub Pages demo share all of their code.
- **Live sync between popup and dashboard.** Both subscribe to `chrome.storage.onChanged` (or the `storage` event on the web). If you check a habit in the popup, the open dashboard updates instantly.
- **Single source of truth.** All UI is a pure function of one `state` object. Every mutation goes through `commit()` → persist → re-render, which keeps the app predictable without a framework.
- **Theming with CSS custom properties.** Each theme is a set of tokens on `[data-theme]`. The custom accent overrides `--c1` at runtime, and its contrast color is picked automatically from luminance.
- **MV3-compliant.** No inline scripts or `eval`. Events use delegation via `data-act` attributes, and the only permission is `storage`.
- **Accessible.** Semantic landmarks, ARIA labels on icon buttons, visible focus rings, keyboard support (<kbd>N</kbd> = new item, <kbd>Esc</kbd> closes dialogs, <kbd>Enter</kbd> opens job cards), and `prefers-reduced-motion` support.
- **Layered auto-fill.** Job data is merged from the most to the least reliable source: structured JobPosting data → ATS API → page title patterns (e.g. "Company hiring Role in City | LinkedIn") → URL (ATS slug or domain). Fields you've typed yourself are never overwritten. The extractor is one self-contained function, so the same code runs on fetched HTML (`DOMParser`) and inside the live tab (`chrome.scripting`).
- **Explainable matching.** Each score is the sum of visible signals (role match, level match, matched skills, location), and the reasons appear as chips on every card, so you can see why a job ranked high.
- **Local-first agent integration.** Claude never touches Chrome directly. It enqueues intent ("complete *resume*"), and the extension resolves it against real data with fuzzy matching, so ops are idempotent (deduplicated by ID) and every change is shown in the UI.
- **Least privilege.** Host access is optional and requested at the moment it's needed, not at install.
- **Derived data, not duplicated data.** Streaks, pace, response rate and auto-tracked goals are computed from the raw data, never stored, so they can't drift out of sync.

## 🗺 Roadmap

- [ ] Optional sync via `chrome.storage.sync`
- [ ] Browser notifications for follow-up dates (`chrome.alarms`)
- [ ] Weekly review summary + charts
- [ ] More reputable sources (e.g. USAJobs, with a free API key)

## 📄 License

MIT. Pip the penguin is an original illustration made for this project. Bundles [pdf.js](https://github.com/mozilla/pdf.js) (Apache-2.0, see `lib/pdfjs/LICENSE`).
