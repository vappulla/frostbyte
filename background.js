/*
 * Frostbyte — background service worker.
 *   • Refreshes the resume-matched job feed once a day (badge shows new matches)
 *   • Syncs with the Claude connector every 30 seconds when it's turned on
 */
importScripts('shared/store.js', 'shared/jobparse.js', 'shared/feed.js', 'shared/bridge.js');

const DAY_MIN = 24 * 60;

async function canRead() {
  try { return await chrome.permissions.contains({ origins: ['https://*/*', 'http://*/*'] }); } catch { return false; }
}

async function setBadge(n) {
  await chrome.action.setBadgeBackgroundColor({ color: '#38bdf8' });
  await chrome.action.setBadgeText({ text: n > 0 ? String(Math.min(n, 99)) : '' });
}

async function refreshFeed(manual) {
  const state = await Frost.load();
  if (!state.profile.resumeText && !state.profile.skills.length) return { skipped: 'no resume' };
  if (!(await canRead())) return { skipped: 'no permission' };
  const feed = await FrostFeed.refresh(state, { manual });
  await setBadge(feed.newCount);
  return { ok: true, count: feed.items.length, newCount: feed.newCount };
}

async function maybeRefresh() {
  const feed = await Frost.getKey(FrostFeed.FEED_KEY);
  const age = feed && feed.updated ? Date.now() - new Date(feed.updated) : Infinity;
  if (age > 20 * 3600e3) await refreshFeed(false);
}

async function setupAlarms() {
  const state = await Frost.load();
  await chrome.alarms.create('feed', { periodInMinutes: DAY_MIN, delayInMinutes: 1 });
  if (state.settings.bridge?.enabled) await chrome.alarms.create('bridge', { periodInMinutes: 0.5 });
  else await chrome.alarms.clear('bridge');
}

chrome.runtime.onInstalled.addListener(() => { setupAlarms(); });
chrome.runtime.onStartup.addListener(() => { setupAlarms(); maybeRefresh(); });

chrome.alarms.onAlarm.addListener(a => {
  if (a.name === 'feed') maybeRefresh();
  if (a.name === 'bridge') FrostBridge.sync();
});

// Turning the Claude connection on/off in Settings re-arms the alarm.
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== 'local' || !ch[Frost.KEY]) return;
  const a = ch[Frost.KEY].oldValue?.settings?.bridge?.enabled, b = ch[Frost.KEY].newValue?.settings?.bridge?.enabled;
  if (a !== b) setupAlarms();
});

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type === 'refreshFeed') { refreshFeed(true).then(reply, e => reply({ ok: false, error: String(e) })); return true; }
  if (msg?.type === 'bridgeSync') { FrostBridge.sync().then(reply); return true; }
  if (msg?.type === 'clearBadge') { setBadge(0).then(() => reply({ ok: true })); return true; }
});
