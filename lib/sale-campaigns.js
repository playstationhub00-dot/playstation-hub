// Reusable sale campaigns (Rent N get M, selected-game % off, free-line upgrade).
// December is the first campaign an owner would save in Admin → Promos.
// This module does not insert that campaign. Nothing here writes to a database.
//
// Windows are Philippines wall times, stored as YYYY-MM-DDTHH:mm and compared
// as Asia/Manila (UTC+8, no daylight saving). Status is Off, Scheduled, Live,
// or Ended from `now`. Auto-end is this comparison. site_settings.promo.ends_at
// is a different field and is not read here.

const rentPricing = require('./rent-pricing');
const buyPricing = require('./buy-pricing');
const gameDiscount = require('./game-discount');
const tierStyle = require('./tier-style');

const TIER_KEYS = ['regular', 'special', 'new', 'deluxe', 'bundle', 'ultimate', 'psplus'];
const TIER_LABELS = {
  regular: 'Regular',
  special: 'Special',
  new: 'New Games',
  deluxe: 'Deluxe',
  bundle: 'Bundles',
  ultimate: 'Ultimate',
  psplus: 'PS Plus Deluxe'
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

function clip(value, max) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max);
}

function on(value) {
  return value === true || value === 'on' || value === '1' || value === 'true';
}

function intOf(value, min, max, fallback) {
  const n = parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function localStamp(value) {
  const s = String(value == null ? '' : value).trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(s);
  if (!m) return '';
  return m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5];
}

function instant(stamp) {
  const s = localStamp(stamp);
  if (!s) return NaN;
  return Date.parse(s + ':00+08:00');
}

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function words(n) {
  const v = Number(n) || 0;
  return WORDS[v] || String(v);
}

function idList(value) {
  const raw = Array.isArray(value) ? value : (value == null || value === '' ? [] : [value]);
  const out = [];
  const seen = new Set();
  raw.forEach(item => {
    const n = parseInt(item, 10);
    if (!Number.isFinite(n) || n <= 0 || seen.has(n)) return;
    seen.add(n);
    out.push(n);
  });
  return out;
}

function accountTypesOf(value) {
  if (Array.isArray(value)) {
    const out = value.filter(t => t === 'nt' || t === 'tr' || t === 'ps4');
    return out.length ? out : ['nt', 'tr', 'ps4'];
  }
  const s = String(value || 'all');
  if (s === 'nt') return ['nt'];
  if (s === 'tr') return ['tr'];
  if (s === 'ps4') return ['ps4'];
  return ['nt', 'tr', 'ps4'];
}

function tierNumber(value) {
  if (value === '' || value == null) return 0;
  const n = parseInt(value, 10);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(100, n);
}

function tierMap(raw) {
  const src = (raw && raw.tiers) || raw || {};
  const out = {};
  TIER_KEYS.forEach(key => {
    const direct = src[key] != null ? src[key] : src['tier_' + key];
    out[key] = tierNumber(direct);
  });
  return out;
}

function durationsOf(value) {
  const s = String(value || 'both');
  if (s === '7' || s === 'weekly') return [7];
  if (s === '30' || s === 'monthly') return [30];
  if (Array.isArray(value)) {
    return value.map(n => Number(n)).filter(n => n === 7 || n === 30);
  }
  return [7, 30];
}

function roundingOf(value) {
  return value === 'centavos' || value === 'down' ? value : 'whole';
}

function blank() {
  return normalize({
    id: '',
    name: '',
    starts_at: '',
    ends_at: '',
    enabled: true,
    rent: { enabled: false, paid: 2, free: 1, regular_only: true, in_stock: true, exclude_selected: true, exclude_new: true, exclude_ultimate: true, exclude_psplus: true, exclude_bundles: true },
    upgrade: { enabled: false, rent: 50 },
    percent: { enabled: false, account_types: ['nt', 'tr', 'ps4'], durations: [7, 30], rounding: 'whole', tiers: { regular: 0, special: 0, new: 0, deluxe: 0, bundle: 0, ultimate: 0, psplus: 0 } },
    stacking: { percent_with_free: true, voucher_keeps_percent: true, one_reward: true, deposit_never_discounted: true }
  });
}

function normalize(raw) {
  const src = raw || {};
  const rent = src.rent || {};
  const upgrade = src.upgrade || {};
  const percent = src.percent || {};
  const stacking = src.stacking || {};
  return {
    id: String(src.id || '').trim(),
    name: clip(src.name, 80),
    starts_at: localStamp(src.starts_at),
    ends_at: localStamp(src.ends_at),
    enabled: src.enabled === true,
    rent: {
      enabled: rent.enabled === true,
      paid: intOf(rent.paid, 1, 8, 2),
      free: intOf(rent.free, 1, 8, 1),
      regular_only: rent.regular_only !== false,
      in_stock: rent.in_stock !== false,
      exclude_selected: rent.exclude_selected !== false,
      exclude_new: rent.exclude_new !== false,
      exclude_ultimate: rent.exclude_ultimate !== false,
      exclude_psplus: rent.exclude_psplus !== false,
      exclude_bundles: rent.exclude_bundles !== false
    },
    upgrade: {
      enabled: upgrade.enabled === true,
      rent: intOf(upgrade.rent, 0, 10000, 50)
    },
    percent: {
      enabled: percent.enabled === true,
      account_types: accountTypesOf(percent.account_types),
      durations: durationsOf(percent.durations).length ? durationsOf(percent.durations) : [7, 30],
      rounding: roundingOf(percent.rounding),
      tiers: tierMap(percent)
    },
    stacking: {
      percent_with_free: stacking.percent_with_free !== false,
      voucher_keeps_percent: stacking.voucher_keeps_percent !== false,
      one_reward: stacking.one_reward !== false,
      deposit_never_discounted: stacking.deposit_never_discounted !== false
    }
  };
}

function normalizeList(raw) {
  const seen = new Set();
  const out = [];
  (Array.isArray(raw) ? raw : []).forEach(row => {
    const item = normalize(row);
    if (!item.id || seen.has(item.id)) return;
    seen.add(item.id);
    out.push(item);
  });
  return out;
}

// Live through the end minute. 23:59 is still live at 23:59:59 and ended at 00:00.
function statusAt(campaign, now) {
  const c = campaign || {};
  if (!c.enabled) return 'off';
  const t = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const start = instant(c.starts_at);
  const end = instant(c.ends_at);
  if (!Number.isFinite(t) || !Number.isFinite(start) || !Number.isFinite(end)) return 'off';
  if (t < start) return 'scheduled';
  if (t >= end + 60 * 1000) return 'ended';
  return 'live';
}

function liveAt(campaigns, now) {
  return normalizeList(campaigns).filter(c => statusAt(c, now) === 'live');
}

function liveRent(campaigns, now) {
  return liveAt(campaigns, now).find(c => c.rent.enabled) || null;
}

function overlaps(a, b) {
  const as = instant(a && a.starts_at);
  const ae = instant(a && a.ends_at);
  const bs = instant(b && b.starts_at);
  const be = instant(b && b.ends_at);
  if (![as, ae, bs, be].every(Number.isFinite)) return false;
  return as < be + 60000 && bs < ae + 60000;
}

function rentClash(list, candidate) {
  if (!candidate || !candidate.enabled || !candidate.rent || !candidate.rent.enabled) return null;
  return (list || []).find(other =>
    other && other.id !== candidate.id && other.enabled && other.rent && other.rent.enabled && overlaps(other, candidate)
  ) || null;
}

function formatWhen(stamp) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(localStamp(stamp));
  if (!m) return '';
  let h = Number(m[4]);
  const ap = h < 12 ? 'AM' : 'PM';
  h = h % 12 || 12;
  return Number(m[3]) + ' ' + MONTHS[Number(m[2]) - 1] + ' ' + m[1] + ', ' + h + ':' + m[5] + ' ' + ap;
}

function windowText(campaign) {
  return {
    start: formatWhen(campaign && campaign.starts_at),
    end: formatWhen(campaign && campaign.ends_at)
  };
}

function roundingLabel(mode) {
  if (mode === 'centavos') return 'keep centavos';
  if (mode === 'down') return 'round down';
  return 'whole pesos';
}

function rulesLines(campaign, deposit) {
  const c = normalize(campaign);
  const lines = [];
  if (c.rent.enabled) {
    lines.push('Rent ' + c.rent.paid + ' get ' + c.rent.free + ' free 7-day Non-Trophy');
  }
  if (c.upgrade.enabled) {
    const dep = Math.max(0, Number(deposit) || 0);
    lines.push('Trophy upgrade +₱' + c.upgrade.rent + (dep ? ' + ₱' + dep + ' deposit' : ''));
  }
  if (c.percent.enabled) {
    const bits = TIER_KEYS.filter(key => c.percent.tiers[key] > 0).map(key => TIER_LABELS[key] + ' ' + c.percent.tiers[key] + '%');
    if (bits.length) lines.push(bits.join(', ') + ', ' + roundingLabel(c.percent.rounding));
  }
  if (!lines.length) lines.push('No rent or percent rule yet');
  return lines;
}

function customerKicker(campaign) {
  if (!campaign || !campaign.name || !campaign.ends_at) return '';
  const name = /holiday/i.test(campaign.name) ? 'Holiday promo' : campaign.name;
  return name + ' · until ' + formatWhen(campaign.ends_at) + ' PHT';
}

function roundPrice(base, pct, mode) {
  const b = Number(base) || 0;
  const p = Number(pct) || 0;
  if (!(b > 0) || !(p > 0)) return b;
  const off = b * p / 100;
  if (mode === 'centavos') return round2(b - off);
  if (mode === 'down') return b - Math.floor(off);
  return b - Math.round(off);
}

function tierKeyFor(game, categories) {
  if (!game) return '';
  if (game.is_bundle || game.bundle) return 'bundle';
  const key = bandKey(game, categories);
  if (key === 'regular' || key === 'special' || key === 'new' || key === 'deluxe' || key === 'ultimate' || key === 'psplus') return key;
  return '';
}

function bestCampaign(campaigns, game, type, days, now, categories) {
  const day = Number(days);
  const tier = tierKeyFor(game, categories);
  let best = null;
  let bestPct = 0;
  liveAt(campaigns, now).forEach(c => {
    if (!c.percent.enabled || !tier) return;
    if (c.percent.account_types.indexOf(type) === -1) return;
    if (c.percent.durations.indexOf(day) === -1) return;
    const pct = Number(c.percent.tiers[tier]) || 0;
    if (pct <= 0) return;
    if (!best || pct > bestPct) {
      best = c;
      bestPct = pct;
    }
  });
  return best ? { campaign: best, pct: bestPct } : null;
}

// Card and game-page price. A campaign % at least as large as the site or
// per-game % replaces it. A larger per-game or site % wins instead. They do
// not add together.
function quoteGame(game, type, days, promo, campaigns, now, categories) {
  const base = rentPricing.listPrice(game, type, days);
  const site = promo && promo.no_discounts ? 0 : gameDiscount.discountPct(game, days, promo);
  const hit = bestCampaign(campaigns, game, type, days, now, categories);
  if (hit && hit.pct >= site && hit.pct > 0) {
    return {
      base,
      final: roundPrice(base, hit.pct, hit.campaign.percent.rounding),
      pct: hit.pct,
      campaign_pct: hit.pct,
      campaign_id: hit.campaign.id,
      protected: true,
      voucher_keeps: hit.campaign.stacking.voucher_keeps_percent !== false
    };
  }
  return {
    base,
    final: gameDiscount.applyPct(base, site),
    pct: site,
    campaign_pct: 0,
    campaign_id: '',
    protected: false
  };
}

// Basket lines stay at list price unless a campaign actually changes them.
// A per-game or site % that beats the campaign is charged, so the higher %
// wins. A game with no campaign stays at list, which is what the basket
// charges today.
function quoteBasketLine(game, type, days, promo, campaigns, now, categories) {
  const quoted = quoteGame(game, type, days, promo, campaigns, now, categories);
  if (quoted.campaign_pct > 0) return quoted;
  const hit = bestCampaign(campaigns, game, type, days, now, categories);
  if (hit && quoted.pct > hit.pct) return quoted;
  return {
    base: quoted.base,
    final: quoted.base,
    pct: 0,
    campaign_pct: 0,
    campaign_id: '',
    protected: false
  };
}

function bandKey(game, categories) {
  const tier = tierStyle.tierOf(game, categories || []);
  const band = tierStyle.storefrontBand(game, tier);
  return band ? band.key : '';
}

function freeEligible(game, campaign, ctx) {
  const src = ctx || {};
  if (!campaign || !campaign.rent || !campaign.rent.enabled || !game) return false;
  const rules = campaign.rent;
  const key = bandKey(game, src.categories);
  if (rules.regular_only && key !== 'regular') return false;
  if (rules.exclude_new && key === 'new') return false;
  if (rules.exclude_ultimate && (key === 'ultimate' || tierStyle.isGtaViTitle(game.title))) return false;
  if (rules.exclude_psplus && (key === 'psplus' || /ps\s*plus|playstation plus/i.test(game.title || ''))) return false;
  if (rules.exclude_bundles && !!(game.is_bundle || game.bundle)) return false;
  if (rules.in_stock && !src.inStock) return false;
  return true;
}

function allowance(paidCount, rent) {
  if (!rent || !rent.enabled) return 0;
  const n = Math.max(1, Number(rent.paid) || 1);
  const m = Math.max(1, Number(rent.free) || 1);
  return Math.floor((Number(paidCount) || 0) / n) * m;
}

function typeName(type) {
  return type === 'tr' ? 'Trophy' : type === 'ps4' ? 'PS4 Primary' : 'Non-Trophy';
}

function planName(days) {
  return Number(days) === 30 ? 'Monthly' : 'Weekly';
}

function saleBadges(game, categories, pct) {
  if (!(pct > 0)) return [];
  const key = tierKeyFor(game, categories);
  return [
    { kind: 'sale', text: pct + '% OFF' },
    { kind: 'tier', text: TIER_LABELS[key] || 'Sale' }
  ];
}

function priceBasket(input) {
  const src = input || {};
  const games = Array.isArray(src.games) ? src.games : [];
  const byId = new Map(games.map(g => [String(g && g.id), g]));
  const now = src.now instanceof Date ? src.now : new Date(src.now || Date.now());
  const categories = src.categories || [];
  const depositEach = Math.max(0, Number(src.depositEach) || 0);
  const offered = src.offered || {};
  const all = normalizeList(src.campaigns);
  const selections = Array.isArray(src.selections) ? src.selections : [];
  const errors = [];
  const seen = new Set();
  const paid = [];
  const free = [];
  const buys = [];
  selections.forEach(sel => {
    const id = sel && sel.game_id != null ? String(sel.game_id) : '';
    const type = ['nt', 'tr', 'ps4'].includes(sel && sel.account_type) ? sel.account_type : '';
    const days = Number(sel && sel.days) === 30 ? 30 : 7;
    const buy = !!(sel && (sel.buy || sel.is_buy));
    if (!id || !type) {
      errors.push(buy ? 'Pick Non-Trophy or Trophy.' : 'Pick an account type and Weekly or Monthly.');
      return;
    }
    if (seen.has(id)) return;
    seen.add(id);
    const game = byId.get(id);
    if (!game) {
      errors.push('That game is no longer listed.');
      return;
    }
    const row = { id, type, days, game, upgrade: !!(sel && sel.upgrade) };
    if (buy) buys.push(row);
    else if (sel && sel.free) free.push(row);
    else paid.push(row);
  });
  if (!paid.length && !free.length && !buys.length && !errors.length) errors.push('Your basket is empty.');

  const hasFreeIntent = free.length > 0;
  const pricingCampaigns = all.filter(c => !hasFreeIntent || c.stacking.percent_with_free !== false);
  const lines = [];
  paid.forEach(row => {
    const base = rentPricing.listPrice(row.game, row.type, row.days);
    if (!base) {
      errors.push((row.game.title || 'That game') + ' has no ' + planName(row.days).toLowerCase() + ' price for that account.');
      return;
    }
    const quoted = quoteBasketLine(row.game, row.type, row.days, src.promo, pricingCampaigns, now, categories);
    const deposit = (row.type === 'tr' || row.type === 'ps4') ? depositEach : 0;
    const tier = tierStyle.tierOf(row.game, categories);
    lines.push({
      game_id: row.game.id,
      game_title: row.game.title,
      account_type: row.type,
      type_name: typeName(row.type),
      days: row.days,
      plan: planName(row.days),
      price: round2(quoted.final),
      list_price: round2(base),
      deposit: round2(deposit),
      cover: row.game.cover_image || '',
      tier_name: tier ? tier.name : '',
      offered: offered[row.id] || [row.type],
      free: false,
      upgrade: false,
      is_buy: false,
      sale_pct: quoted.campaign_pct || 0,
      sale_label: quoted.campaign_pct ? (quoted.campaign_pct + '% sale') : '',
      campaign_id: quoted.campaign_id || '',
      campaign_protected: !!(quoted.protected && quoted.voucher_keeps !== false),
      badges: saleBadges(row.game, categories, quoted.protected ? quoted.campaign_pct : 0),
      monthly_locked: false,
      upgrade_offer: false
    });
  });

  buys.forEach(row => {
    if (row.type !== 'nt' && row.type !== 'tr') {
      errors.push((row.game.title || 'That game') + ' can be bought as Non-Trophy or Trophy.');
      return;
    }
    const priced = buyPricing.priceFor(row.game, row.type, src.promo);
    if (!priced) {
      errors.push((row.game.title || 'That game') + ' is not for sale as ' + typeName(row.type) + '.');
      return;
    }
    const tier = tierStyle.tierOf(row.game, categories);
    lines.push({
      game_id: row.game.id,
      game_title: row.game.title,
      account_type: row.type,
      type_name: typeName(row.type),
      days: null,
      plan: 'Permanent',
      price: round2(priced.amount),
      list_price: round2(priced.base),
      deposit: 0,
      cover: row.game.cover_image || '',
      tier_name: tier ? tier.name : '',
      offered: ['nt', 'tr'].filter(kind => buyPricing.priceFor(row.game, kind, src.promo)),
      free: false,
      upgrade: false,
      is_buy: true,
      sale_pct: 0,
      sale_label: '',
      campaign_id: '',
      campaign_protected: false,
      badges: [],
      monthly_locked: false,
      upgrade_offer: false
    });
  });

  const rentCamp = liveRent(all, now);
  const allowed = allowance(paid.length, rentCamp && rentCamp.rent);
  if (free.length && !rentCamp) errors.push('There is no free-game offer on this order.');
  if (rentCamp && free.length > allowed) {
    errors.push('This order unlocks ' + allowed + ' free game' + (allowed === 1 ? '' : 's') + '.');
  }
  free.forEach(row => {
    const open = offered[row.id] || [];
    const trophyOpen = open.indexOf('tr') !== -1;
    const ntOpen = open.indexOf('nt') !== -1;
    // A Trophy upgrade is the existing +rent line. It can be the free game
    // when Non-Trophy is full, as long as Trophy itself is open. A plain
    // Non-Trophy free line still needs a Non-Trophy slot.
    const wantUpgrade = !!(row.upgrade && rentCamp && rentCamp.upgrade.enabled && trophyOpen);
    if (!freeEligible(row.game, rentCamp, { categories, inStock: ntOpen || wantUpgrade })) {
      errors.push((row.game.title || 'That game') + ' cannot be the free game.');
      return;
    }
    if (!wantUpgrade && !ntOpen) {
      errors.push((row.game.title || 'That game') + ' has no free Non-Trophy slot.');
      return;
    }
    const type = wantUpgrade ? 'tr' : 'nt';
    const price = wantUpgrade ? rentCamp.upgrade.rent : 0;
    const deposit = wantUpgrade ? depositEach : 0;
    const tier = tierStyle.tierOf(row.game, categories);
    const label = wantUpgrade ? 'Free line · Trophy upgrade +₱' + rentCamp.upgrade.rent : 'Free line · Rent 2 Get 1';
    lines.push({
      game_id: row.game.id,
      game_title: row.game.title,
      account_type: type,
      type_name: typeName(type),
      days: 7,
      plan: 'Weekly',
      price: round2(price),
      list_price: round2(rentPricing.listPrice(row.game, 'nt', 7) || 0),
      deposit: round2(deposit),
      cover: row.game.cover_image || '',
      tier_name: tier ? tier.name : '',
      offered: open.length ? open : ['nt'],
      free: true,
      upgrade: !!wantUpgrade,
      sale_pct: 0,
      sale_label: label,
      campaign_id: rentCamp ? rentCamp.id : '',
      campaign_protected: false,
      badges: [{ kind: 'free', text: 'FREE · 7 days · Rent ' + rentCamp.rent.paid + ' Get ' + rentCamp.rent.free }],
      monthly_locked: true,
      upgrade_offer: !!(rentCamp && rentCamp.upgrade.enabled && trophyOpen && !wantUpgrade),
      upgrade_rent: rentCamp ? rentCamp.upgrade.rent : 0,
      upgrade_note: 'Adds ₱' + (rentCamp ? rentCamp.upgrade.rent : 0) + ' rent and a ₱' + depositEach + ' refundable deposit. Not offered as PS4 Primary. Unavailable if Trophy is full.',
      upgrade_applied: wantUpgrade ? ('Trophy upgrade · +₱' + rentCamp.upgrade.rent + ' rent + ₱' + depositEach + ' deposit') : ''
    });
  });

  const subtotal = round2(lines.reduce((sum, line) => sum + line.price, 0));
  const deposit = round2(lines.reduce((sum, line) => sum + line.deposit, 0));
  const kickerSource = rentCamp || liveAt(all, now)[0] || null;
  const saleLine = lines.find(line => line.sale_pct > 0);
  const upgraded = lines.find(line => line.free && line.upgrade);
  const notes = ['Each game is priced on its own. No bundle discount.'];
  if (saleLine) {
    const mode = (kickerSource && kickerSource.percent && kickerSource.percent.rounding) || 'whole';
    notes.push('Sale prices are rounded to ' + roundingLabel(mode) + '.');
  }
  let depositNote = notes.join(' ');
  let checkoutNote = 'Non-Trophy lines have no deposit. Deposit is never discounted.';
  if (upgraded) {
    depositNote = '₱' + depositEach + ' refundable deposit on the Trophy-upgraded free line. Deposit is never discounted.';
    checkoutNote = '₱' + depositEach + ' refundable deposit on the Trophy-upgraded free line. Non-Trophy is ₱0. Deposit is never discounted.';
  } else if (deposit > 0) {
    depositNote = notes.join(' ') + ' A refundable deposit applies to each Trophy or PS4 Primary line.';
  }
  const left = Math.max(0, allowed - free.length);
  let prompt = null;
  if (rentCamp && left > 0 && !errors.length) {
    const n = rentCamp.rent.paid;
    const m = rentCamp.rent.free;
    prompt = {
      title: left === 1 ? 'Add a free 7-day Regular game' : ('Add ' + left + ' free 7-day Regular games'),
      body: 'Rent ' + n + ' Get ' + m + ': ' + words(paid.length) + ' paid rental' + (paid.length === 1 ? '' : 's') +
        ' in this order unlock ' + words(allowed) + ' free Weekly Non-Trophy game' + (allowed === 1 ? '' : 's') +
        '. Regular-tier only — not New Games, GTA VI / Ultimate, PS Plus, or bundles. Non-Trophy is free when a slot is open.',
      button: left === 1 ? 'Choose a free game' : ('Choose ' + left + ' free games'),
      count: left
    };
  }
  const totalGames = lines.length;
  const freeCount = lines.filter(line => line.free).length;
  const buyCount = lines.filter(line => line.is_buy).length;
  const rentCount = lines.filter(line => !line.is_buy && !line.free).length;
  let countLine = freeCount
    ? (totalGames + ' games · includes ' + freeCount + ' free Rent ' + (rentCamp ? rentCamp.rent.paid : 2) + ' Get ' + (rentCamp ? rentCamp.rent.free : 1))
    : (buyCount && rentCount
      ? (totalGames + ' games · rent and Permanent')
      : (buyCount
        ? (totalGames + (totalGames === 1 ? ' game' : ' games') + ' · Permanent')
        : (totalGames + ' games · mix Weekly and Monthly as you like')));
  if (freeCount && buyCount) countLine += ' · and Permanent';
  return {
    ok: errors.length === 0 && lines.length > 0,
    errors,
    lines,
    subtotal,
    deposit,
    kicker: customerKicker(kickerSource),
    count_line: countLine,
    deposit_note: depositNote,
    checkout_note: checkoutNote,
    prompt,
    free_allowed: allowed,
    has_buy: lines.some(line => line.is_buy)
  };
}

// A code that would replace a campaign % is kept as a code and charged at the
// sale price. Discount stays 0. Deposit is unchanged.
function protectVoucher(quoted, charge) {
  if (!quoted || !quoted.ok || !charge || !charge.protected) return quoted;
  const deposit = Math.max(0, Number(quoted.deposit) || 0);
  const code = quoted.code || 'That code';
  return Object.assign({}, quoted, {
    sale_kept: true,
    discount: 0,
    base: charge.base,
    amount_due: charge.final,
    total: round2(charge.final + deposit),
    fine: code + ' does not replace the sale price on this game. It can apply to other paid monthly lines.'
  });
}

function accountsFromForm(src) {
  if (src.account_nt != null || src.account_tr != null || src.account_ps4 != null) {
    const out = [];
    if (on(src.account_nt)) out.push('nt');
    if (on(src.account_tr)) out.push('tr');
    if (on(src.account_ps4)) out.push('ps4');
    return out.length ? out : ['nt', 'tr', 'ps4'];
  }
  return accountTypesOf(src.percent_accounts || src.account_types || 'all');
}

function fromForm(body, prev) {
  const src = body || {};
  const durations = src.percent_durations || src.durations || 'both';
  return normalize({
    id: src.id,
    name: src.name,
    starts_at: src.starts_at,
    ends_at: src.ends_at,
    enabled: on(src.enabled),
    rent: {
      enabled: on(src.rent_enabled),
      paid: src.rent_paid,
      free: src.rent_free,
      regular_only: on(src.regular_only),
      in_stock: on(src.in_stock),
      exclude_selected: on(src.exclude_selected),
      exclude_new: on(src.exclude_new),
      exclude_ultimate: on(src.exclude_ultimate),
      exclude_psplus: on(src.exclude_psplus),
      exclude_bundles: on(src.exclude_bundles)
    },
    upgrade: { enabled: on(src.upgrade_enabled), rent: src.upgrade_rent },
    percent: {
      enabled: on(src.percent_enabled),
      account_types: accountsFromForm(src),
      durations,
      rounding: src.rounding,
      tiers: {
        regular: src.tier_regular,
        special: src.tier_special,
        new: src.tier_new,
        deluxe: src.tier_deluxe,
        bundle: src.tier_bundle,
        ultimate: src.tier_ultimate,
        psplus: src.tier_psplus
      }
    },
    stacking: {
      percent_with_free: on(src.stack_percent_with_free),
      voucher_keeps_percent: on(src.stack_voucher),
      // These two are not on the form and are not read by pricing. A save keeps
      // whatever was already stored. A new campaign keeps the previous default.
      one_reward: src.stack_one_reward === undefined
        ? !(prev && prev.stacking && prev.stacking.one_reward === false)
        : on(src.stack_one_reward),
      deposit_never_discounted: src.stack_deposit === undefined
        ? !(prev && prev.stacking && prev.stacking.deposit_never_discounted === false)
        : on(src.stack_deposit)
    }
  });
}

function saveCampaign(stored, body, opts) {
  const listPeek = normalizeList(stored);
  const peekId = body && body.id ? String(body.id) : '';
  const prev = peekId ? listPeek.find(c => c.id === peekId) : null;
  const next = fromForm(body, prev);
  if (!next.name) return { ok: false, error: 'name' };
  if (!next.starts_at || !next.ends_at || instant(next.ends_at) < instant(next.starts_at)) {
    return { ok: false, error: 'dates' };
  }
  const list = normalizeList(stored);
  let nextId = (opts && opts.nextId) || 1;
  const index = next.id ? list.findIndex(c => c.id === next.id) : -1;
  if (index === -1) {
    next.id = 'c' + nextId;
    nextId += 1;
  }
  const clash = rentClash(list, next);
  if (clash) return { ok: false, error: 'rent', message: 'Only one Rent N Get M can be on during overlapping dates. Turn off ' + clash.name + ' first.' };
  if (index === -1) list.push(next);
  else list[index] = next;
  return { ok: true, campaigns: list, nextId, campaign: next };
}

function setEnabled(stored, id, enabled) {
  const list = normalizeList(stored);
  const index = list.findIndex(c => c.id === String(id || ''));
  if (index === -1) return { ok: false, error: 'missing' };
  const next = normalize(Object.assign({}, list[index], { enabled: !!enabled }));
  if (enabled) {
    const clash = rentClash(list, next);
    if (clash) return { ok: false, error: 'rent', message: 'Only one Rent N Get M can be on during overlapping dates.' };
  }
  list[index] = next;
  return { ok: true, campaigns: list, campaign: next };
}

function copyCampaign(stored, id, opts) {
  const list = normalizeList(stored);
  const src = list.find(c => c.id === String(id || ''));
  if (!src) return { ok: false, error: 'missing' };
  let nextId = (opts && opts.nextId) || 1;
  const copy = normalize(Object.assign({}, src, {
    id: 'c' + nextId,
    name: clip('Copy of ' + src.name, 80),
    enabled: false
  }));
  nextId += 1;
  list.push(copy);
  return { ok: true, campaigns: list, nextId, campaign: copy };
}

function hasPs4Row(game) {
  if (!game) return false;
  return game.platform === 'PS4' || game.platform === 'PS4/PS5' || Number(game.ps4_primary_slots) > 0;
}

function previewRows(games, campaign, categories) {
  const c = normalize(campaign);
  const mode = c.percent.rounding;
  const ntOn = c.percent.account_types.indexOf('nt') !== -1;
  const trOn = c.percent.account_types.indexOf('tr') !== -1;
  const ps4On = c.percent.account_types.indexOf('ps4') !== -1;
  const wOn = c.percent.durations.indexOf(7) !== -1;
  const mOn = c.percent.durations.indexOf(30) !== -1;
  return TIER_KEYS.filter(key => c.percent.enabled && c.percent.tiers[key] > 0).map(key => {
    const pct = c.percent.tiers[key];
    const matched = (games || []).filter(g => tierKeyFor(g, categories) === key);
    const sample = matched[0] || null;
    const read = (type, days) => sample ? rentPricing.listPrice(sample, type, days) : 0;
    const pay = (base, on) => (base && on && pct > 0 ? roundPrice(base, pct, mode) : base);
    const nt7 = read('nt', 7);
    const nt30 = read('nt', 30);
    const tr7 = read('tr', 7);
    const tr30 = read('tr', 30);
    const showPs4 = ps4On && trOn && matched.some(hasPs4Row);
    return {
      key,
      title: TIER_LABELS[key],
      count: matched.length,
      ps4: showPs4,
      sample: {
        nt7, nt30, tr7, tr30,
        payNt7: pay(nt7, ntOn && wOn),
        payNt30: pay(nt30, ntOn && mOn),
        payTr7: pay(tr7, trOn && wOn),
        payTr30: pay(tr30, trOn && mOn),
        payPs4_7: showPs4 ? pay(tr7, wOn) : 0,
        payPs4_30: showPs4 ? pay(tr30, mOn) : 0
      }
    };
  });
}

function badgeClass(status) {
  if (status === 'live') return 'adm-badge-ok';
  if (status === 'scheduled') return 'adm-badge-in';
  if (status === 'ended') return 'adm-badge-nu';
  return 'adm-badge-er';
}

function statusLabel(status) {
  if (status === 'live') return 'Live';
  if (status === 'scheduled') return 'Scheduled';
  if (status === 'ended') return 'Ended';
  return 'Off';
}

function adminRows(stored, now, deposit) {
  return normalizeList(stored).map(c => {
    const status = statusAt(c, now);
    const ended = status === 'ended' || (status === 'off' && Number.isFinite(instant(c.ends_at)) && (now instanceof Date ? now.getTime() : new Date(now).getTime()) >= instant(c.ends_at) + 60000);
    return {
      campaign: c,
      status,
      label: statusLabel(status),
      badge: badgeClass(status),
      window: windowText(c),
      rules: rulesLines(c, deposit),
      canTurnOff: status === 'live' || status === 'scheduled',
      canTurnOn: status === 'off' && !ended,
      canCopy: ended || status === 'ended'
    };
  });
}

module.exports = {
  blank,
  normalize,
  normalizeList,
  statusAt,
  liveAt,
  liveRent,
  overlaps,
  saveCampaign,
  setEnabled,
  copyCampaign,
  fromForm,
  formatWhen,
  windowText,
  rulesLines,
  customerKicker,
  roundPrice,
  quoteGame,
  quoteBasketLine,
  bestCampaign,
  tierKeyFor,
  TIER_KEYS,
  TIER_LABELS,
  freeEligible,
  allowance,
  priceBasket,
  protectVoucher,
  previewRows,
  adminRows,
  bandKey
};
