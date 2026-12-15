// Console, account, plan and note on a game request.
// Old rows stored days as 7 or 30 (or nothing, meaning Either) and account
// ps4 for PS4 Primary. New rows add plan "permanent" and an optional note.
// Empty values stay empty in storage and read back as Any / Either in admin.

const PLATFORMS = ['PS5', 'PS4'];
const ACCOUNTS = ['nt', 'tr', 'ps4'];
const NOTE_MAX = 300;

function cleanNote(raw) {
  return String(raw == null ? '' : raw).replace(/\r\n/g, '\n').trim().slice(0, NOTE_MAX);
}

function normalize(input) {
  const src = input || {};
  const platform = PLATFORMS.includes(src.platform) ? src.platform : '';
  const account_type = ACCOUNTS.includes(src.account_type) ? src.account_type : '';
  let plan = '';
  const raw = String(src.plan || src.days || '').trim().toLowerCase();
  if (raw === 'weekly' || raw === '7') plan = 'weekly';
  else if (raw === 'monthly' || raw === '30') plan = 'monthly';
  else if (raw === 'permanent') plan = 'permanent';
  const notify = src.notify === true || src.notify === 1 || src.notify === '1' || src.notify === 'on';
  return { platform, account_type, plan, note: cleanNote(src.note), notify };
}

function applyToVoter(voter, prefs) {
  const row = voter || {};
  const p = prefs || {};
  if (p.platform) row.platform = p.platform;
  if (p.account_type) row.account_type = p.account_type;
  if (p.plan === 'weekly' || p.plan === 'monthly' || p.plan === 'permanent') {
    row.plan = p.plan;
    row.days = p.plan === 'weekly' ? 7 : p.plan === 'monthly' ? 30 : 'permanent';
  }
  if (p.note) row.note = p.note;
  if (p.notify) row.notify = true;
  return row;
}

function docFields(prefs) {
  const p = prefs || {};
  const out = {};
  if (p.platform) out.platform = p.platform;
  if (p.account_type) out.account_type = p.account_type;
  if (p.plan) out.plan = p.plan;
  if (p.note) out.note = p.note;
  return out;
}

function platformLabel(value) {
  return value === 'PS5' || value === 'PS4' ? value : 'Any';
}

function accountLabel(value) {
  if (value === 'nt') return 'Non-Trophy';
  if (value === 'tr') return 'Trophy';
  if (value === 'ps4') return 'PS4 Primary';
  return 'Any';
}

function planLabel(voter) {
  const src = voter || {};
  if (src.plan === 'permanent' || src.days === 'permanent') return 'Permanent';
  if (src.plan === 'weekly' || src.days === 7 || src.days === '7') return 'Weekly';
  if (src.plan === 'monthly' || src.days === 30 || src.days === '30') return 'Monthly';
  return 'Either';
}

function hasPrefs(voter) {
  if (!voter) return false;
  return !!(voter.platform || voter.account_type || voter.plan || voter.note || voter.days === 0 || voter.days);
}

function line(voter) {
  if (!hasPrefs(voter)) return '';
  return platformLabel(voter.platform) + ' · ' + accountLabel(voter.account_type) + ' · ' + planLabel(voter);
}

function choiceLabels(prefs) {
  const p = prefs || {};
  return {
    platform: p.platform || '',
    account: p.account_type === 'tr' ? 'Trophy' : p.account_type === 'ps4' ? 'PS4 Primary' : p.account_type === 'nt' ? 'Non-Trophy' : '',
    plan: p.plan === 'weekly' ? 'Weekly' : p.plan === 'monthly' ? 'Monthly' : p.plan === 'permanent' ? 'Permanent' : ''
  };
}

function messengerSentence(title, labels) {
  const bits = [labels.platform, labels.account, labels.plan].filter(Boolean);
  const tail = bits.length ? ' (' + bits.join(', ') + ').' : '.';
  return 'Hi! I requested ' + String(title || '').trim() + tail;
}

function publicThanks(query) {
  const src = query || {};
  const prefs = normalize(src);
  const title = String(src.title || '').trim().slice(0, 200);
  const name = String(src.fb_name || src.name || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  const labels = choiceLabels(prefs);
  return {
    title,
    name,
    platform: labels.platform,
    account: labels.account,
    plan: labels.plan,
    note: prefs.note,
    messengerText: messengerSentence(title, labels)
  };
}

function thanksPath(title, fbName, prefs) {
  const q = new URLSearchParams();
  q.set('msg', 'submitted');
  q.set('title', String(title || '').slice(0, 200));
  q.set('fb_name', String(fbName || '').slice(0, 80));
  if (prefs && prefs.platform) q.set('platform', prefs.platform);
  if (prefs && prefs.account_type) q.set('account_type', prefs.account_type);
  if (prefs && prefs.plan) q.set('plan', prefs.plan);
  if (prefs && prefs.note) q.set('note', prefs.note);
  return '/requests?' + q.toString();
}

const NAME_ERROR = 'Enter your Facebook / Messenger name';

module.exports = {
  NOTE_MAX, NAME_ERROR,
  normalize, applyToVoter, docFields,
  platformLabel, accountLabel, planLabel, hasPrefs, line,
  choiceLabels, messengerSentence, publicThanks, thanksPath
};
