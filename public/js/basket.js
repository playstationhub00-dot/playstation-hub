(function () {
  var KEY = 'ph-basket';
  var CODE_KEY = 'ph-voucher';
  var linesEl = document.getElementById('basketLines');
  var panel = document.getElementById('basketPanel');
  if (!linesEl || !panel) return;

  var quote = null;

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
      return Array.isArray(raw) ? raw.filter(function (row) {
        return row && row.id != null && (row.type === 'nt' || row.type === 'tr' || row.type === 'ps4');
      }).slice(0, 8) : [];
    } catch (e) { return []; }
  }
  var notice = '';

  function write(rows) {
    notice = '';
    localStorage.setItem(KEY, JSON.stringify(rows));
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
    if (!n) return '0 games · mix Weekly and Monthly as you like';
    var buys = rows.filter(function (row) { return row && row.buy; }).length;
    if (buys && buys < n) return head + ' · rent and Permanent';
    if (buys) return head + ' · Permanent';
    return head + ' · mix Weekly and Monthly as you like';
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
    if (line) line.textContent = basketHeadline(rows);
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

  function render(data) {
    var rows = read();
    var foot = document.getElementById('basketFoot');
    if (!rows.length) {
      linesEl.innerHTML = '<p class="basket-empty">Your basket is empty. Add a game that still has a free slot.</p>';
      if (foot) foot.hidden = true;
      return;
    }
    if (foot) foot.hidden = false;
    var byId = {};
    ((data && data.lines) || []).forEach(function (line) { byId[String(line.game_id)] = line; });
    linesEl.innerHTML = rows.map(function (row, index) {
      var line = byId[String(row.id)] || {
        game_id: row.id, game_title: 'Game', account_type: row.type,
        days: row.buy ? null : row.days, is_buy: !!row.buy, price: null,
        plan: row.buy ? 'Permanent' : '',
        offered: row.buy ? (row.type === 'tr' ? ['nt', 'tr'] : ['nt', 'tr']) : [row.type]
      };
      if (row.buy) line.is_buy = true;
      var cover = line.cover
        ? '<img class="basket-cover" src="' + String(line.cover).replace(/"/g, '') + '" alt="">'
        : '<div class="basket-cover ph">No cover</div>';
      var price = line.price == null ? '…' : ('₱' + money(line.price));
      var title = line.game_title || 'Game';
      var plan = line.is_buy
        ? '<div class="basket-plan" role="group" aria-label="Permanent"><span class="basket-plan-btn on">Permanent</span></div>'
        : '<div class="basket-plan" role="group" aria-label="Weekly or Monthly">' +
            '<button type="button" class="basket-plan-btn' + (Number(line.days) === 7 ? ' on' : '') + '" data-act="days" data-days="7">Weekly</button>' +
            '<button type="button" class="basket-plan-btn' + (Number(line.days) === 30 ? ' on' : '') + '" data-act="days" data-days="30">Monthly</button>' +
          '</div>';
      return '<article class="basket-line" data-i="' + index + '">' +
        cover +
        '<div class="basket-main">' +
          '<div class="basket-title-row"><h3>' + escapeHtml(title) + '</h3>' +
          '<div class="basket-price">' + price + '</div></div>' +
          '<div class="basket-meta">' +
            '<div class="basket-segs">' + typeButtons(line) + '</div>' +
            plan +
          '</div></div>' +
        '<button type="button" class="basket-remove" data-act="remove" aria-label="Remove ' + escapeHtml(title) + '">×</button></article>';
    }).join('');
    var labels = (data && data.labels) || {};
    var hasBuy = !!(data && data.has_buy) || rows.some(function (row) { return row && row.buy; });
    var subLabel = document.getElementById('basketSubtotalLabel');
    if (subLabel) subLabel.textContent = hasBuy ? 'Subtotal' : 'Rental subtotal';
    document.getElementById('basketSubtotal').textContent = peso(labels.subtotal || '0');
    document.getElementById('basketDeposit').textContent = peso(labels.deposit || '0');
    document.getElementById('basketTotal').textContent = peso(labels.total || '0');
    var note = document.getElementById('basketDepositNote');
    if (note) {
      var hasBuyNote = !!(data && data.has_buy) || read().some(function (row) { return row && row.buy; });
      note.textContent = (data && data.deposit) > 0
        ? ((hasBuyNote ? 'A refundable deposit applies to each Trophy or PS4 Primary rental. Buys have no deposit. ' : 'A refundable deposit applies to each Trophy or PS4 Primary line. ') + 'Each game is priced on its own. No bundle discount.')
        : 'Each game is priced on its own. No bundle discount.';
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
        return { game_id: row.id, account_type: row.type, days: Number(row.days) === 30 ? 30 : 7 };
      }),
      code: code == null ? readCode() : code,
      fb_name: localStorage.getItem('ph-buyer') || ''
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
    var card = btn.closest('.basket-line');
    var index = card ? Number(card.getAttribute('data-i')) : -1;
    var rows = read();
    var row = rows[index];
    if (!row) return;
    if (btn.getAttribute('data-act') === 'remove') rows.splice(index, 1);
    if (btn.getAttribute('data-act') === 'type') {
      var nextType = btn.getAttribute('data-type');
      if (!(row.buy && nextType === 'ps4')) row.type = nextType;
    }
    if (btn.getAttribute('data-act') === 'days' && !row.buy) row.days = Number(btn.getAttribute('data-days'));
    write(rows);
    refresh();
  });

  function openVoucher() {
    var modal = document.getElementById('voucherModal');
    if (!modal) return;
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
    paintCheckoutVoucher(data, attempted);
    if (games) {
      games.innerHTML = lines.map(function (line) {
        var chip = line.account_type === 'tr' ? 'is-tr' : line.account_type === 'ps4' ? 'is-ps4' : 'is-nt';
        var cover = line.cover
          ? '<img class="vg-cover" src="' + String(line.cover).replace(/"/g, '') + '" alt="">'
          : '<span class="vg-ph" aria-hidden="true"></span>';
        var dep = line.deposit > 0 ? '<div class="vg-dep">+ ₱' + money(line.deposit) + ' deposit</div>' : '';
        var tier = line.tier_name ? '<div class="vg-tier">' + escapeHtml(line.tier_name) + ' tier</div>' : '';
        return '<article class="vg-line">' + cover + '<div><div class="vg-top"><b>' + escapeHtml(line.game_title || 'Game') + '</b><span>₱' + money(line.price) + '</span></div>' +
          tier +
          '<div class="vg-chips"><span class="vg-chip ' + chip + '">' + escapeHtml(line.type_name || '') + '</span><span class="vg-chip">' + escapeHtml(line.plan || '') + '</span></div>' +
          dep + '</div></article>';
      }).join('');
    }
    if (!sum) return;
    var labels = (data && data.labels) || {};
    var deps = lines.filter(function (line) { return line.deposit > 0; });
    var each = deps.length ? money(deps[0].deposit) : (labels.deposit || '0');
    var note = '₱' + each + ' each on Trophy and PS4 Primary lines. Non-Trophy is ₱0.';
    if (deps.length) {
      note += ' This order has ' + deps.length + ' deposit' + (deps.length === 1 ? '' : 's') + ' (' + deps.map(function (line) { return line.game_title; }).join(', ') + ').';
    }
    sum.innerHTML =
      '<div class="voucher-sum-row"><span>' + ((data && data.has_buy) ? 'Subtotal' : 'Rental subtotal') + '</span><span>₱' + (labels.subtotal || '0') + '</span></div>' +
      '<div class="voucher-sum-row"><span>Refundable deposit</span><span>₱' + (labels.deposit || '0') + '</span></div>' +
      '<p class="voucher-note">' + escapeHtml(note) + '</p>' +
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
    var body = payload(withCode && quote && quote.code ? quote.code : '');
    fetch('/api/basket/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (res) { return res.json(); }).then(function (data) {
      if (data && data.href) {
        write([]);
        writeCode('');
        window.location.href = data.href;
        return;
      }
      paintVoucher(data, 'err');
    }).catch(function () { paintVoucher(quote, 'err'); });
  }
  var go = document.getElementById('voucherContinue');
  if (go) go.addEventListener('click', function () { pay(!!(quote && quote.code)); });
  var vx = document.getElementById('voucherClose');
  if (vx) vx.addEventListener('click', closeVoucher);

  paintAdded();
  paintCount();
})();
