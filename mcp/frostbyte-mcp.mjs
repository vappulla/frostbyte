#!/usr/bin/env node
/*
 * Frostbyte MCP connector — lets any MCP-capable AI agent (Claude, Codex,
 * Gemini CLI, Cursor, VS Code Copilot, Windsurf, Cline…) update your Frostbyte popup.
 *
 * Zero dependencies (Node 18+). Two halves in one process:
 *   1. An MCP server over stdio, so Claude Desktop / Claude Code can call tools
 *      such as add_task, complete_task, log_application and get_today.
 *   2. A tiny HTTP queue on 127.0.0.1:47613 that the Frostbyte extension polls.
 *      Requests need the secret connection code, so websites can't write to it.
 *
 *   node frostbyte-mcp.mjs --setup   → prints your connection code + Claude config
 *   node frostbyte-mcp.mjs           → run as an MCP server (Claude starts this)
 */
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.env.FROSTBYTE_PORT || 47613);
const DIR = path.join(os.homedir(), '.frostbyte');
const TOKEN_FILE = path.join(DIR, 'token');
const DATA_FILE = path.join(DIR, 'bridge.json');
const log = (...a) => process.stderr.write('[frostbyte] ' + a.join(' ') + '\n');

fs.mkdirSync(DIR, { recursive: true });
if (!fs.existsSync(TOKEN_FILE)) fs.writeFileSync(TOKEN_FILE, 'fb-' + crypto.randomBytes(12).toString('hex'), { mode: 0o600 });
const TOKEN = fs.readFileSync(TOKEN_FILE, 'utf8').trim();

/* ---------------- setup helper ---------------- */
if (process.argv.includes('--setup')) {
  const self = fileURLToPath(import.meta.url);
  const json = key => JSON.stringify({ [key]: { frostbyte: { command: 'node', args: [self] } } }, null, 2).replace(/\n/g, '\n   ');
  console.log(`
❄  Frostbyte connector setup (works with any MCP-capable AI agent)

1) Your connection code (paste it in Frostbyte → Settings → Connect an AI agent):

     ${TOKEN}

2) Add Frostbyte to your agent (pick yours):

   • Claude Code        claude mcp add frostbyte -- node "${self}"
   • Codex (OpenAI)     codex mcp add frostbyte -- node "${self}"
   • Gemini CLI         gemini mcp add frostbyte node "${self}"
   • Claude Desktop     Settings → Developer → Edit Config, merge:
   ${json('mcpServers')}
   • Cursor             ~/.cursor/mcp.json   (same "mcpServers" block as Claude Desktop)
   • Windsurf           ~/.codeium/windsurf/mcp_config.json   (same "mcpServers" block)
   • VS Code / Copilot  .vscode/mcp.json, merge:
   ${json('servers')}

   No MCP? Any script or agent can use the local API instead (see mcp/README.md):
     curl -H "X-Frostbyte-Token: ${TOKEN}" -H "Content-Type: application/json" \\
          -d '{"op":{"type":"addTask","title":"Prep for interview"}}' http://127.0.0.1:${PORT}/op

3) Restart your agent and ask: "What's on my Frostbyte list today?"
`);
  process.exit(0);
}

/* ---------------- persistent queue ---------------- */
let data = { ops: [], snapshot: null, results: [] };
try { data = { ...data, ...JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) }; } catch { /* first run */ }
const persist = () => { try { fs.writeFileSync(DATA_FILE, JSON.stringify(data)); } catch (e) { log('save failed', e.message); } };
const reload = () => { try { data = { ...data, ...JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) }; } catch { /* keep memory */ } };

/* ---------------- HTTP side (for the extension) ---------------- */
let isPrimary = false;
const server = http.createServer((req, res) => {
  const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
  if (req.headers['x-frostbyte-token'] !== TOKEN) return send(401, { error: 'bad token' });
  let body = '';
  req.on('data', c => { body += c; if (body.length > 2e6) req.destroy(); });
  req.on('end', () => {
    let json = {};
    try { json = body ? JSON.parse(body) : {}; } catch { return send(400, { error: 'bad json' }); }
    if (req.method === 'GET' && req.url === '/health') return send(200, { ok: true, app: 'frostbyte-bridge', pending: data.ops.length });
    if (req.method === 'GET' && req.url === '/ops') return send(200, { ops: data.ops });
    if (req.method === 'GET' && req.url === '/snapshot') return send(200, { snapshot: data.snapshot, results: data.results });
    if (req.method === 'POST' && req.url === '/op') {
      const allowed = ['addTask', 'complete', 'addJob', 'jobStatus', 'goal', 'addHabit'];
      if (!json.op || !allowed.includes(json.op.type)) return send(400, { error: 'op.type must be one of ' + allowed.join(', ') });
      const op = { id: json.op.id || crypto.randomUUID(), at: new Date().toISOString(), agent: json.op.agent || 'Script', ...json.op };
      data.ops.push(op); persist(); return send(200, { ok: true, id: op.id });
    }
    if (req.method === 'POST' && req.url === '/sync') {
      const ack = new Set(json.ack || []);
      data.ops = data.ops.filter(o => !ack.has(o.id));
      if (json.snapshot) data.snapshot = json.snapshot;
      if (json.results?.length) data.results = [...json.results.map(t => ({ at: new Date().toISOString(), text: t })), ...data.results].slice(0, 30);
      persist();
      return send(200, { ok: true });
    }
    send(404, { error: 'not found' });
  });
});
server.on('error', e => {
  if (e.code === 'EADDRINUSE') { isPrimary = false; log(`port ${PORT} busy, another connector is running; forwarding to it`); }
  else log('http error', e.message);
});
server.listen(PORT, '127.0.0.1', () => { isPrimary = true; log(`queue listening on 127.0.0.1:${PORT}`); });

// If another copy owns the port (e.g. Claude Desktop + Claude Code), talk to it.
function peer(method, p, body) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path: p, method, headers: { 'X-Frostbyte-Token': TOKEN, 'Content-Type': 'application/json' } }, res => {
      let s = ''; res.on('data', c => (s += c)); res.on('end', () => { try { resolve(JSON.parse(s)); } catch (e) { reject(e); } });
    });
    r.on('error', reject); r.end(body ? JSON.stringify(body) : undefined);
  });
}
async function enqueue(op) {
  op = { id: crypto.randomUUID(), at: new Date().toISOString(), agent, ...op };
  if (isPrimary) { data.ops.push(op); persist(); } else await peer('POST', '/op', { op });
  return op;
}
async function getSnapshot() {
  if (isPrimary) { reload(); return data; }
  try { return await peer('GET', '/snapshot'); } catch { return data; }
}

/* ---------------- which agent is calling ---------------- */
let agent = 'AI agent';
function friendlyAgent(name = '') {
  const n = String(name).toLowerCase();
  if (/claude/.test(n)) return 'Claude';
  if (/cursor/.test(n)) return 'Cursor';
  if (/gemini/.test(n)) return 'Gemini';
  if (/codex|openai/.test(n)) return 'Codex';
  if (/copilot|visual studio code|vscode/.test(n)) return 'Copilot';
  if (/windsurf|codeium/.test(n)) return 'Windsurf';
  if (/cline/.test(n)) return 'Cline';
  if (/zed/.test(n)) return 'Zed';
  if (/goose/.test(n)) return 'Goose';
  return name ? String(name).slice(0, 24) : 'AI agent';
}

/* ---------------- tools ---------------- */
const STATUS = ['wishlist', 'applied', 'assessment', 'interview', 'offer', 'rejected'];
const TOOLS = [
  { name: 'get_today', description: "Read the user's Frostbyte dashboard: today's habits and tasks (done or not), goals for the current season (semester or break), recent job applications and follow-ups due. Use this before deciding what to work on or to report progress.", inputSchema: { type: 'object', properties: {} } },
  { name: 'add_task', description: "Add a task to the user's Frostbyte list for today (or a given date).", inputSchema: { type: 'object', properties: { title: { type: 'string' }, priority: { type: 'string', enum: ['high', 'med', 'low'] }, date: { type: 'string', description: 'YYYY-MM-DD, defaults to today' } }, required: ['title'] } },
  { name: 'complete_task', description: "Check off a task or daily habit in Frostbyte when the user has finished it (e.g. after you helped them finish their resume, or solved a coding problem together). Matches by title loosely. If nothing matches, it is logged as a completed task.", inputSchema: { type: 'object', properties: { title: { type: 'string', description: 'What was completed, close to the task wording' } }, required: ['title'] } },
  { name: 'log_application', description: 'Record a job application in the Frostbyte job tracker (or update it if it already exists). A follow-up reminder is set for 7 days later.', inputSchema: { type: 'object', properties: { company: { type: 'string' }, role: { type: 'string' }, status: { type: 'string', enum: STATUS }, link: { type: 'string' }, location: { type: 'string' }, salary: { type: 'string' }, notes: { type: 'string' } }, required: ['company', 'role'] } },
  { name: 'update_application', description: 'Move an existing application to a new stage, e.g. after the user got an interview invite or an offer.', inputSchema: { type: 'object', properties: { company: { type: 'string' }, role: { type: 'string' }, status: { type: 'string', enum: STATUS } }, required: ['company', 'status'] } },
  { name: 'update_goal', description: "Move one of the user's season goals forward (default +1), or set its value. E.g. after solving 3 LeetCode problems: delta 3 on 'Solve 50 coding problems'.", inputSchema: { type: 'object', properties: { goal: { type: 'string' }, delta: { type: 'number' }, set: { type: 'number' } }, required: ['goal'] } },
  { name: 'add_habit', description: 'Add a new daily habit that resets every morning.', inputSchema: { type: 'object', properties: { title: { type: 'string' }, emoji: { type: 'string' } }, required: ['title'] } }
];

const QUEUED = 'It will show up in the Frostbyte popup within about 30 seconds (Chrome must be open).';

async function callTool(name, a = {}) {
  switch (name) {
    case 'get_today': {
      const { snapshot: s, results = [] } = await getSnapshot();
      if (!s) return 'Frostbyte has not synced yet. Ask the user to open Frostbyte → Settings → Connect Claude, paste the connection code and turn it on.';
      const age = Math.round((Date.now() - new Date(s.at)) / 60000);
      const L = [];
      L.push(`Frostbyte for ${s.name || 'the user'} — ${s.date} (synced ${age <= 1 ? 'just now' : age + ' min ago'})`);
      L.push(`Today: ${s.progress.done}/${s.progress.total} done (${s.progress.pct}%)`);
      L.push('', 'Habits:', ...s.habits.map(h => `  [${h.done ? 'x' : ' '}] ${h.title}${h.streak ? ` (🔥${h.streak})` : ''}`));
      L.push('', 'Tasks:', ...(s.tasks.length ? s.tasks.map(t => `  [${t.done ? 'x' : ' '}] ${t.title} (${t.priority})${t.carriedFrom ? ' — carried over' : ''}`) : ['  (none)']));
      L.push('', 'Goals:', ...s.goals.map(g => `  ${g.title}: ${g.current}/${g.target} ${g.unit || ''}`));
      const due = s.jobs.filter(j => j.followUpDue);
      L.push('', `Job search: ${s.stats.total} applications, ${s.stats.active} in progress, ${s.stats.interviews} interviews, ${s.stats.offers} offers, ${s.stats.week} this week.`);
      if (due.length) L.push('Follow-ups due: ' + due.map(j => `${j.company} (${j.role})`).join('; '));
      L.push('Recent applications: ' + s.jobs.slice(0, 8).map(j => `${j.company} – ${j.role} [${j.status}]`).join('; '));
      if (s.breakInfo?.phase === 'during') L.push(`${s.period || 'Current season'}: ${s.breakInfo.left} days left.`);
      if (results.length) L.push('', 'Recent changes from AI agents: ' + results.slice(0, 5).map(r => r.text).join('; '));
      return L.join('\n');
    }
    case 'add_task': await enqueue({ type: 'addTask', title: a.title, priority: a.priority, date: a.date }); return `Queued task "${a.title}". ${QUEUED}`;
    case 'complete_task': await enqueue({ type: 'complete', title: a.title }); return `Queued: check off "${a.title}". ${QUEUED}`;
    case 'log_application': await enqueue({ type: 'addJob', ...a }); return `Queued application: ${a.company} – ${a.role} (${a.status || 'applied'}). ${QUEUED}`;
    case 'update_application': await enqueue({ type: 'jobStatus', company: a.company, role: a.role, status: a.status }); return `Queued: ${a.company} → ${a.status}. ${QUEUED}`;
    case 'update_goal': await enqueue({ type: 'goal', title: a.goal, delta: a.delta, set: a.set }); return `Queued goal update for "${a.goal}". ${QUEUED}`;
    case 'add_habit': await enqueue({ type: 'addHabit', title: a.title, emoji: a.emoji }); return `Queued habit "${a.title}". ${QUEUED}`;
    default: throw new Error('Unknown tool ' + name);
  }
}

/* ---------------- MCP over stdio (JSON-RPC 2.0, newline-delimited) ---------------- */
const out = msg => process.stdout.write(JSON.stringify(msg) + '\n');
async function handle(msg) {
  const { id, method, params } = msg;
  if (id === undefined) return; // notification
  try {
    if (method === 'initialize') agent = friendlyAgent(params?.clientInfo?.title || params?.clientInfo?.name);
    if (method === 'initialize') return out({ jsonrpc: '2.0', id, result: { protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'frostbyte', version: '1.2.0' }, instructions: 'Frostbyte is the user\'s personal task, goal and job-application tracker (a Chrome extension). When the user finishes something you helped with, call complete_task or update_goal. Log applications they mention with log_application. Call get_today to see what is left.' } });
    if (method === 'ping') return out({ jsonrpc: '2.0', id, result: {} });
    if (method === 'tools/list') return out({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    if (method === 'tools/call') {
      try {
        const text = await callTool(params.name, params.arguments || {});
        return out({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }] } });
      } catch (e) {
        return out({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: 'Error: ' + e.message }], isError: true } });
      }
    }
    if (method === 'resources/list') return out({ jsonrpc: '2.0', id, result: { resources: [] } });
    if (method === 'prompts/list') return out({ jsonrpc: '2.0', id, result: { prompts: [] } });
    out({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found: ' + method } });
  } catch (e) {
    out({ jsonrpc: '2.0', id, error: { code: -32603, message: e.message } });
  }
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    if (!line) continue;
    try { handle(JSON.parse(line)); } catch { out({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
  }
});
process.stdin.on('end', () => { server.close(); process.exit(0); });
