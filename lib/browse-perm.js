// Permanent prices on the Browse cards. Display only: nothing here is charged.
//
// A game's permanent price is buy_nt_price / buy_tr_price — the same fields the
// Buy catalog (buyShopData) and the game page Buy panel read, through
// lib/buy-pricing.js and lib/availability.js buyOption. Account fields named
// price_permanent_nt / price_permanent_tr are a bundle's slot price, not the
// per-game price these cards show.
//
// Savings use the tier's base monthly rent (the price category the card already
// resolved onto the game, or New Games for PS Plus Deluxe). A rental sale does
// not change that base. The permanent side is the amount the Buy panel shows,
// including a buy promo when one is on.

const buyPricing = require('./buy-pricing');
const computeAvailability = require('./availability');
const seo = require('./seo');

function peso(n) {
  return '₱' + Number(n).toLocaleString('en-US');
}

// '' when the query does not choose. 'perm' or 'rent' when it does.
function queryMode(value) {
  const v = String(value == null ? '' : value).trim().toLowerCase();
  if (v === 'permanent' || v === 'perm') return 'perm';
  if (v === 'rent') return 'rent';
  return '';
}

// The address wins. Otherwise the saved choice. Otherwise rent, which is today's page.
function resolveMode(query, stored) {
  const q = queryMode(query);
  if (q) return q;
  return stored === 'perm' ? 'perm' : 'rent';
}

function newGamesMonthly(categories) {
  const cat = (categories || []).find(c => /new games/i.test(String(c && c.name || '')));
  if (!cat) return { nt: 0, tr: 0 };
  return { nt: Number(cat.nt_price_30d) || 0, tr: Number(cat.tr_price_30d) || 0 };
}

// Base monthly rent for one slot type. PS Plus Deluxe rents as a catalog, so
// the comparison uses the live New Games tier instead of that row's own monthly.
function tierMonthly(game, type, categories) {
  if (seo.isPsplusDeluxeTitle(game && game.title)) {
    const ng = newGamesMonthly(categories);
    return type === 'tr' ? ng.tr : ng.nt;
  }
  const key = type === 'tr' ? 'tr_price_30d' : 'nt_price_30d';
  return Number(game && game[key]) || 0;
}

// The amount the Buy panel shows for one slot type, or null when that type is
// not for sale. buyOption keeps a sold-out type on sale as a new slot, which
// is what the game page shows. A missing price stays missing.
function slotPrice(game, type, summary, promo, avail) {
  const raw = type === 'tr' ? game.buy_tr_price : game.buy_nt_price;
  const slotKey = type === 'tr' ? 'trophy' : 'non_trophy';
  const bucket = summary && summary[slotKey];
  const hasAcc = !!(bucket && bucket.total > 0);
  const neverRented = !game.renters && !game.stocked;
  const legacy = {
    everStocked: !(neverRented && !hasAcc),
    avail: type === 'tr' ? !!avail.trAvail : !!avail.ntAvail
  };
  const opt = computeAvailability.buyOption(summary, slotKey, legacy, raw);
  if (!opt.buyable) return null;
  const priced = buyPricing.priceFor(game, type, promo);
  return priced && priced.amount > 0 ? priced.amount : null;
}

function offer(game, summary, promo, categories) {
  const g = game || {};
  const avail = computeAvailability(g, summary || null);
  const nt = slotPrice(g, 'nt', summary, promo, avail);
  const tr = slotPrice(g, 'tr', summary, promo, avail);
  const prices = [nt, tr].filter(n => n > 0);
  const rentOnly = prices.length === 0;
  const slots = [
    { label: 'Trophy', monthly: tierMonthly(g, 'tr', categories), permanent: tr },
    { label: 'Non-Trophy', monthly: tierMonthly(g, 'nt', categories), permanent: nt }
  ];
  let best = null;
  slots.forEach(s => {
    if (!(s.permanent > 0)) return;
    const x = 12 * (Number(s.monthly) || 0) - s.permanent;
    if (!best || x > best.x) best = { label: s.label, monthly: Number(s.monthly) || 0, permanent: s.permanent, x: x };
  });
  const save = best && best.x > 0 ? best.x : 0;
  const saveTitle = save
    ? (best.label + ': 12 × ' + peso(best.monthly) + ' monthly = ' + peso(12 * best.monthly) + ' a year, minus ' + peso(best.permanent) + ' permanent')
    : '';
  const title = g.title || '';
  return {
    nt: nt > 0 ? nt : null,
    tr: tr > 0 ? tr : null,
    sort: prices.length ? Math.min.apply(null, prices) : null,
    save: save,
    saveTitle: saveTitle,
    rentOnly: rentOnly,
    buyHref: rentOnly ? null : (seo.gamePath(title) + '?mode=buy'),
    rentHref: seo.rentPath(title)
  };
}

module.exports = { offer, queryMode, resolveMode, peso, tierMonthly };
