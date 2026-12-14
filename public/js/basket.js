(function () {
  var KEY = 'ph-basket';
  var CODE_KEY = 'ph-voucher';
  var linesEl = document.getElementById('basketLines');
  var panel = document.getElementById('basketPanel');
  if (!linesEl || !panel) return;

  var quote = null;
  var memoryRows = null;

  try {
    if (/FBAN|FBAV|FB_IAB|FB4A|FBIOS/i.test(navigator.userAgent || '')) {
      document.documentElement.classList.add('fb-iab');
    }
  } catch (e) {}

  function scrollIntoSheet(el) {
    if (!el || typeof el.scrollIntoView !== 'function') return;
    setTimeout(function () {
      try { el.scrollIntoView({ block: 'center', inline: 'nearest' }); }
      catch (err) { try { el.scrollIntoView(true); } catch (e2) {} }
    }, 60);
  }

  function bindSheetToViewport(sheet) {
    var vv = window.visualViewport;
    if (!sheet || !vv) return;
    function fit() {
      var gap = Math.max(0, window.innerHeight - vv.height - (vv.offsetTop || 0));
      if (window.innerWidth > 820 && gap < 80) {
        sheet.style.maxHeight = '';
        return;
      }
      sheet.style.maxHeight = Math.max(240, Math.round(vv.height - 12)) + 'px';
      if (gap > 40) {
        var focus = document.activeElement;
        if (focus && sheet.contains(focus)) scrollIntoSheet(focus);
      }
    }
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
  }

  function readCode() {
    try { return String(localStorage.getItem(CODE_KEY) || '').trim(); } catch (e) { return ''; }
  }
  function writeCode(code) {
    try {
      if (code) localStorage.setItem(CODE_KEY, code);
      else localStorage.removeItem(CODE_KEY);
    } catch (e) {}
  }

  function read() {
    try {
      var raw = JSON.parse(localStorage.getItem(KEY) || '[]');
      var rows = Array.isArray(raw) ? raw.filter(function (row) {
        return row && row.id != null && (row.type === 'nt' || row.type === 'tr' || row.type === 'ps4');
      }).slice(0, 8) : [];
      memoryRows = rows;
      return rows;
    } catch (e) {
      return memoryRows ? memoryRows.slice() : [];
    }
  }
  var notice = '';

  function write(rows) {
    notice = '';
    memoryRows = (rows || []).slice();
    try { localStorage.setItem(KEY, JSON.stringify(memoryRows)); } catch (e) {}
    paintAdded();
    paintCount();
    try {
      var ev = typeof Event === 'function' ? new Event('ph-basket-change') : { type: 'ph-basket-change' };
      window.dispatchEvent(ev);
    } catch (e) {}
  }
  function money(n) {
    var cents = Math.round((Number(n) || 0) * 100);
    var whole = Math.trunc(cents / 100);
    var frac = Math.abs(cents % 100);
    var body = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return frac ? body + '.' + String(frac).padStart(2, '0') : body;
  }
  function peso(label) { return '₱' + (label == null ? '0' : label); }

  function basketHeadline(rows) {
    var n = rows.length;
    var head = n + (n === 1 ? ' game' : ' games');
    if (!n) return '0 games · mix Weekly and Monthly';
    var buys = rows.filter(function (row) { return row && row.buy; }).length;
    if (buys && buys < n) return head + ' · rent and Permanent';
    if (buys) return head + ' · Permanent';
    return head + ' · mix Weekly and Monthly';
  }

  function paintCount() {
    var rows = read();
    var n = rows.length;
    var badge = document.getElementById('navBasketCount');
    if (badge) {
      badge.textContent = String(n);
      badge.hidden = n < 1;
    }
    var line = document.getElementById('basketCountLine');
    if (line && !(quote && quote.count_line)) line.textContent = basketHeadline(rows);
    var btn = document.getElementById('navBasketToggle');
    if (btn) btn.setAttribute('aria-label', n ? ('Basket, ' + n + (n === 1 ? ' game' : ' games')) : 'Basket');
  }

  function paintAdded() {
    var ids = {};
    read().forEach(function (row) { ids[String(row.id)] = true; });
    document.querySelectorAll('.basket-add').forEach(function (btn) {
      var on = !!ids[String(btn.getAttribute('data-basket-id'))];
      btn.classList.toggle('is-in', on);
      btn.textContent = on ? 'Added' : 'Add to basket';
    });
  }

  function openPanel() {
    panel.hidden = false;
    panel.setAttribute('aria-hidden', 'false');
    var scrim = document.getElementById('basketScrim');
    if (scrim) scrim.hidden = false;
    var btn = document.getElementById('navBasketToggle');
    if (btn) btn.setAttribute('aria-expanded', 'true');
    refresh();
  }
  function closePanel() {
    panel.hidden = true;
    panel.setAttribute('aria-hidden', 'true');
    var scrim = document.getElementById('basketScrim');
    if (scrim) scrim.hidden = true;
    var btn = document.getElementById('navBasketToggle');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  function typeButtons(line) {
    var types = [
      { id: 'nt', label: 'Non-Trophy' },
      { id: 'tr', label: 'Trophy' },
      { id: 'ps4', label: 'PS4 Primary' }
    ];
    var offered = (line && line.offered) || [line.account_type];
    return types.filter(function (t) { return offered.indexOf(t.id) !== -1; }).map(function (t) {
      return '<button type="button" class="basket-seg is-' + t.id + (t.id === line.account_type ? ' on' : '') + '" data-act="type" data-type="' + t.id + '">' + t.label + '</button>';
    }).join('');
  }

  function paintKicker(id, text) {
    var el = document.getElementById(id);
    if (!el) return;
    el.textContent = text || '';
    el.hidden = !text;
  }

  function priceHtml(line) {
    if (!line || line.price == null) return '…';
    var now = '₱' + money(line.price);
    if (line.free) return '<span class="is-free">' + now + '</span>';
    if (line.list_price && Number(line.list_price) > Number(line.price)) {
      return '<s>₱' + money(line.list_price) + '</s>' + now;
    }
    return now;
  }

  function badgeHtml(line) {
    return ((line && line.badges) || []).map(function (badge) {
      return '<span class="basket-badge ' + escapeHtml(badge.kind || '') + '">' + escapeHtml(badge.text || '') + '</span>';
    }).join('');
  }

  function lineArticle(row, line, index) {
    var cover = line.cover
      ? '<img class="basket-cover" src="' + String(line.cover).replace(/"/g, '') + '" alt="">'
      : '<div class="basket-cover ph">No cover</div>';
    var title = line.game_title || 'Game';
    var tier = line.tier_name ? '<p class="ex-tag">' + escapeHtml(String(line.tier_name).toUpperCase()) + '</p>' : '';
    var buy = !!(line.is_buy || (row && row.buy));
    var locked = !!line.free;
    var days = buy
      ? '<div class="basket-plan" role="group" aria-label="Permanent"><span class="basket-plan-btn on">Permanent</span></div>'
      : (locked
        ? '<div class="basket-plan" role="group" aria-label="Weekly or Monthly">' +
            '<button type="button" class="basket-plan-btn on" disabled>Weekly</button>' +
            '<button type="button" class="basket-plan-btn is-off" disabled>Monthly</button></div>'
        : '<div class="basket-plan" role="group" aria-label="Weekly or Monthly">' +
            '<button type="button" class="basket-plan-btn' + (Number(line.days) === 7 ? ' on' : '') + '" data-act="days" data-days="7">Weekly</button>' +
            '<button type="button" class="basket-plan-btn' + (Number(line.days) === 30 ? ' on' : '') + '" data-act="days" data-days="30">Monthly</button></div>');
    var upgrade = '';
    if (line.free && line.upgrade) {
      var canDropUpgrade = ((line.offered) || []).indexOf('nt') !== -1;
      upgrade = '<p class="upgrade-applied">' + escapeHtml(line.upgrade_applied || 'Trophy upgrade') + '</p>' +
        (canDropUpgrade ? '<button type="button" class="upgrade-remove" data-act="unupgrade">Remove upgrade</button>' : '');
    } else if (line.free && line.upgrade_offer) {
      upgrade = '<div class="upgrade-row"><button type="button" class="upgrade-btn" data-act="upgrade">Upgrade to Trophy +₱' + money(line.upgrade_rent || 50) + '</button></div>' +
        '<p class="upgrade-note">' + escapeHtml(line.upgrade_note || '') + '</p>';
    }
    var freeLabel = '';
    return '<article class="basket-line" data-i="' + index + '">' +
      cover +
      '<div class="basket-main">' +
        '<div class="basket-title-row"><h3>' + escapeHtml(title) + '</h3>' +
        '<div class="basket-price' + (line.free && !line.upgrade ? ' is-free' : '') + '">' + priceHtml(line) + '</div></div>' +
        tier +
        '<div class="badges">' + badgeHtml(line) + '</div>' +
        freeLabel +
        '<div class="basket-meta">' +
          '<div class="basket-segs">' + (locked ? typeButtons(Object.assign({}, line, { offered: line.upgrade ? ['tr'] : ['nt'] })) : typeButtons(line)) + '</div>' +
          days +
        '</div>' +
        upgrade +
      '</div>' +
      '<button type="button" class="basket-remove" data-act="remove" aria-label="Remove ' + escapeHtml(title) + '">×</button></article>';
  }

  function promptHtml(prompt) {
    if (!prompt) return '';
    return '<div class="r2g1"><h3>' + escapeHtml(prompt.title) + '</h3><p>' + escapeHtml(prompt.body) + '</p>' +
      '<button type="button" class="r2g1-btn" data-act="choose-free">' + escapeHtml(prompt.button) + '</button></div>';
  }

  function render(data) {
    var rows = read();
    var foot = document.getElementById('basketFoot');
    paintKicker('basketKicker', data && data.kicker);
    if (!rows.length) {
      linesEl.innerHTML = '<p class="basket-empty">Your basket is empty. Add a game that still has a free slot.</p>';
      if (foot) foot.hidden = true;
      return;
    }
    if (foot) foot.hidden = false;
    var byId = {};
    ((data && data.lines) || []).forEach(function (line) { byId[String(line.game_id)] = line; });
    var count = document.getElementById('basketCountLine');
    if (count) count.textContent = (data && data.count_line) || basketHeadline(rows);
    linesEl.innerHTML = rows.map(function (row, index) {
      var line = byId[String(row.id)] || {
        game_id: row.id, game_title: 'Game', account_type: row.type,
        days: row.buy ? null : row.days, is_buy: !!row.buy, price: null,
        plan: row.buy ? 'Permanent' : '',
        offered: row.buy ? ['nt', 'tr'] : [row.type],
        free: !!row.free
      };
      if (row.buy) line.is_buy = true;
      return lineArticle(row, line, index);
    }).join('') + promptHtml(data && data.prompt);
    var labels = (data && data.labels) || {};
    var hasBuy = !!(data && data.has_buy) || rows.some(function (row) { return row && row.buy; });
    var subLabel = document.getElementById('basketSubtotalLabel');
    if (subLabel) subLabel.textContent = hasBuy ? 'Subtotal' : 'Rent';
    document.getElementById('basketSubtotal').textContent = peso(labels.subtotal || '0');
    var depositAmt = Number(data && data.deposit) || 0;
    var depositRow = document.getElementById('basketDepositRow');
    var depositLabel = document.getElementById('basketDepositLabel');
    if (depositRow) depositRow.hidden = depositAmt <= 0;
    if (depositLabel && depositAmt > 0) depositLabel.textContent = '₱' + (labels.deposit || money(depositAmt)) + ' deposit (refundable)';
    document.getElementById('basketDeposit').textContent = peso(labels.deposit || '0');
    document.getElementById('basketTotal').textContent = peso(labels.total || '0');
    var note = document.getElementById('basketDepositNote');
    if (note) {
      var hasBuyNote = !!(data && data.has_buy) || read().some(function (row) { return row && row.buy; });
      var fallback = (data && data.deposit) > 0
        ? ((hasBuyNote ? 'A refundable deposit applies to each Trophy or PS4 Primary rental. Buys have no deposit. ' : 'A refundable deposit applies to each Trophy or PS4 Primary line. ') + 'Each game is priced on its own. No bundle discount.')
        : 'Each game is priced on its own. No bundle discount.';
      note.textContent = (data && data.deposit_note) || fallback;
    }
    var err = document.getElementById('basketLiveErr');
    var message = notice || ((data && data.ok === false) ? (data.message || 'Check the basket and try again.') : '');
    if (message) {
      if (!err) {
        err = document.createElement('p');
        err.id = 'basketLiveErr';
        err.className = 'basket-err';
        linesEl.parentNode.insertBefore(err, foot);
      }
      err.textContent = message;
    } else if (err) err.textContent = '';
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function payload(code) {
    return {
      lines: read().map(function (row) {
        if (row.buy) return { game_id: row.id, account_type: row.type, buy: true };
        return {
          game_id: row.id,
          account_type: row.upgrade ? 'tr' : row.type,
          days: row.free ? 7 : (Number(row.days) === 30 ? 30 : 7),
          free: !!row.free,
          upgrade: !!row.upgrade
        };
      }),
      code: code == null ? readCode() : code,
      fb_name: checkoutName()
    };
  }

  function offLabel(data) {
    var n = data && data.labels && data.labels.discount;
    return '−₱' + (n != null && n !== '' ? n : money(data && data.discount));
  }

  function setMode(rootId, mode) {
    var root = document.getElementById(rootId);
    if (!root) return;
    var link = root.querySelector('.bv-link');
    var open = root.querySelector('.bv-open');
    var applied = root.querySelector('.bv-applied');
    if (link) link.hidden = mode !== 'link';
    if (open) open.hidden = mode !== 'open';
    if (applied) applied.hidden = mode !== 'applied';
  }

  function setApplyEnabled(input, btn) {
    if (!btn) return;
    btn.disabled = !(input && input.value.trim());
  }

  function paintAppliedLine(codeId, amtId, data) {
    var codeEl = document.getElementById(codeId);
    var amtEl = document.getElementById(amtId);
    if (codeEl) codeEl.textContent = data.code || '';
    if (amtEl) amtEl.textContent = offLabel(data);
  }

  function paintBasketVoucher(data, attempted) {
    var input = document.getElementById('basketVoucherInput');
    var btn = document.getElementById('basketVoucherApply');
    var err = document.getElementById('basketVoucherErr');
    var code = data && data.ok && data.code ? data.code : '';
    var failed = !!(attempted && (!data || data.ok === false));
    if (code) {
      paintAppliedLine('basketVoucherCode', 'basketVoucherAmt', data);
      setMode('basketVoucher', 'applied');
      if (err) { err.hidden = true; err.textContent = ''; }
      return;
    }
    if (failed) {
      setMode('basketVoucher', 'open');
      if (input) input.value = attempted;
      if (err) {
        err.hidden = false;
        err.textContent = (data && (data.message || data.detail)) || 'Code not valid';
      }
      setApplyEnabled(input, btn);
      return;
    }
    var open = document.getElementById('basketVoucherOpen');
    if (open && !open.hidden && document.activeElement === input) {
      if (err) { err.hidden = true; err.textContent = ''; }
      setApplyEnabled(input, btn);
      return;
    }
    setMode('basketVoucher', 'link');
    if (input && document.activeElement !== input) input.value = '';
    if (err) { err.hidden = true; err.textContent = ''; }
    setApplyEnabled(input, btn);
  }

  function paintCheckoutVoucher(data, attempted) {
    var input = document.getElementById('voucherCode');
    var btn = document.getElementById('voucherApply');
    var err = document.getElementById('voucherErr');
    var code = data && data.ok && data.code ? data.code : '';
    var failed = !!(attempted && (!data || data.ok === false));
    if (code) {
      paintAppliedLine('checkoutVoucherCode', 'checkoutVoucherAmt', data);
      setMode('checkoutVoucher', 'applied');
      if (err) { err.hidden = true; err.textContent = ''; }
      return;
    }
    if (failed) {
      setMode('checkoutVoucher', 'open');
      if (input) input.value = attempted;
      if (err) {
        err.hidden = false;
        err.textContent = (data && (data.message || data.detail)) || 'Code not valid';
      }
      setApplyEnabled(input, btn);
      return;
    }
    setMode('checkoutVoucher', 'link');
    if (input) input.value = '';
    if (err) { err.hidden = true; err.textContent = ''; }
    setApplyEnabled(input, btn);
  }

  function refresh() {
    var rows = read();
    if (!rows.length) {
      quote = null;
      render({ ok: true, lines: [], labels: {} });
      paintBasketVoucher(null);
      return Promise.resolve();
    }
    var code = readCode();
    return fetch('/api/basket/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload(code))
    }).then(function (res) { return res.json().then(function (data) { return { status: res.status, data: data }; }); }).then(function (pack) {
      var data = pack.data || {};
      var voucherError = code && data.ok === false && data.error && data.error !== 'full' && data.error !== 'lines' && data.error !== 'rate';
      if (voucherError) {
        quote = Object.assign({}, data, { ok: true, code: '', discount: 0 });
        render(quote);
        paintBasketVoucher(data, code);
        paintVoucher(data, code);
        return;
      }
      quote = data;
      if (data.ok && data.code) writeCode(data.code);
      render(data);
      paintBasketVoucher(data);
      paintVoucher(data);
    }).catch(function () {
      render({ ok: false, message: 'The basket could not be priced just now.', lines: [] });
    });
  }

  function applyBasketCode(raw) {
    var code = String(raw || '').trim();
    if (!code) return;
    fetch('/api/basket/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload(code))
    }).then(function (res) { return res.json(); }).then(function (data) {
      if (data && data.ok && data.code) {
        writeCode(data.code);
        quote = data;
        render(data);
        paintBasketVoucher(data);
        paintVoucher(data);
      } else {
        var fail = data || { ok: false, message: 'Code not valid' };
        if (!(quote && quote.ok && quote.code)) {
          render(Object.assign({}, fail, { ok: true, code: '', discount: 0 }));
        }
        paintBasketVoucher(fail, code);
        paintVoucher(fail, code);
      }
    }).catch(function () {
      paintBasketVoucher({ ok: false, message: 'Couldn\'t check that code. Try again.' }, code);
    });
  }

  function lineFrom(id, type, days) {
    var account = type === 'tr' || type === 'ps4' || type === 'nt' ? type : '';
    var plan = Number(days) === 30 ? 30 : (Number(days) === 7 ? 7 : 0);
    if (!account || !plan) return null;
    return {
      id: /^\d+$/.test(String(id)) ? Number(id) : id,
      type: account,
      days: plan
    };
  }

  // Catalogue cards skip a game that is already in the basket and keep the
  // card's default account type and plan. The rent panel uses addOrReplace.
  function addFrom(btn) {
    var id = btn.getAttribute('data-basket-id');
    var rows = read();
    if (rows.some(function (row) { return String(row.id) === String(id); })) {
      openPanel();
      return;
    }
    rows.push({
      id: /^\d+$/.test(String(id)) ? Number(id) : id,
      type: btn.getAttribute('data-basket-type') || 'nt',
      days: Number(btn.getAttribute('data-basket-days')) === 30 ? 30 : 7
    });
    write(rows);
    openPanel();
  }

  function buyLineFrom(id, type) {
    var account = type === 'tr' || type === 'nt' ? type : '';
    if (!account) return null;
    return {
      id: /^\d+$/.test(String(id)) ? Number(id) : id,
      type: account,
      buy: true
    };
  }

  function addOrReplace(id, type, days, opts) {
    var line = (opts && opts.buy) ? buyLineFrom(id, type) : lineFrom(id, type, days);
    if (!line) return { ok: false, message: (opts && opts.buy) ? 'Pick Non-Trophy or Trophy.' : 'Pick an account type and a duration.' };
    var rows = read();
    var index = -1;
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].id) === String(line.id)) { index = i; break; }
    }
    if (index === -1 && rows.length >= 8) {
      notice = 'Your basket is full (8 games). Remove one to add this game.';
      openPanel();
      return { ok: false, full: true, message: notice };
    }
    if (index === -1) rows.push(line);
    else rows[index] = line;
    write(rows);
    openPanel();
    return { ok: true, replaced: index !== -1 };
  }

  window.phBasket = { read: read, addOrReplace: addOrReplace, open: openPanel };
  try {
    if (panel && new URLSearchParams(window.location.search).get('basket') === '1') openPanel();
  } catch (e) {}

  document.addEventListener('click', function (e) {
    var add = e.target.closest && e.target.closest('.basket-add');
    if (add) {
      e.preventDefault();
      e.stopPropagation();
      addFrom(add);
    }
  }, true);

  var toggle = document.getElementById('navBasketToggle');
  if (toggle) toggle.addEventListener('click', function () {
    if (panel.hidden) openPanel(); else closePanel();
  });
  var close = document.getElementById('basketClose');
  if (close) close.addEventListener('click', closePanel);
  var scrim = document.getElementById('basketScrim');
  if (scrim) scrim.addEventListener('click', function () { closePanel(); closeVoucher(); });

  linesEl.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-act]');
    if (!btn) return;
    if (btn.getAttribute('data-act') === 'choose-free') {
      openFree();
      return;
    }
    var card = btn.closest('.basket-line');
    var index = card ? Number(card.getAttribute('data-i')) : -1;
    var rows = read();
    var row = rows[index];
    if (!row) return;
    if (btn.getAttribute('data-act') === 'remove') rows.splice(index, 1);
    if (btn.getAttribute('data-act') === 'type' && !row.free) {
      var nextType = btn.getAttribute('data-type');
      if (!(row.buy && nextType === 'ps4')) row.type = nextType;
    }
    if (btn.getAttribute('data-act') === 'days' && !row.free && !row.buy) row.days = Number(btn.getAttribute('data-days'));
    if (btn.getAttribute('data-act') === 'upgrade' && row.free) { row.upgrade = true; row.type = 'tr'; row.days = 7; }
    if (btn.getAttribute('data-act') === 'unupgrade' && row.free) { row.upgrade = false; row.type = 'nt'; row.days = 7; }
    write(rows);
    refresh();
  });

  var freeSeq = 0;
  var freeCache = [];
  var sessionFreeId = null;
  var sessionFreeType = 'nt';
  var freeLastFocus = null;
  var freeOffer = { upgrade_rent: 50, deposit: 100, upgrade_enabled: true };

  function lockFree(on) {
    if (document.body && document.body.classList) document.body.classList.toggle('free-lock', !!on);
  }
  function freeNodes() {
    var sheet = document.querySelector('#freeModal .free-sheet');
    if (!sheet || !sheet.querySelectorAll) return [];
    return Array.prototype.filter.call(sheet.querySelectorAll('button, input, a, textarea, select'), function (el) {
      if (!el || el.disabled) return false;
      return !(el.closest && el.closest('[hidden]'));
    });
  }
  function onFreeKey(e) {
    var modal = document.getElementById('freeModal');
    if (!modal || modal.hidden) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeFree();
      return;
    }
    if (e.key !== 'Tab') return;
    var nodes = freeNodes();
    if (!nodes.length) return;
    var first = nodes[0];
    var last = nodes[nodes.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }
  function selectedFreeGame() {
    if (sessionFreeId == null) return null;
    for (var i = 0; i < freeCache.length; i++) {
      if (String(freeCache[i].id) === String(sessionFreeId)) return freeCache[i];
    }
    return null;
  }
  function freeState(g) {
    var state = g && g.availability;
    if (state === 'both' || state === 'trophyOnly' || state === 'ntOnly' || state === 'none') return state;
    return g && g.trophy ? 'both' : 'ntOnly';
  }
  function upgradeOn() {
    return freeOffer.upgrade_enabled !== false && Number(freeOffer.upgrade_rent) > 0;
  }
  function ntOpen(g) {
    var state = freeState(g);
    return state === 'both' || state === 'ntOnly';
  }
  function trOpen(g) {
    return upgradeOn() && (freeState(g) === 'both' || freeState(g) === 'trophyOnly');
  }
  function pesoAmount(n) { return '₱' + money(n); }
  function paintFreeConfirm() {
    var btn = document.getElementById('freeConfirm');
    var box = document.getElementById('freeSlot');
    var label = document.getElementById('freeSlotLabel');
    var slots = document.getElementById('freeSlots');
    var note = document.getElementById('freeSlotNote');
    var game = selectedFreeGame();
    if (!game || freeState(game) === 'none') {
      if (btn) {
        btn.disabled = true;
        btn.textContent = 'Add a free game';
      }
      if (box) box.hidden = true;
      return;
    }
    if (sessionFreeType === 'tr' && !trOpen(game)) sessionFreeType = ntOpen(game) ? 'nt' : 'tr';
    if (sessionFreeType !== 'tr' && !ntOpen(game)) sessionFreeType = 'tr';
    var trophy = sessionFreeType === 'tr' && trOpen(game);
    var title = game.title || 'game';
    if (label) label.textContent = 'Account type for ' + title;
    if (slots) {
      var ntTag = ntOpen(game) ? '' : '<span class="tag tag-full">Full</span>';
      var trTag = trOpen(game)
        ? (trophy ? '<span class="tag tag-ok">Available</span>' : '')
        : '<span class="tag tag-full">Full</span>';
      slots.innerHTML =
        '<button type="button" class="basket-seg is-nt' + (trophy ? '' : ' on') + (ntOpen(game) ? '' : ' is-off') + '" data-type="nt"' + (ntOpen(game) ? '' : ' disabled') + '>Non-Trophy ' + ntTag + '</button>' +
        '<button type="button" class="basket-seg is-tr' + (trophy ? ' on' : '') + (trOpen(game) ? '' : ' is-off') + '" data-type="tr"' + (trOpen(game) ? '' : ' disabled') + '>Trophy ' + trTag + '</button>';
    }
    if (note) {
      var help = '';
      if (freeState(game) === 'trophyOnly' && trophy) {
        help = 'Non-Trophy is full on this title, so Trophy is selected for you. That\'s a ' +
          pesoAmount(freeOffer.upgrade_rent) + ' upgrade plus a ' + pesoAmount(freeOffer.deposit) +
          ' refundable deposit. Not offered as PS4 Primary.';
      } else if (trophy) {
        help = 'That\'s a ' + pesoAmount(freeOffer.upgrade_rent) + ' upgrade plus a ' +
          pesoAmount(freeOffer.deposit) + ' refundable deposit. Not offered as PS4 Primary.';
      } else if (!trOpen(game)) {
        help = 'Trophy is full on this title, so Non-Trophy stays free.';
      }
      note.hidden = !help;
      note.textContent = help;
    }
    if (box) box.hidden = false;
    if (!btn) return;
    btn.disabled = false;
    btn.textContent = trophy
      ? ('Add ' + title + ' as Trophy · +' + pesoAmount(freeOffer.upgrade_rent))
      : ('Add ' + title + ' free');
  }
  function freeFocal(n) {
    var v = Number(n);
    if (!isFinite(v)) return 50;
    return Math.max(0, Math.min(100, v));
  }
  function freeArt(g, bar) {
    var src = String((g && g.cover) || '');
    var img = src
      ? '<img src="' + escapeHtml(src) + '" alt="" width="480" height="720" loading="lazy" decoding="async" style="object-position:' + freeFocal(g.fx) + '% ' + freeFocal(g.fy) + '%">'
      : '';
    return '<span class="free-art">' + img +
      '<span class="free-ph">No cover</span>' +
      (bar || '') +
      '<span class="free-check" aria-hidden="true">✓</span></span>';
  }
  function freeCard(g) {
    var state = freeState(g);
    var booked = state === 'none';
    var on = !booked && sessionFreeId != null && String(sessionFreeId) === String(g.id);
    var tier = '<span class="free-tier">' + escapeHtml(g.tier || 'Regular') + '</span>';
    var badge = state === 'trophyOnly' ? '<span class="badge-tr">Available in Trophy</span>' : '';
    var meta = badge ? '<span class="meta-row">' + tier + badge + '</span>' : tier;
    var join = booked
      ? '<a class="join-line" href="' + escapeHtml(g.href || '#') + '">Join the line</a>'
      : '';
    var cls = 'free-pick' + (on ? ' is-selected' : '') + (booked ? ' is-booked' : '');
    var inner = freeArt(g, booked ? '<span class="booked-bar">Fully booked</span>' : '') +
      '<span class="free-name">' + escapeHtml(g.title) + '</span>' + meta + join;
    if (booked) {
      return '<div class="' + cls + '" data-id="' + escapeHtml(g.id) + '" data-availability="none">' + inner + '</div>';
    }
    return '<button type="button" class="' + cls + '" data-id="' + escapeHtml(g.id) + '" data-availability="' +
      escapeHtml(state) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + inner + '</button>';
  }
  function paintFree() {
    var list = document.getElementById('freeList');
    if (!list) return;
    var input = document.getElementById('freeSearch');
    var query = String((input && input.value) || '').trim().toLowerCase();
    var games = freeCache.filter(function (g) {
      return !query || String(g.title || '').toLowerCase().indexOf(query) !== -1;
    });
    if (!games.length) {
      list.innerHTML = '<p class="basket-empty">' + (query ? 'No game matches that search.' : 'No regular game is free to add right now.') + '</p>';
      paintFreeConfirm();
      return;
    }
    list.innerHTML = games.map(freeCard).join('');
    paintFreeConfirm();
  }
  function openFree() {
    var modal = document.getElementById('freeModal');
    if (!modal) return;
    sessionFreeId = null;
    sessionFreeType = 'nt';
    freeCache = [];
    paintFreeConfirm();
    var search = document.getElementById('freeSearch');
    if (search) search.value = '';
    freeLastFocus = document.activeElement;
    modal.hidden = false;
    lockFree(true);
    document.addEventListener('keydown', onFreeKey);
    var list = document.getElementById('freeList');
    if (list) list.innerHTML = '<p class="basket-empty">Loading games…</p>';
    if (search && search.focus) search.focus();
    loadFree();
  }
  function closeFree() {
    var modal = document.getElementById('freeModal');
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    lockFree(false);
    document.removeEventListener('keydown', onFreeKey);
    var back = freeLastFocus;
    freeLastFocus = null;
    if (back && back.focus && document.contains && document.contains(back)) back.focus();
  }
  function loadFree() {
    var list = document.getElementById('freeList');
    if (!list) return;
    var exclude = read().map(function (row) { return row.id; }).join(',');
    var seq = ++freeSeq;
    fetch('/api/basket/free-games?exclude=' + encodeURIComponent(exclude))
      .then(function (res) { return res.json(); })
      .then(function (data) {
        if (seq !== freeSeq) return;
        freeCache = (data && data.games) || [];
        if (data && isFinite(Number(data.upgrade_rent))) freeOffer.upgrade_rent = Number(data.upgrade_rent);
        if (data && isFinite(Number(data.deposit))) freeOffer.deposit = Number(data.deposit);
        if (data && data.upgrade_enabled != null) freeOffer.upgrade_enabled = !!data.upgrade_enabled;
        paintFree();
      })
      .catch(function () {
        if (seq !== freeSeq) return;
        list.innerHTML = '<p class="basket-empty">The free-game list could not be loaded.</p>';
      });
  }
  var freeModal = document.getElementById('freeModal');
  if (freeModal) freeModal.addEventListener('click', function (e) {
    if (e.target === freeModal) closeFree();
  });
  var freeClose = document.getElementById('freeClose');
  if (freeClose) freeClose.addEventListener('click', closeFree);
  var freeSearch = document.getElementById('freeSearch');
  if (freeSearch) freeSearch.addEventListener('input', paintFree);
  var freeList = document.getElementById('freeList');
  if (freeList) {
    freeList.addEventListener('error', function (e) {
      var img = e.target;
      if (img && img.tagName === 'IMG') img.remove();
    }, true);
    freeList.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('.join-line')) return;
      var btn = e.target.closest && e.target.closest('.free-pick');
      if (!btn || btn.classList.contains('is-booked') || btn.getAttribute('data-availability') === 'none') return;
      var id = btn.getAttribute('data-id');
      if (read().some(function (row) { return String(row.id) === String(id); })) return;
      sessionFreeId = id;
      var picked = selectedFreeGame();
      sessionFreeType = picked && freeState(picked) === 'trophyOnly' ? 'tr' : 'nt';
      var picks = freeList.querySelectorAll('.free-pick');
      for (var i = 0; i < picks.length; i++) {
        var on = picks[i] === btn;
        picks[i].classList.toggle('is-selected', on);
        if (picks[i].getAttribute('aria-pressed') != null) picks[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      paintFreeConfirm();
    });
  }
  var freeSlots = document.getElementById('freeSlots');
  if (freeSlots) freeSlots.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('[data-type]');
    if (!btn || btn.disabled) return;
    var next = btn.getAttribute('data-type');
    var game = selectedFreeGame();
    if (!game) return;
    if (next === 'tr' && !trOpen(game)) return;
    if (next === 'nt' && !ntOpen(game)) return;
    sessionFreeType = next === 'tr' ? 'tr' : 'nt';
    paintFreeConfirm();
  });
  function confirmFree() {
    var game = selectedFreeGame();
    if (sessionFreeId == null || !game || freeState(game) === 'none') return;
    var id = sessionFreeId;
    var trophy = sessionFreeType === 'tr' && trOpen(game);
    if (!trophy && !ntOpen(game)) return;
    var rows = read();
    if (!rows.some(function (row) { return String(row.id) === String(id); })) {
      rows.push({
        id: /^\d+$/.test(String(id)) ? Number(id) : id,
        type: trophy ? 'tr' : 'nt',
        days: 7,
        free: true,
        upgrade: trophy
      });
      write(rows);
    }
    closeFree();
    refresh();
  }
  var freeConfirm = document.getElementById('freeConfirm');
  if (freeConfirm) freeConfirm.addEventListener('click', confirmFree);

  function checkoutNameInput() {
    return document.getElementById('checkoutFbName');
  }
  function checkoutName() {
    var input = checkoutNameInput();
    return input ? input.value.trim() : '';
  }
  function suggestCheckoutName() {
    var input = checkoutNameInput();
    if (!input || input.value.trim()) return;
    var ids = ['orderFbName', 'buyFbName', 'reserveFbName', 'udBuyFbName'];
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      if (el && el.value.trim().length >= 2) {
        input.value = el.value.trim();
        return;
      }
    }
  }
  function showCheckoutNameError(text) {
    var err = document.getElementById('checkoutNameErr');
    var input = checkoutNameInput();
    if (err) {
      err.hidden = !text;
      err.textContent = text || '';
    }
    if (input) input.setAttribute('aria-invalid', text ? 'true' : 'false');
    if (text) {
      if (input) input.focus();
      scrollIntoSheet(input);
      scrollIntoSheet(err);
    }
  }
  function openVoucher() {
    var modal = document.getElementById('voucherModal');
    if (!modal) return;
    suggestCheckoutName();
    modal.hidden = false;
    paintVoucher(quote);
  }
  function closeVoucher() {
    var modal = document.getElementById('voucherModal');
    if (modal) modal.hidden = true;
  }
  function paintVoucher(data, attempted) {
    var sum = document.getElementById('voucherSummary');
    var games = document.getElementById('voucherGames');
    var sub = document.getElementById('voucherSub');
    var lines = (data && data.lines) || [];
    var n = lines.length;
    if (sub) sub.textContent = n + (n === 1 ? ' game' : ' games') + ' · a voucher is optional';
    paintKicker('checkoutKicker', data && data.kicker);
    paintCheckoutVoucher(data, attempted);
    if (games) {
      games.innerHTML = lines.map(function (line) {
        var chip = line.account_type === 'tr' ? 'is-tr' : line.account_type === 'ps4' ? 'is-ps4' : 'is-nt';
        var cover = line.cover
          ? '<img class="vg-cover" src="' + String(line.cover).replace(/"/g, '') + '" alt="">'
          : '<span class="vg-ph" aria-hidden="true"></span>';
        var dep = line.upgrade_applied
          ? '<div class="vg-dep">' + escapeHtml(line.upgrade_applied) + '</div>'
          : '';
        var tier = line.tier_name ? '<div class="vg-tier">' + escapeHtml(line.tier_name) + '</div>' : '';
        return '<article class="vg-line">' + cover + '<div><div class="vg-top"><b>' + escapeHtml(line.game_title || 'Game') + '</b><span>' + priceHtml(line) + '</span></div>' +
          '<div class="badges">' + badgeHtml(line) + '</div>' +
          tier +
          '<div class="vg-chips"><span class="vg-chip ' + chip + '">' + escapeHtml([line.type_name, line.plan].filter(Boolean).join(' · ')) + '</span></div>' +
          dep + '</div></article>';
      }).join('');
    }
    if (!sum) return;
    var labels = (data && data.labels) || {};
    var deposit = Number(data && data.deposit) || 0;
    var note = (data && data.checkout_note) || '';
    if (deposit > 0 && /no deposit/i.test(note)) note = '';
    var depositRow = deposit > 0
      ? '<div class="voucher-sum-row"><span>₱' + (labels.deposit || money(deposit)) + ' deposit (refundable)</span><span>₱' + (labels.deposit || '0') + '</span></div>'
      : '';
    sum.innerHTML =
      '<div class="voucher-sum-row"><span>' + ((data && data.has_buy) ? 'Subtotal' : 'Rent') + '</span><span>₱' + (labels.subtotal || '0') + '</span></div>' +
      depositRow +
      (note ? '<p class="voucher-note">' + escapeHtml(note) + '</p>' : '') +
      '<div class="voucher-sum-row voucher-sum-total"><span>Total to send</span><b>₱' + (labels.total || '0') + '</b></div>';
  }

  var checkout = document.getElementById('basketCheckout');
  if (checkout) checkout.addEventListener('click', function () {
    refresh().then(openVoucher);
  });
  function clearVoucher() {
    writeCode('');
    var a = document.getElementById('basketVoucherInput');
    var b = document.getElementById('voucherCode');
    if (a) a.value = '';
    if (b) b.value = '';
    refresh();
  }
  function wireVoucher(linkId, inputId, applyId, cancelId, removeId) {
    var link = document.getElementById(linkId);
    var input = document.getElementById(inputId);
    var apply = document.getElementById(applyId);
    var cancel = document.getElementById(cancelId);
    var remove = document.getElementById(removeId);
    if (link) link.addEventListener('click', function () {
      setMode(link.parentNode.id, 'open');
      if (input) input.focus();
      setApplyEnabled(input, apply);
    });
    if (input) {
      input.addEventListener('input', function () { setApplyEnabled(input, apply); });
      input.addEventListener('keyup', function () { setApplyEnabled(input, apply); });
      input.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        applyBasketCode(input.value);
      });
    }
    if (apply) apply.addEventListener('click', function () { applyBasketCode(input && input.value); });
    if (cancel) cancel.addEventListener('click', function () {
      if (input) input.value = '';
      var err = link && link.parentNode.querySelector('.bv-err');
      if (err) { err.hidden = true; err.textContent = ''; }
      setMode(link.parentNode.id, 'link');
    });
    if (remove) remove.addEventListener('click', clearVoucher);
  }
  wireVoucher('basketVoucherLink', 'basketVoucherInput', 'basketVoucherApply', 'basketVoucherCancel', 'basketVoucherRemove');
  wireVoucher('checkoutVoucherLink', 'voucherCode', 'voucherApply', 'checkoutVoucherCancel', 'checkoutVoucherRemove');

  function pay(withCode) {
    var name = checkoutName();
    if (name.length < 2) {
      showCheckoutNameError('Enter your Facebook / Messenger name.');
      return;
    }
    showCheckoutNameError('');
    if (go) go.disabled = true;
    var body = payload(withCode && quote && quote.code ? quote.code : '');
    body.fb_name = name;
    fetch('/api/basket/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (res) { return res.json().then(function (data) { return { ok: res.ok, data: data }; }); })
      .then(function (res) {
        var data = res.data || {};
        if (!res.ok && data.error === 'name') {
          showCheckoutNameError(data.message || 'Enter your Facebook / Messenger name.');
          return;
        }
        if (res.ok && data.ref && typeof window.checkoutShowPay === 'function') {
          write([]);
          writeCode('');
          closeVoucher();
          closePanel();
          try {
            window.checkoutShowPay(data);
          } catch (e) {
            if (data.href) window.location.href = data.href;
          }
          return;
        }
        if (data && data.href) {
          write([]);
          writeCode('');
          window.location.href = data.href;
          return;
        }
        paintVoucher(data, 'err');
      }).catch(function () { paintVoucher(quote, 'err'); })
      .then(function () { if (go) go.disabled = false; });
  }
  var go = document.getElementById('voucherContinue');
  if (go) go.addEventListener('click', function () { pay(!!(quote && quote.code)); });
  var vx = document.getElementById('voucherClose');
  if (vx) vx.addEventListener('click', closeVoucher);

  var nameInput = checkoutNameInput();
  if (nameInput) {
    nameInput.addEventListener('focus', function () { scrollIntoSheet(nameInput); });
    nameInput.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (go) go.click();
    });
  }
  bindSheetToViewport(document.querySelector('.voucher-sheet'));

  paintAdded();
  paintCount();
})();
