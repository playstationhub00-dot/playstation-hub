// Multi-game basket totals. Prices come from lib/rent-pricing (the same list
// price a single rental uses). A voucher is accepted or rejected by
// lib/vouchers; this module does not add codes or change those rules.
// MONTHLY10 therefore still applies to monthly lines only, and the deposit
// is never discounted. The voucher discount is rounded to a whole peso, the
// same way a single-game checkout rounds (10% of ₱699 is ₱70).

const rentPricing = require('./rent-pricing');
const buyPricing = require('./buy-pricing');
const vouchers = require('./vouchers');

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function formatPeso(n) {
  const v = round2(n);
  const body = Number.isInteger(v) ? String(v) : v.toFixed(2);
  const parts = body.split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return parts.join('.');
}

function typeName(type) {
  return type === 'tr' ? 'Trophy' : type === 'ps4' ? 'PS4 Primary' : 'Non-Trophy';
}

function planName(days) {
  return Number(days) === 30 ? 'Monthly' : 'Weekly';
}

function isBuySelection(sel) {
  return !!(sel && (sel.buy === true || sel.is_buy === true || sel.kind === 'buy'));
}

function buyOffered(game, promo) {
  return ['nt', 'tr'].filter(type => buyPricing.priceFor(game, type, promo));
}

function priceLines(games, selections, depositEach, promo) {
  const list = Array.isArray(games) ? games : [];
  const byId = new Map(list.map(g => [String(g && g.id), g]));
  const seen = new Set();
  const lines = [];
  const errors = [];
  (selections || []).forEach(sel => {
    const id = sel && sel.game_id != null ? String(sel.game_id) : '';
    const type = ['nt', 'tr', 'ps4'].includes(sel && sel.account_type) ? sel.account_type : '';
    const buy = isBuySelection(sel);
    const days = parseInt(sel && sel.days, 10);
    if (!id || !type || (!buy && days !== 7 && days !== 30)) {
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
    if (buy) {
      if (type !== 'nt' && type !== 'tr') {
        errors.push((game.title || 'That game') + ' can be bought as Non-Trophy or Trophy.');
        return;
      }
      const priced = buyPricing.priceFor(game, type, promo);
      if (!priced) {
        errors.push((game.title || 'That game') + ' is not for sale as ' + typeName(type) + '.');
        return;
      }
      lines.push({
        game_id: game.id,
        game_title: game.title,
        account_type: type,
        type_name: typeName(type),
        days: null,
        is_buy: true,
        plan: 'Permanent',
        price: round2(priced.amount),
        list_price: round2(priced.base),
        deposit: 0,
        cover: game.cover_image || '',
        offered: buyOffered(game, promo)
      });
      return;
    }
    const price = rentPricing.listPrice(game, type, days);
    if (!price) {
      errors.push((game.title || 'That game') + ' has no ' + planName(days).toLowerCase() + ' price for that account.');
      return;
    }
    const deposit = (type === 'tr' || type === 'ps4') ? Math.max(0, Number(depositEach) || 0) : 0;
    lines.push({
      game_id: game.id,
      game_title: game.title,
      account_type: type,
      type_name: typeName(type),
      days,
      is_buy: false,
      plan: planName(days),
      price: round2(price),
      deposit: round2(deposit),
      cover: game.cover_image || ''
    });
  });
  const subtotal = round2(lines.reduce((sum, line) => sum + line.price, 0));
  const deposit = round2(lines.reduce((sum, line) => sum + line.deposit, 0));
  return {
    ok: errors.length === 0 && lines.length > 0,
    errors,
    lines,
    subtotal,
    deposit
  };
}

function noteFor(code, pct, discount, lines) {
  const monthly = lines.filter(line => !line.is_buy && line.days === 30 && !line.campaign_protected);
  if (!monthly.length) return code + ' applied.';
  const weekly = lines.some(line => !line.is_buy && line.days !== 30);
  const from = monthly.length === 1
    ? '₱' + formatPeso(discount) + ' from ' + monthly[0].game_title + ' (₱' + formatPeso(monthly[0].price) + ')'
    : '₱' + formatPeso(discount) + ' across ' + monthly.map(line => line.game_title).join(', ');
  return code + ' applied. ' + pct + '% off monthly lines only — ' + from + '.' +
    (weekly ? ' Weekly lines are unchanged.' : '');
}

function present(priced, extra) {
  const src = extra || {};
  const discount = round2(src.discount || 0);
  const amount = round2(priced.subtotal - discount);
  const total = round2(amount + priced.deposit);
  return {
    ok: true,
    code: src.code || '',
    promo_id: src.promo_id || '',
    pct: Number(src.pct) || 0,
    discount,
    subtotal: priced.subtotal,
    deposit: priced.deposit,
    amount_due: amount,
    total,
    lines: priced.lines,
    has_buy: priced.lines.some(line => line.is_buy),
    note: src.code ? noteFor(src.code, Number(src.pct) || 0, discount, priced.lines) : '',
    kicker: priced.kicker || '',
    count_line: priced.count_line || '',
    deposit_note: priced.deposit_note || '',
    checkout_note: priced.checkout_note || '',
    prompt: priced.prompt || null,
    free_allowed: priced.free_allowed || 0,
    has_buy: !!(priced.has_buy || (priced.lines || []).some(line => line.is_buy)),
    labels: {
      subtotal: formatPeso(priced.subtotal),
      discount: formatPeso(discount),
      deposit: formatPeso(priced.deposit),
      amount: formatPeso(amount),
      total: formatPeso(total)
    }
  };
}

function rejected(priced, quoted) {
  const quote = quoted || {};
  const plain = present(priced, {});
  return {
    ok: false,
    error: quote.error || 'invalid',
    message: quote.message || 'Code not valid',
    detail: quote.message || '',
    lines: plain.lines,
    subtotal: plain.subtotal,
    deposit: plain.deposit,
    kicker: plain.kicker,
    count_line: plain.count_line,
    deposit_note: plain.deposit_note,
    checkout_note: plain.checkout_note,
    prompt: plain.prompt,
    free_allowed: plain.free_allowed,
    discount: 0,
    amount_due: plain.amount_due,
    total: plain.total,
    labels: plain.labels
  };
}

// quoted is a successful vouchers.quote result, or a blank code.
// The discount is pct of the monthly lines only, rounded to a whole peso.
// Weekly lines stay at list price. Deposit is added after the discount and
// is not reduced.
function fromValidated(priced, quoted) {
  if (!priced || !priced.ok) {
    return {
      ok: false,
      error: 'lines',
      message: (priced && priced.errors && priced.errors[0]) || 'Your basket is empty.'
    };
  }
  const quote = quoted || {};
  const code = vouchers.codeOf(quote.code);
  if (!code) return present(priced, {});
  // A live campaign % is not replaced by the code. Buys are not monthly rentals.
  const monthly = round2(priced.lines.filter(line => !line.is_buy && line.days === 30 && !line.campaign_protected).reduce((sum, line) => sum + line.price, 0));
  const pct = Number(quote.pct) || 0;
  const discount = vouchers.pesoDiscount(monthly, pct);
  return present(priced, {
    code: quote.code,
    promo_id: quote.promo_id,
    pct,
    discount
  });
}

function applyCode(priced, src) {
  const input = src || {};
  if (!priced || !priced.ok) {
    return {
      ok: false,
      error: 'lines',
      message: (priced && priced.errors && priced.errors[0]) || 'Your basket is empty.'
    };
  }
  const code = vouchers.codeOf(input.code);
  if (!code) return fromValidated(priced, {});
  const monthly = round2(priced.lines.filter(line => !line.is_buy && line.days === 30 && !line.campaign_protected).reduce((sum, line) => sum + line.price, 0));
  const days = monthly > 0 ? 30 : 7;
  const base = monthly > 0 ? monthly : priced.subtotal;
  const quoted = vouchers.quote({
    code,
    days,
    base,
    deposit: priced.deposit,
    now: input.now,
    offers: input.offers,
    name: input.name || '',
    priorOrders: input.priorOrders || [],
    identity: input.identity,
    loyaltyBlocked: !!input.loyaltyBlocked
  });
  if (!quoted.ok) return rejected(priced, quoted);
  return fromValidated(priced, quoted);
}

module.exports = {
  round2,
  formatPeso,
  priceLines,
  fromValidated,
  applyCode,
  rejected,
  present
};
