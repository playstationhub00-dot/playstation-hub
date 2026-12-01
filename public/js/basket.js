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
  function write(rows) {
    localStorage.setItem(KEY, JSON.stringify(rows));
    paintAdded();
    paintCount();
  }
  function money(n) {
    var cents = Math.round((Number(n) || 0) * 100);
    var whole = Math.trunc(cents / 100);
    var frac = Math.abs(cents % 100);
    var body = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return frac ? body + '.' + String(frac).padStart(2, '0') : body;
  }
  function peso(label) { return '₱' + (label == null ? '0' : label); }

  function paintCount() {
    var n = read().length;
    var badge = document.getElementById('navBasketCount');
    if (badge) {
      badge.textContent = String(n);
      badge.hidden = n < 1;
    }
    var line = document.getElementById('basketCountLine');
    if (line) line.textContent = n + (n === 1 ? ' game' : ' games') + ' · mix Weekly and Monthly as you like';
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
        game_id: row.id, game_title: 'Game', account_type: row.type, days: row.days, price: null, offered: [row.type]
      };
      var cover = line.cover
        ? '<img class="basket-cover" src="' + String(line.cover).replace(/"/g, '') + '" alt="">'
        : '<div class="basket-cover ph">No cover</div>';
      var price = line.price == null ? '…' : ('₱' + money(line.price));
      var title = line.game_title || 'Game';
      return '<article class="basket-line" data-i="' + index + '">' +
        cover +
        '<div class="basket-main">' +
          '<div class="basket-title-row"><h3>' + escapeHtml(title) + '</h3>' +
          '<div class="basket-price">' + price + '</div></div>' +
          '<div class="basket-meta">' +
            '<div class="basket-segs">' + typeButtons(line) + '</div>' +
            '<div class="basket-plan" role="group" aria-label="Weekly or Monthly">' +
              '<button type="button" class="basket-plan-btn' + (Number(line.days) === 7 ? ' on' : '') + '" data-act="days" data-days="7">Weekly</button>' +
              '<button type="button" class="basket-plan-btn' + (Number(line.days) === 30 ? ' on' : '') + '" data-act="days" data-days="30">Monthly</button>' +
            '</div>' +
          '</div></div>' +
        '<button type="button" class="basket-remove" data-act="remove" aria-label="Remove ' + escapeHtml(title) + '">×</button></article>';
    }).join('');
    var labels = (data && data.labels) || {};
    document.getElementById('basketSubtotal').textContent = peso(labels.subtotal || '0');
    document.getElementById('basketDeposit').textContent = peso(labels.deposit || '0');
    document.getElementById('basketTotal').textContent = peso(labels.total || '0');
    var off = document.getElementById('basketDiscountRow');
    if (off) {
      var showOff = !!(data && data.code && Number(data.discount) > 0);
      off.hidden = !showOff;
      if (showOff) {
        var lab = document.getElementById('basketDiscountLabel');
        var amt = document.getElementById('basketDiscount');
        if (lab) lab.textContent = data.code + ' (−' + (data.pct || 0) + '%)';
        if (amt) amt.textContent = '−₱' + (labels.discount || money(data.discount));
      }
    }
    var note = document.getElementById('basketDepositNote');
    if (note) {
      note.textContent = (data && data.deposit) > 0
        ? 'A refundable deposit applies to each Trophy or PS4 Primary line. Each game is priced on its own. No bundle discount.'
        : 'Each game is priced on its own. No bundle discount.';
    }
    var err = document.getElementById('basketLiveErr');
    if (data && data.ok === false) {
      if (!err) {
        err = document.createElement('p');
        err.id = 'basketLiveErr';
        err.className = 'basket-err';
        linesEl.parentNode.insertBefore(err, foot);
      }
      err.textContent = data.message || 'Check the basket and try again.';
    } else if (err) err.textContent = '';
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function payload(code) {
    return {
      lines: read().map(function (row) {
        return { game_id: row.id, account_type: row.type, days: Number(row.days) === 30 ? 30 : 7 };
      }),
      code: code == null ? readCode() : code,
      fb_name: localStorage.getItem('ph-buyer') || ''
    };
  }

  function voucherEls() {
    return {
      input: document.getElementById('basketVoucherInput'),
      btn: document.getElementById('basketVoucherApply'),
      err: document.getElementById('basketVoucherErr'),
      ok: document.getElementById('basketVoucherOk')
    };
  }

  function setBasketApplyEnabled() {
    var el = voucherEls();
    if (!el.btn || el.btn.classList.contains('is-remove')) return;
    var has = !!(el.input && el.input.value.trim());
    el.btn.disabled = !has;
  }

  function paintBasketVoucher(data, attempted) {
    var el = voucherEls();
    if (!el.input || !el.btn) return;
    var code = data && data.ok && data.code ? data.code : '';
    var failed = !!(attempted && (!data || data.ok === false));
    if (el.err) {
      el.err.hidden = !failed;
      el.err.textContent = failed ? ((data && (data.message || data.detail)) || 'Code not valid') : '';
    }
    if (el.ok) {
      el.ok.hidden = !code;
      el.ok.textContent = code ? (data.pct ? (data.pct + '% off applied.') : 'Applied.') : '';
    }
    if (code) {
      el.input.value = code;
      el.btn.textContent = 'Remove';
      el.btn.classList.add('is-remove');
      el.btn.disabled = false;
    } else if (!failed) {
      if (document.activeElement !== el.input) el.input.value = '';
      el.btn.textContent = 'Apply';
      el.btn.classList.remove('is-remove');
      setBasketApplyEnabled();
    } else {
      el.input.value = attempted;
      el.btn.textContent = 'Apply';
      el.btn.classList.remove('is-remove');
      setBasketApplyEnabled();
    }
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
        return;
      }
      quote = data;
      if (data.ok && data.code) writeCode(data.code);
      render(data);
      paintBasketVoucher(data);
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
      } else if (!(quote && quote.ok && quote.code)) {
        render(Object.assign({}, data || {}, { ok: true, code: '', discount: 0 }));
        paintBasketVoucher(data || { ok: false, message: 'Code not valid' }, code);
      } else {
        paintBasketVoucher(data || { ok: false, message: 'Code not valid' }, code);
      }
    }).catch(function () {
      paintBasketVoucher({ ok: false, message: 'Couldn\'t check that code. Try again.' }, code);
    });
  }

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
    if (btn.getAttribute('data-act') === 'type') row.type = btn.getAttribute('data-type');
    if (btn.getAttribute('data-act') === 'days') row.days = Number(btn.getAttribute('data-days'));
    write(rows);
    refresh();
  });

  function openVoucher() {
    var modal = document.getElementById('voucherModal');
    if (!modal) return;
    modal.hidden = false;
    paintVoucher(quote, quote && quote.code ? 'ok' : '');
  }
  function closeVoucher() {
    var modal = document.getElementById('voucherModal');
    if (modal) modal.hidden = true;
  }
  function paintVoucher(data, state) {
    var ok = document.getElementById('voucherOk');
    var err = document.getElementById('voucherErr');
    var sum = document.getElementById('voucherSummary');
    var games = document.getElementById('voucherGames');
    var sub = document.getElementById('voucherSub');
    var sheet = document.getElementById('voucherModal');
    var applyBtn = sheet ? sheet.querySelector('.voucher-apply') : null;
    var input = sheet ? sheet.querySelector('#voucherCode') : null;
    var lines = (data && data.lines) || [];
    var n = lines.length;
    if (sub) sub.textContent = n + (n === 1 ? ' game' : ' games') + ' · a voucher is optional';
    if (applyBtn) {
      var on = state === 'ok' && !!(data && data.code);
      applyBtn.textContent = on ? 'Remove' : 'Apply';
      applyBtn.classList.toggle('is-remove', on);
    }
    if (input && state === 'ok' && data && data.code) input.value = data.code;
    if (ok) {
      ok.hidden = state !== 'ok';
      if (state === 'ok' && data) {
        var note = data.note || 'The deposit is not discounted.';
        var prefix = (data.code || '') + ' applied.';
        if (note.indexOf(prefix) === 0) note = note.slice(prefix.length).trim();
        ok.innerHTML = '<b>' + escapeHtml(data.code || 'Code') + ' applied</b><span>' + escapeHtml(note) + '</span>';
      }
    }
    if (err) {
      err.hidden = state !== 'err';
      var title = err.querySelector('b');
      var detail = err.querySelector('span');
      if (title) title.textContent = (data && data.message && data.message !== 'Code not valid') ? data.message : 'Code not valid';
      if (detail) detail.textContent = 'Check the code and try again. You can still continue to payment without a voucher.';
    }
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
      '<div class="voucher-sum-row"><span>Rental subtotal</span><span>₱' + (labels.subtotal || '0') + '</span></div>' +
      (data && data.discount ? '<div class="voucher-sum-row voucher-off"><span><span class="voucher-code-chip">' + escapeHtml(data.code || '') + '</span></span><span>−₱' + labels.discount + '</span></div>' : '') +
      '<div class="voucher-sum-row"><span>Refundable deposit</span><span>₱' + (labels.deposit || '0') + '</span></div>' +
      '<p class="voucher-note">' + escapeHtml(note) + '</p>' +
      '<div class="voucher-sum-row voucher-sum-total"><span>Total to send</span><b>₱' + (labels.total || '0') + '</b></div>';
  }

  var checkout = document.getElementById('basketCheckout');
  if (checkout) checkout.addEventListener('click', function () {
    refresh().then(openVoucher);
  });
  var voucherForm = document.getElementById('voucherForm');
  if (voucherForm) voucherForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var sheet = document.getElementById('voucherModal');
    var input = sheet ? sheet.querySelector('#voucherCode') : null;
    var applyBtn = sheet ? sheet.querySelector('.voucher-apply') : null;
    if (applyBtn && applyBtn.classList.contains('is-remove')) {
      writeCode('');
      if (input) input.value = '';
      refresh().then(function () { paintVoucher(quote, ''); paintBasketVoucher(quote); });
      return;
    }
    var code = (input && input.value || '').trim();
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
        paintVoucher(data, 'ok');
      } else {
        paintVoucher(data || quote, 'err');
      }
    }).catch(function () { paintVoucher(quote, 'err'); });
  });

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
  var basketInput = document.getElementById('basketVoucherInput');
  var basketApply = document.getElementById('basketVoucherApply');
  if (basketInput) {
    basketInput.addEventListener('input', setBasketApplyEnabled);
    basketInput.addEventListener('keyup', setBasketApplyEnabled);
    basketInput.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (basketApply && basketApply.classList.contains('is-remove')) return;
      applyBasketCode(basketInput.value);
    });
  }
  if (basketApply) basketApply.addEventListener('click', function () {
    if (basketApply.classList.contains('is-remove')) {
      writeCode('');
      if (basketInput) basketInput.value = '';
      refresh();
      return;
    }
    applyBasketCode(basketInput && basketInput.value);
  });
  var go = document.getElementById('voucherContinue');
  if (go) go.addEventListener('click', function () { pay(!!(quote && quote.code)); });
  var vx = document.getElementById('voucherClose');
  if (vx) vx.addEventListener('click', closeVoucher);

  paintAdded();
  paintCount();
})();
