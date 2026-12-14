(function () {
  if (window.__checkoutFlowBound) return;
  var root = document.getElementById('checkoutModal');
  if (!root) return;
  window.__checkoutFlowBound = true;
  var upcoming = root.dataset.upcoming === '1';
  var session = null;
  var tick = null;
  var payTick = null;
  var file = null;

  function msgUrl(extra) {
    var base = window.PSH_MESSENGER || 'http://m.me/PlaystationHub00';
    if (!extra) return base;
    var q = String(extra);
    if (q.charAt(0) === '?') q = q.slice(1);
    return base + '?' + q;
  }
  function $(id) { return document.getElementById(id); }
  function show(id, on) { var el = $(id); if (el) el.hidden = !on; }
  try {
    if (/FBAN|FBAV|FB_IAB|FB4A|FBIOS/i.test(navigator.userAgent || '')) {
      document.documentElement.classList.add('fb-iab');
    }
  } catch (e) {}
  function scrollIntoSheet(el) {
    if (!el || typeof el.scrollIntoView !== 'function') return;
    setTimeout(function () {
      try { el.scrollIntoView({ block: 'center', inline: 'nearest' }); }
      catch (errScroll) { try { el.scrollIntoView(true); } catch (e2) {} }
    }, 60);
  }
  function err(msg) {
    var el = $('ckErr');
    if (!el) return;
    el.hidden = !msg;
    el.textContent = msg || '';
    if (!msg) return;
    var sheet = root.querySelector('.ck-sheet');
    if (sheet) sheet.scrollTop = 0;
  }

  function hidePaySteps() {
    show('ckPayStep', false);
    show('ckDoneStep', false);
    clearInterval(payTick);
    if ($('ckTitle')) $('ckTitle').hidden = false;
    var sheet = root.querySelector('.ck-sheet');
    if (sheet) {
      sheet.classList.remove('ck-paying');
      sheet.setAttribute('aria-labelledby', 'ckTitle');
    }
  }

  function selection() {
    var radio = document.querySelector('input[name="rentalType"]:checked, input[name="rental_type"]:checked');
    var dur = document.querySelector('.gd-dur-btn.active');
    var code = '';
    var promo = document.getElementById('orderPromoCode');
    if (promo && promo.value) code = promo.value;
    var type = radio ? radio.value : 'nt';
    if (root.dataset.kind === 'buy') {
      var buyField = document.getElementById('buyOrderType') || document.getElementById('udBuyOrderType');
      if (buyField && buyField.value) type = buyField.value;
    }
    return {
      type: type,
      days: dur ? parseInt(dur.dataset.days, 10) : 30,
      code: code
    };
  }

  function money() {
    var s = selection();
    if (upcoming) {
      var priceEl = document.querySelector('#durGrid .gd-dur-btn.active .gd-dur-price');
      var rent = priceEl ? parseInt(String(priceEl.textContent).replace(/[^\d]/g, ''), 10) || 0 : 0;
      return { rent: rent, deposit: s.type === 'tr' ? 100 : 0 };
    }
    if (typeof chargedRent === 'function') {
      var rt = chargedRent(s.type, s.days);
      return { rent: rt.base - rt.discount, deposit: rt.deposit, was: rt.voucher ? rt.base + rt.deposit : 0, total: rt.total };
    }
    return { rent: 0, deposit: 0 };
  }

  function planLabel(kind, days) {
    if (kind === 'buy') return 'Permanent';
    return Number(days) === 7 ? 'Weekly' : 'Monthly';
  }

  function refRow(ref) {
    if (!ref) return '';
    return '<div class="ck-ref-row"><span>Reference</span><b>' + esc(ref) + '</b>' +
      '<button type="button" class="ck-copy" data-copy="' + esc(ref) + '">Copy</button></div>';
  }

  function summaryRows(kind, rentAmount, deposit, total) {
    var rentLabel = kind === 'buy' ? 'Buy permanent' : (kind === 'priority' ? 'Priority fee' : 'Rent');
    var html = '<div class="ck-lines"><span>' + rentLabel + '</span><span>₱' + rentAmount + '</span></div>';
    if (kind === 'rent' && deposit > 0) {
      html += '<div class="ck-lines"><span>₱' + deposit + ' deposit (refundable)</span><span>₱' + deposit + '</span></div>';
    }
    html += '<div class="ck-lines ck-total"><span>Total to send</span><span>₱' + total + '</span></div>';
    return html;
  }

  function paintSummary(kind) {
    var s = selection();
    var m = money();
    var typeName = s.type === 'tr' ? 'Trophy' : s.type === 'ps4' ? 'PS4 Primary' : 'Non-Trophy';
    var plan = planLabel(kind, s.days);
    var total = kind === 'priority' ? 100 : kind === 'line' ? 0 : (m.total != null ? m.total : m.rent + m.deposit);
    if (kind === 'buy') {
      total = parseInt(root.dataset[s.type === 'tr' ? 'buyTr' : 'buyNt'], 10) || 0;
    }
    var rentAmount = kind === 'priority' ? 100 : (kind === 'buy' ? total : m.rent);
    var cover = root.dataset.cover ? '<img src="' + root.dataset.cover + '" alt="">' : '';
    $('ckSummary').innerHTML =
      '<div class="ck-game">' + cover +
        '<div><b>' + esc(root.dataset.title) + '</b>' +
        '<div class="ck-plan">' + typeName + ' · ' + plan + '</div></div></div>' +
      summaryRows(kind, rentAmount, m.deposit, total);
    $('ckTitle').textContent = kind === 'line' ? 'Join the line' : 'Confirm reservation';
    return total;
  }

  function startClock(iso) {
    clearInterval(tick);
    var hold = $('ckHold');
    if (!iso) { hold.hidden = true; return; }
    hold.hidden = false;
    function frame() {
      var left = Math.max(0, Math.round((Date.parse(iso) - Date.now()) / 1000));
      var mm = String(Math.floor(left / 60)).padStart(2, '0');
      var ss = String(left % 60).padStart(2, '0');
      $('ckClock').textContent = mm + ':' + ss;
      if (left <= 0) {
        clearInterval(tick);
        expire();
      }
    }
    frame();
    tick = setInterval(frame, 1000);
  }

  function expire() {
    if (session) {
      fetch('/api/checkout/' + session.ref + '/release', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ k: session.k })
      }).catch(function () {});
    }
    closeLight();
    hidePaySteps();
    show('ckChoices', false); show('ckMethods', false); show('ckPayBox', false); show('ckNameWrap', false);
    $('ckDone').hidden = false;
    $('ckDone').innerHTML = '<h3>Hold expired</h3><p>The 15-minute hold ended, so this slot was released. You can start again from the game page if it is still open.</p><button type="button" class="ck-go" onclick="checkoutClose()">Start again</button>';
    $('ckTitle').textContent = 'Hold expired';
  }

  function customerName() {
    var line = $('ckLineName');
    if (line && $('ckLine') && !$('ckLine').hidden && line.value.trim()) return line.value.trim();
    var typed = ($('ckName') && $('ckName').value.trim()) || '';
    if (typed) return typed;
    var ids = ['reserveFbName', 'udBuyFbName', 'orderFbName', 'buyFbName'];
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      if (el && el.value.trim()) return el.value.trim();
    }
    return '';
  }

  function prefillName() {
    if (!$('ckName') || $('ckName').value.trim()) return;
    var name = customerName();
    if (name) $('ckName').value = name;
  }

  function focusLineName() {
    var field = $('ckLineName');
    if (!field) return;
    if (!field.value.trim()) {
      var ids = ['resFbNameAll', 'resFbName', 'resFbNameSoon'];
      for (var i = 0; i < ids.length; i++) {
        var el = document.getElementById(ids[i]);
        if (el && el.value.trim()) { field.value = el.value.trim(); break; }
      }
    }
    try { field.focus({ preventScroll: true }); }
    catch (errFocus) { try { field.focus(); } catch (e2) {} }
  }

  function typeNameOf(type) {
    return type === 'tr' ? 'Trophy' : type === 'ps4' ? 'PS4 Primary' : 'Non-Trophy';
  }

  function rentLater(type, days) {
    if (typeof PRICES === 'undefined' || !PRICES[type] || !PRICES[type][days]) return 0;
    var base = PRICES[type][days];
    var pct = typeof promoPctFor === 'function' ? promoPctFor(days) : 0;
    return pct > 0 ? base - Math.round(base * pct / 100) : base;
  }

  function freesText(type) {
    var n = (typeof NEXT_DAYS !== 'undefined' && NEXT_DAYS) ? NEXT_DAYS[type] : null;
    if (!(n > 0)) return '';
    return typeNameOf(type) + ' frees up in about ' + n + ' day' + (n === 1 ? '' : 's');
  }

  function lineCounts() {
    var sfx = typeof visibleLineSuffix === 'function' ? visibleLineSuffix() : '';
    var free = document.getElementById('lineFreePos' + sfx);
    var pri = document.getElementById('linePriPos' + sfx);
    var head = document.getElementById('lineHead' + sfx);
    function num(el) {
      var m = el && String(el.textContent).match(/\d+/);
      return m ? parseInt(m[0], 10) : 1;
    }
    var waiting = 0;
    if (head) {
      var w = String(head.textContent).match(/(\d+)\s+(?:person|people)/);
      if (w) waiting = parseInt(w[1], 10);
    }
    return { free: num(free), priority: num(pri), waiting: waiting };
  }

  function syncPageType(type) {
    var radio = document.querySelector('input[name="rentalType"][value="' + type + '"], input[name="rental_type"][value="' + type + '"]');
    if (radio) { radio.checked = true; if (typeof onTypeChange === 'function') onTypeChange(radio); }
  }

  function syncPageDays(days) {
    var btn = document.querySelector('.gd-dur-btn[data-days="' + days + '"]');
    if (btn && typeof onDurChange === 'function') onDurChange(btn);
  }

  function paintLine(kind) {
    var s = selection();
    var counts = lineCounts();
    var pos = kind === 'priority' ? counts.priority : counts.free;
    var later = rentLater(s.type, s.days);
    var soon = freesText(s.type);
    $('ckTitle').textContent = 'Join the line';
    if ($('ckLinePicks')) {
      $('ckLinePicks').innerHTML =
        '<button type="button" class="ck-line-pick' + (kind !== 'priority' ? ' on' : '') + '" data-kind="line" role="radio" aria-checked="' + (kind !== 'priority' ? 'true' : 'false') + '">' +
          '<b>Free · wait your turn</b><span>You\'d be #' + counts.free + '. We message you when it\'s yours.</span></button>' +
        '<button type="button" class="ck-line-pick' + (kind === 'priority' ? ' on' : '') + '" data-kind="priority" role="radio" aria-checked="' + (kind === 'priority' ? 'true' : 'false') + '">' +
          '<b>Priority · ₱100</b><span>Go first (#' + counts.priority + '). Taken off your rent.</span></button>';
      $('ckLinePicks').querySelectorAll('.ck-line-pick').forEach(function (btn) {
        btn.addEventListener('click', function () {
          root.dataset.kind = btn.dataset.kind;
          paintLine(btn.dataset.kind);
        });
      });
    }
    $('ckLineSub').textContent = kind === 'priority'
      ? '₱100 is taken off your rent later'
      : 'Free · wait your turn · nothing due today';
    $('ckLinePill').textContent = kind === 'priority'
      ? '₱100 is taken off your next rent'
      : 'Free line: no slot is held until it\'s your turn.';
    var cover = root.dataset.cover ? '<img src="' + esc(root.dataset.cover) + '" alt="">' : '';
    $('ckLineGame').innerHTML = cover + '<div><b>' + esc(root.dataset.title) + '</b><span>' +
      esc(typeNameOf(s.type)) + ' · ' + (Number(s.days) === 7 ? 'Weekly' : 'Monthly') + '</span></div>';
    var types = [{ v: 'tr', l: 'Trophy' }, { v: 'nt', l: 'Non-Trophy' }, { v: 'ps4', l: 'PS4 Primary' }]
      .filter(function (t) { return document.querySelector('input[name="rentalType"][value="' + t.v + '"], input[name="rental_type"][value="' + t.v + '"]'); });
    $('ckLineTypes').innerHTML = types.map(function (t) {
      return '<button type="button" class="ck-seg-btn' + (t.v === s.type ? ' on' : '') + '" data-type="' + t.v + '">' + t.l + '</button>';
    }).join('');
    $('ckLinePlans').innerHTML = [7, 30].map(function (d) {
      return '<button type="button" class="ck-seg-btn' + (Number(s.days) === d ? ' on' : '') + '" data-days="' + d + '">' + (d === 7 ? 'Weekly' : 'Monthly') + '</button>';
    }).join('');
    var wait = counts.waiting === 0 ? 'You would be first' : counts.waiting === 1 ? '1 person is waiting' : counts.waiting + ' people are waiting';
    $('ckLinePlace').innerHTML = '<b>' + (kind === 'priority' ? "You'll go first (#" + pos + ')' : "You'll be #" + pos + ' in line') + '</b>' +
      '<span>' + esc([soon, kind === 'priority' ? 'Priority is taken off your rent' : wait].filter(Boolean).join(' · ')) + '</span>';
    if (kind === 'priority') {
      $('ckLineFees').hidden = false;
      $('ckLineFees').innerHTML =
        '<div class="ck-lines"><span>Priority fee · go first in line</span><span>₱100</span></div>' +
        '<div class="ck-lines"><span>Rent when your slot opens</span><span>₱' + later + ' later</span></div>' +
        '<div class="ck-lines ck-total"><span>Total to send</span><span>₱100</span></div>' +
        '<p class="ck-line-off">Taken off your rent when you start playing.</p>';
      $('ckLineNoteWrap').hidden = true;
      $('ckLineGo').hidden = true;
      $('ckLineChoices').hidden = false;
      $('ckLineChoices').innerHTML =
        '<button type="button" class="ck-choice" id="ckLinePay"><b>Pay on the website</b><span>' + esc(root.dataset.pay || 'Pay on the website, then upload a screenshot.') + '</span></button>' +
        '<button type="button" class="ck-choice" id="ckLineMsg"><b>Message us on Messenger</b><span>We save the reservation first, then open Messenger.</span></button>';
      $('ckLineFoot').textContent = '';
    } else {
      $('ckLineFees').hidden = true;
      $('ckLineNoteWrap').hidden = false;
      $('ckLineGo').hidden = false;
      $('ckLineGo').textContent = 'Join the line';
      $('ckLineChoices').hidden = false;
      $('ckLineChoices').innerHTML = '<button type="button" class="ck-instead" id="ckLineInstead">Message us on Messenger instead</button>';
      $('ckLineFoot').textContent = 'We message you on Messenger when your slot opens. Free, no deposit until then.';
    }
    $('ckLineTypes').querySelectorAll('[data-type]').forEach(function (btn) {
      btn.addEventListener('click', function () { syncPageType(btn.dataset.type); paintLine(kind); });
    });
    $('ckLinePlans').querySelectorAll('[data-days]').forEach(function (btn) {
      btn.addEventListener('click', function () { syncPageDays(btn.dataset.days); paintLine(kind); });
    });
    var pay = $('ckLinePay');
    if (pay) pay.addEventListener('click', function () { beginPriority('pay'); });
    var msg = $('ckLineMsg');
    if (msg) msg.addEventListener('click', function () { beginPriority('msg'); });
    var instead = document.getElementById('ckLineInstead');
    if (instead) instead.addEventListener('click', lineMessengerInstead);
    show('ckLine', true);
    show('ckSummary', false);
    show('ckNameWrap', false);
    show('ckChoices', false);
    show('ckHold', false);
  }

  function lineSuccess(info, href) {
    err('');
    var pos = (info && info.position) || lineCounts().free;
    var s = selection();
    var n = (typeof NEXT_DAYS !== 'undefined' && NEXT_DAYS) ? NEXT_DAYS[s.type] : null;
    var when = n > 0 ? ' (about ' + n + ' day' + (n === 1 ? '' : 's') + ')' : '';
    var free = root.dataset.kind !== 'priority';
    var steps = free
      ? [
        "We keep your place — you're #" + pos + ' in line.',
        'When your slot frees up' + when + ', we message you on Messenger.',
        'You pay the rent then. Free to wait — no deposit until your slot opens.'
      ]
      : [
        "We keep your place — you'd go first (#" + pos + ') once the ₱100 is saved.',
        'The ₱100 comes off the rent when your slot opens.',
        'No slot is held, and there is no deposit until then.'
      ];
    hidePaySteps();
    show('ckLine', false);
    show('ckChoices', false);
    show('ckMethods', false);
    show('ckPayBox', false);
    show('ckNameWrap', false);
    show('ckHold', false);
    show('ckSummary', false);
    $('ckTitle').textContent = "You're in line";
    $('ckDone').hidden = false;
    var msg = href
      ? '<a class="ck-go ck-line-msg" href="' + esc(href) + '" target="_blank" rel="noopener">Message us on Messenger</a>'
      : '<a class="ck-go ck-line-msg" href="' + msgUrl('text=') + '' + encodeURIComponent('Hi! I joined the line. Ref ' + ((info && info.ref) || '')) + '" target="_blank" rel="noopener">Message us on Messenger</a>';
    var plan = Number(s.days) === 7 ? 'Weekly' : 'Monthly';
    $('ckDone').innerHTML = '<div class="ck-line-ok">✓</div><h3>You\'re in line! #' + pos + '</h3>' +
      '<b>' + esc(root.dataset.title || '') + '</b>' +
      '<div class="ck-plan">' + esc(typeNameOf(s.type) + ' · ' + plan) + '</div>' +
      refRow(info && info.ref) +
      '<p class="ck-line-next">What happens next</p><ul class="ck-line-steps">' +
      steps.map(function (step) { return '<li>' + esc(step) + '</li>'; }).join('') +
      '</ul>' + msg +
      '<button type="button" class="ck-line-done" onclick="checkoutClose()">Done</button>';
  }

  function lineMessengerInstead() {
    var s = selection();
    var text = 'Hi! I want to join the line for ' + (root.dataset.title || 'a game') + ' (' + typeNameOf(s.type) + ', ' + (Number(s.days) === 7 ? 'Weekly' : 'Monthly') + ').';
    window.open('' + msgUrl('text=') + '' + encodeURIComponent(text), '_blank', 'noopener');
  }

  function beginPriority(next) {
    var name = customerName();
    if (name.length < 2) { err('Enter your Facebook / Messenger name.'); return; }
    err('');
    if ($('ckName')) $('ckName').value = name;
    var s = selection();
    fetch('/api/checkout/start', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        game_id: root.dataset.gameId, account_type: s.type, days: s.days,
        kind: 'priority', upcoming: upcoming, fb_name: name,
        note: ($('ckLineNote') && $('ckLineNote').value) || '',
        client_token: (document.querySelector('[name=client_token]') || {}).value || ''
      })
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        if (!res.ok) { err(res.j.error || 'Could not save your place.'); return; }
        session = res.j;
        session.methods = realMethods();
        session.line = res.j.line;
        show('ckLine', false);
        if (next === 'msg') window.checkoutMessenger();
        else if (!session.methods.length) {
          err('Pay on the website is not available right now. Message us on Messenger instead.');
          show('ckLine', true);
        } else window.checkoutPay();
      }).catch(function () { err('Could not save your place.'); });
  }

  function openModal(kind) {
    if (kind === 'buy') {
      var buyField = document.getElementById('buyOrderType') || document.getElementById('udBuyOrderType');
      if (!buyField || !buyField.value) {
        var note = document.getElementById('buyValidationMsg') || document.getElementById('udBuyValidationMsg');
        if (note) { note.textContent = 'Pick Non-Trophy or Trophy first.'; note.style.display = 'block'; }
        return;
      }
    }
    err('');
    hidePaySteps();
    file = null;
    clearFileUi();
    closeLight();
    session = null;
    $('ckDone').hidden = true;
    $('ckDone').innerHTML = '';
    $('ckSummary').hidden = false;
    show('ckLine', false);
    show('ckMethods', false);
    show('ckPayBox', false);
    show('ckNameWrap', true);
    show('ckChoices', true);
    var free = kind === 'line';
    $('ckPay').hidden = free;
    $('ckMsg').hidden = free;
    $('ckJoin').hidden = !free;
    show('ckHold', false);
    root.dataset.kind = kind;
    root.hidden = false;
    if (kind === 'line' || kind === 'priority') {
      paintLine(kind);
      focusLineName();
      return;
    }
    paintSummary(kind);
    prefillName();
  }

  function applyStarted(res) {
    session = res.j;
    session.methods = realMethods();
    $('ckPay').hidden = session.methods.length === 0;
    if (res.j.summary) {
      var s = res.j.summary;
      var cover = s.cover ? '<img src="' + esc(s.cover) + '" alt="">' : '';
      var lines = (s.lines || []).map(function (line) {
        return '<div class="ck-lines"><span>' + esc(line.label) + '</span><span>₱' + esc(line.amount) + '</span></div>';
      }).join('');
      $('ckSummary').innerHTML =
        '<div class="ck-game">' + cover +
          '<div><b>' + esc(s.title) + '</b>' +
          (s.typeName ? '<div class="ck-plan">' + esc(s.typeName + ' · ' + s.plan) + '</div>' : '') +
          '</div></div>' +
        lines +
        '<div class="ck-lines ck-total"><span>Total to send</span><span>₱' + s.total + '</span></div>' +
        refRow(res.j.ref);
    }
    startClock(res.j.hold_expires_at);
  }

  // The order is created only after a real name. Opening the modal used to
  // save a nameless order and buzz Telegram before the details step.
  function ensureSession(next) {
    var name = customerName();
    if ($('ckName') && name && !$('ckName').value.trim()) $('ckName').value = name;
    if (name.length < 2) {
      err('Enter your Facebook / Messenger name.');
      var field = ($('ckLine') && !$('ckLine').hidden && $('ckLineName')) || $('ckName');
      if (field) field.focus();
      return;
    }
    err('');
    if (session && session.ref) {
      if (String(session.fb_name || '') !== name) {
        session.fb_name = name;
        fetch('/api/checkout/' + session.ref + '/name', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ k: session.k, fb_name: name })
        }).catch(function () {});
      }
      next();
      return;
    }
    var s = selection();
    fetch('/api/checkout/start', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        game_id: root.dataset.gameId,
        account_type: s.type,
        days: s.days,
        kind: root.dataset.kind || 'rent',
        upcoming: upcoming,
        promo_code: s.code,
        fb_name: name,
        note: ($('ckLineNote') && $('ckLineNote').value) || '',
        client_token: (document.querySelector('[name=client_token]') || {}).value || ''
      })
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        if (!res.ok) { err(res.j.message || res.j.error || 'Could not hold that slot.'); return; }
        applyStarted(res);
        next();
      }).catch(function () { err('Could not hold that slot.'); });
  }

  window.checkoutOpen = openModal;
  window.checkoutClose = function () { closeLight(); root.hidden = true; clearInterval(tick); clearInterval(payTick); };

  function realMethods() {
    return (session && session.methods || []).filter(function (m) {
      return m && !m.example && (m.key === 'qrph' || m.account_number || m.qr_image);
    });
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function payLogoHtml(m) {
    if (!m) return '';
    var key = String(m.key || '').toLowerCase();
    if (key === 'card' || key === 'cards' || key === 'credit_card') return '';
    if (!{ gcash: 1, maya: 1, qrph: 1, paypal: 1, bank: 1 }[key]) return '';
    var style = (root && root.dataset.payStyle === 'tile') ? 'tile' : 'transparent';
    var light = { maya: 'maya-icon-light', paypal: 'paypal-icon-light', bank: 'bank-icon-light' };
    var file = style === 'tile' ? (key + '-icon') : (light[key] || (key + '-icon'));
    var src = m.logo || ('/img/pay/' + file + '.svg');
    return '<span class="pay-tile pay-tile-md pay-style-' + style + '"><img src="' + esc(src) + '" alt="' + esc(m.label || '') + '"></span>';
  }

  function clearFileUi() {
    file = null;
    var input = $('ckFile');
    if (input) input.value = '';
    if ($('ckDropEmpty')) $('ckDropEmpty').hidden = false;
    if ($('ckPreview')) { $('ckPreview').hidden = true; $('ckPreview').innerHTML = ''; }
    if ($('ckSubmit')) $('ckSubmit').disabled = true;
    if ($('ckSubmitNote')) $('ckSubmitNote').hidden = false;
  }

  function renderMethods(methods) {
    $('ckMethods').hidden = false;
    show('ckChoices', false);
    show('ckNameWrap', false);
    $('ckMethods').innerHTML = '<button type="button" class="ck-back" onclick="checkoutBack()">Back to choices</button>' +
      methods.map(function (m) {
        return '<button type="button" class="ck-method" data-key="' + esc(m.key) + '">' +
          payLogoHtml(m) +
          '<span class="ck-method-text"><b>' + esc(m.label) + '</b><span>' + esc(m.hint) + '</span></span></button>';
      }).join('');
    $('ckMethods').querySelectorAll('.ck-method').forEach(function (btn) {
      btn.addEventListener('click', function () { showMethod(btn.dataset.key); });
    });
  }

  window.checkoutPay = function () {
    hidePaySteps();
    ensureSession(function () {
      var methods = realMethods();
      if (!methods.length) {
        err('Pay on the website is not available right now. Message us on Messenger instead.');
        return;
      }
      err('');
      closeLight();
      renderMethods(methods);
    });
  };

  window.checkoutBack = function () {
    hidePaySteps();
    closeLight();
    show('ckMethods', false); show('ckPayBox', false);
    if (root.dataset.kind === 'line' || root.dataset.kind === 'priority') {
      paintLine(root.dataset.kind);
      return;
    }
    show('ckChoices', true);
    $('ckSummary').hidden = false;
    show('ckNameWrap', true);
    $('ckTitle').textContent = 'Confirm reservation';
  };

  window.checkoutChangeMethod = function () {
    if (!session) return;
    closeLight();
    show('ckPayBox', false);
    show('ckNameWrap', false);
    $('ckSummary').hidden = true;
    $('ckTitle').textContent = 'Pay on the website';
    err('');
    renderMethods(realMethods());
  };

  function copyValue(text, btn) {
    function done() {
      btn.textContent = 'Copied';
      btn.classList.add('is-copied');
      setTimeout(function () {
        btn.textContent = 'Copy';
        btn.classList.remove('is-copied');
      }, 1400);
    }
    function fallback() {
      var area = document.createElement('textarea');
      area.value = text;
      document.body.appendChild(area);
      area.select();
      try { document.execCommand('copy'); done(); } catch (e) {}
      area.remove();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(fallback);
    } else fallback();
  }

  function closeLight() {
    if ($('ckLight')) $('ckLight').hidden = true;
  }

  function openLight() {
    var m = (session.methods || []).filter(function (x) { return x.key === session.method; })[0];
    if (!m || !m.qr_image) return;
    $('ckLightImg').src = m.qr_image;
    $('ckLightImg').alt = m.label + ' QR';
    $('ckLightName').textContent = m.label + ' QR';
    $('ckLightMeta').textContent = [m.account_name, m.account_number].filter(Boolean).join(' · ');
    $('ckLightHint').textContent = 'Screenshot or save this QR, then open ' + m.label + ' → Scan.';
    $('ckLight').hidden = false;
  }

  function downloadQr() {
    var m = (session && session.methods || []).filter(function (x) { return x.key === session.method; })[0];
    if (!m || !m.qr_image) return;
    var name = m.label.replace(/\s+/g, '-').toLowerCase() + '-qr';
    fetch(m.qr_image).then(function (r) { return r.blob(); }).then(function (blob) {
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    }).catch(function () { window.open(m.qr_image, '_blank'); });
  }

  function showMethod(key) {
    hidePaySteps();
    var m = (session.methods || []).filter(function (x) { return x.key === key; })[0];
    if (!m) return;
    session.method = key;
    show('ckMethods', false);
    show('ckPayBox', true);
    show('ckNameWrap', false);
    $('ckSummary').hidden = true;
    $('ckTitle').textContent = 'Pay with ' + m.label;
    var total = (session.summary && session.summary.total) || 0;
    var rows = '<div class="ck-meta-row"><span>Reference</span><b>' + esc(session.ref) + '</b><button type="button" class="ck-copy" data-copy="' + esc(session.ref) + '">Copy</button></div>';
    if (m.account_name) {
      rows += '<div class="ck-meta-row"><span>Account</span><b>' + esc(m.account_name) + '</b><span></span></div>';
    }
    if (m.account_number) {
      rows += '<div class="ck-meta-row"><span>Number</span><b>' + esc(m.account_number) + '</b><button type="button" class="ck-copy" data-copy="' + esc(m.account_number) + '">Copy</button></div>';
    }
    var qr = '';
    if (m.qr_image) {
      qr = '<div class="ck-qr-card"><button type="button" class="ck-qr-hit" id="ckQrOpen"><img src="' + esc(m.qr_image) + '" alt="' + esc(m.label) + ' QR"></button><button type="button" class="ck-enlarge" id="ckEnlarge">Tap to enlarge</button></div>';
    }
    if (m.instructions) qr += '<p class="ck-instructions">' + esc(m.instructions) + '</p>';
    $('ckPayDetail').innerHTML = '<div class="ck-pay-amt">₱' + esc(total) + '</div>' +
      '<div class="ck-meta">' + rows + '</div>' + qr;
    if ($('ckHoldNote')) $('ckHoldNote').hidden = !(session && session.hold_expires_at);
    $('ckSubmit').textContent = 'Submit payment — ₱' + total;
    $('ckSubmit').disabled = !file;
    if ($('ckSubmitNote')) $('ckSubmitNote').hidden = !!file;
  }

  function takeFile(next) {
    var box = $('ckPreview');
    if (!next || !/^image\//.test(next.type || '')) {
      file = null;
      if (box) box.hidden = true;
      if ($('ckDropEmpty')) $('ckDropEmpty').hidden = false;
      $('ckSubmit').disabled = true;
      if ($('ckSubmitNote')) $('ckSubmitNote').hidden = false;
      err('Upload an image.');
      return;
    }
    if (next.size > 8 * 1024 * 1024) {
      file = null;
      $('ckSubmit').disabled = true;
      if ($('ckSubmitNote')) $('ckSubmitNote').hidden = false;
      err('That image is over 8 MB.');
      return;
    }
    err('');
    file = next;
    $('ckDropEmpty').hidden = true;
    box.hidden = false;
    box.innerHTML = '<img alt="" src="' + URL.createObjectURL(next) + '"><b>' + esc(next.name) + '</b><span class="ck-replace">Replace</span>';
    $('ckSubmit').disabled = false;
    $('ckSubmitNote').hidden = true;
  }

  $('ckFile').addEventListener('change', function () {
    takeFile($('ckFile').files && $('ckFile').files[0]);
  });
  var drop = $('ckDrop');
  drop.addEventListener('dragover', function (e) { e.preventDefault(); drop.classList.add('is-over'); });
  drop.addEventListener('dragleave', function () { drop.classList.remove('is-over'); });
  drop.addEventListener('drop', function (e) {
    e.preventDefault();
    drop.classList.remove('is-over');
    var dropped = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (dropped) takeFile(dropped);
  });
  root.addEventListener('click', function (e) {
    var copyBtn = e.target.closest && e.target.closest('.ck-copy');
    if (!copyBtn || copyBtn.closest('#ckPayBox, #ckPayStep')) return;
    e.preventDefault();
    copyValue(copyBtn.getAttribute('data-copy') || '', copyBtn);
  });
  $('ckPayBox').addEventListener('click', function (e) {
    var copyBtn = e.target.closest && e.target.closest('.ck-copy');
    if (copyBtn) { e.preventDefault(); e.stopPropagation(); copyValue(copyBtn.getAttribute('data-copy') || '', copyBtn); return; }
    if (e.target.closest && e.target.closest('#ckQrOpen, #ckEnlarge')) openLight();
  });
  $('ckLight').addEventListener('click', function (e) {
    if (e.target === $('ckLight')) closeLight();
  });
  $('ckLightCard').addEventListener('click', function (e) { e.stopPropagation(); });
  $('ckLightX').addEventListener('click', closeLight);
  $('ckLightDl').addEventListener('click', downloadQr);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && $('ckLight') && !$('ckLight').hidden) closeLight();
  });

  window.checkoutSubmit = function () {
    if (!session || !file) return;
    var name = $('ckName').value.trim();
    var body = new FormData();
    body.append('k', session.k);
    body.append('fb_name', name);
    body.append('method', session.method || '');
    body.append('proof', file);
    fetch('/api/checkout/' + session.ref + '/proof', { method: 'POST', body: body })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        if (!res.ok) { err(res.j.error || 'Could not submit.'); return; }
        clearInterval(tick);
        closeLight();
        hidePaySteps();
        if (session.line) {
          lineSuccess({ position: session.line.position, ref: session.ref }, '' + msgUrl('text=') + '' + encodeURIComponent('Hi! I sent the priority fee. Ref ' + session.ref));
          return;
        }
        show('ckPayBox', false); show('ckHold', false); show('ckNameWrap', false);
        $('ckDone').hidden = false;
        $('ckDone').innerHTML = '<h3>Payment submitted</h3><p>We will confirm on Messenger. Your ref is <b>' + session.ref + '</b>.</p><a class="ck-go" href="' + msgUrl() + '" target="_blank" rel="noopener">Open Messenger</a>';
      }).catch(function () { err('Could not submit.'); });
  };

  window.checkoutMessenger = function () {
    ensureSession(function () { sendMessenger(); });
  };

  function sendMessenger() {
    if (!session) return;
    var name = customerName();
    fetch('/api/checkout/' + session.ref + '/messenger', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ k: session.k, fb_name: name, note: ($('ckLineNote') && $('ckLineNote').value) || '' })
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        if (!res.ok) { err(res.j.error || 'Enter your Facebook name.'); return; }
        closeLight();
        hidePaySteps();
        if (session.line) {
          lineSuccess({ position: session.line.position, ref: res.j.ref }, res.j.href);
          return;
        }
        show('ckChoices', false); show('ckMethods', false); show('ckPayBox', false); show('ckNameWrap', false); show('ckHold', false);
        $('ckSummary').hidden = true;
        var prefill = '';
        try { prefill = decodeURIComponent(String(res.j.href).split('text=')[1] || ''); } catch (e) { prefill = ''; }
        $('ckDone').hidden = false;
        $('ckDone').innerHTML = '<h3>Reservation saved</h3><p>Your order is on the site. Ref <b>' + res.j.ref + '</b>. The slot stays held for 15 minutes.</p><p class="ck-example">Messenger opens with this message</p><pre class="ck-prefill">' + prefill.replace(/[&<>]/g, function (c) { return ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]); }) + '</pre><a class="ck-go" id="ckOpenMsg" href="' + res.j.href + '" target="_blank" rel="noopener">Open Messenger</a>';
      }).catch(function () { err('Could not save the reservation.'); });
  };

  window.checkoutJoin = function () {
    var name = customerName();
    if (name.length < 2) { err('Enter your Facebook / Messenger name.'); return; }
    err('');
    var s = selection();
    fetch('/api/checkout/start', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        game_id: root.dataset.gameId, account_type: s.type, days: s.days,
        kind: 'line', upcoming: upcoming, fb_name: name,
        note: ($('ckLineNote') && $('ckLineNote').value) || ''
      })
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        if (!res.ok) { err(res.j.error || 'Could not join the line.'); return; }
        var href = '' + msgUrl('text=') + '' + encodeURIComponent('Hi! I joined the line.\nLine ref: ' + res.j.ref + '\nFacebook name: ' + name);
        lineSuccess({ position: res.j.line && res.j.line.position, ref: res.j.ref }, href);
      }).catch(function () { err('Could not join the line.'); });
  };

  var lineGo = $('ckLineGo');
  if (lineGo) lineGo.addEventListener('click', function () { window.checkoutJoin(); });
  ['ckName', 'ckLineName'].forEach(function (id) {
    var input = $(id);
    if (!input) return;
    input.addEventListener('focus', function () { scrollIntoSheet(input); });
  });
  (function bindCheckoutSheet() {
    var sheet = root.querySelector('.ck-sheet');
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
  })();

  function stepperHtml(step, aside) {
    var names = ['Review', 'Details', 'Pay', 'Done'];
    var bars = names.map(function (_, i) {
      var n = i + 1;
      return '<i class="' + (n < step ? 'done' : (n === step ? 'on' : '')) + '"></i>';
    }).join('');
    var labels = names.map(function (name, i) {
      var n = i + 1;
      return '<span class="' + (n < step ? 'done' : (n === step ? 'on' : '')) + '">' + name + '</span>';
    }).join('');
    return '<div class="ck-step-top"><span class="ck-step-k">Step ' + step + ' of 4</span><span class="ck-step-aside">' + esc(aside) + '</span></div>' +
      '<div class="ck-step-bars">' + bars + '</div><div class="ck-step-labels">' + labels + '</div>';
  }

  function moneyLabel(label) {
    return '₱' + (label == null ? '' : label);
  }

  function payMethods() {
    return realMethods().filter(function (m) {
      return !/card/i.test(String(m.key || '') + ' ' + String(m.label || ''));
    });
  }

  function paintGameLines() {
    var labels = session.labels || {};
    var total = labels.total || '';
    var lines = (session.lines || []).map(function (line) {
      var plan = line.plan ? '<div class="ck-plan">' + esc([line.type_name, line.plan].filter(Boolean).join(' · ')) + '</div>' : '';
      var rentLabel = line.plan === 'Permanent' ? 'Buy permanent' : 'Rent';
      var price = line.free ? '0' : (line.price_label || '');
      return '<div class="ck-order-line"><span>' + esc(line.game_title || '') + '</span></div>' +
        plan +
        '<div class="ck-lines"><span>' + rentLabel + '</span><span>' + esc(moneyLabel(price)) + '</span></div>';
    }).join('');
    var deposit = labels.deposit;
    var depositRow = deposit && deposit !== '0' && deposit !== '0.00'
      ? '<div class="ck-lines"><span>₱' + esc(deposit) + ' deposit (refundable)</span><span>' + esc(moneyLabel(deposit)) + '</span></div>'
      : '';
    $('ckGameLines').innerHTML = lines + depositRow +
      '<div class="ck-order-total"><span>Total to send</span><span>' + esc(moneyLabel(total)) + '</span></div>';
  }

  function paintSendTo(key) {
    var m = (session.methods || []).filter(function (x) { return x.key === key; })[0];
    if (!m || !$('ckSendTo')) return;
    session.method = key;
    var rows = '';
    if (m.account_name) {
      rows += '<div class="ck-meta-row"><span>Account name</span><b>' + esc(m.account_name) + '</b><span></span></div>';
    }
    if (m.account_number) {
      rows += '<div class="ck-meta-row"><span>Number</span><b>' + esc(m.account_number) + '</b><button type="button" class="ck-copy" data-copy="' + esc(m.account_number) + '">Copy</button></div>';
    }
    var qr = '';
    var actions = '';
    if (m.qr_image) {
      qr = '<div class="ck-qr-card"><button type="button" class="ck-qr-hit" id="ckQrOpen"><img src="' + esc(m.qr_image) + '" alt="' + esc(m.label) + ' QR"></button></div>';
      actions = '<div class="ck-send-actions"><button type="button" id="ckEnlarge">Tap QR to enlarge</button><button type="button" id="ckDownloadQr">Download QR</button></div>';
    }
    var hint = m.qr_image
      ? 'Scan the QR in ' + esc(m.label) + ', or send to this number. Switch the method above to see its details.'
      : 'Send to this ' + esc(m.label) + ' account. Switch the method above to see its details.';
    $('ckSendTo').innerHTML = '<div class="ck-sendbox"><div class="ck-send-h">SEND TO · ' + esc(String(m.label || '').toUpperCase()) + '</div>' +
      '<div class="ck-send">' + qr + '<div class="ck-send-meta"><div class="ck-meta">' + rows + '</div>' + actions + '</div></div>' +
      '<p class="ck-send-hint">' + hint + '</p></div>';
  }

  function paintChips(key) {
    var box = $('ckChips');
    if (!box) return;
    box.innerHTML = (session.methods || []).map(function (m) {
      return '<button type="button" class="ck-chip' + (m.key === key ? ' on' : '') + '" data-key="' + esc(m.key) + '">' +
        payLogoHtml(m) + esc(m.label) + '</button>';
    }).join('');
    box.querySelectorAll('.ck-chip').forEach(function (btn) {
      btn.addEventListener('click', function () { paintChips(btn.getAttribute('data-key')); });
    });
    if (key) paintSendTo(key);
  }

  function startPayClock(iso) {
    clearInterval(payTick);
    var row = $('ckPayHold');
    var el = $('ckPayClock');
    if (!iso || !el) { if (row) row.hidden = true; return; }
    if (row) row.hidden = false;
    function frame() {
      var left = Math.max(0, Math.round((Date.parse(iso) - Date.now()) / 1000));
      var hh = String(Math.floor(left / 3600)).padStart(2, '0');
      var mm = String(Math.floor((left % 3600) / 60)).padStart(2, '0');
      var ss = String(left % 60).padStart(2, '0');
      el.textContent = hh + ':' + mm + ':' + ss;
      if (left <= 0) {
        clearInterval(payTick);
        expire();
      }
    }
    frame();
    payTick = setInterval(frame, 1000);
  }

  function basketReceipt() {
    if (!session || !window.PHReceipt) return null;
    var m = (session.methods || []).filter(function (x) { return x.key === session.method; })[0] || {};
    var detailLines = (session.lines || []).map(function (line) {
      var detail = [line.type_name, line.plan].filter(Boolean).join(' · ');
      if (line.free) detail += ' · Free (Rent 2 Get 1)';
      return { title: line.game_title, detail: detail, priceLabel: line.price_label, free: !!line.free };
    });
    return window.PHReceipt.buildReceipt({
      ref: session.ref,
      at: session.created_at,
      fb_name: session.fb_name,
      methodLabel: m.label || '',
      paidTo: [m.account_name, m.account_number].filter(Boolean).join(' · '),
      paid: false,
      totalLabel: (session.labels && session.labels.total) || '',
      lines: detailLines
    });
  }

  function showBasketDone() {
    if (!session) return;
    clearInterval(payTick);
    clearInterval(tick);
    closeLight();
    show('ckPayStep', false);
    $('ckTitle').hidden = true;
    show('ckDoneStep', true);
    var total = (session.labels && session.labels.total) || '';
    if ($('ckDoneStepper')) $('ckDoneStepper').innerHTML = stepperHtml(4, 'Sent · ₱' + total);
    if ($('ckDoneRef')) $('ckDoneRef').textContent = session.ref;
    if ($('ckTrackBtn')) $('ckTrackBtn').href = session.href || ('/order/' + session.ref);
    var steps = [
      { done: true, text: 'You sent ' + moneyLabel(total) },
      { text: 'We confirm it, usually within a few minutes' },
      { text: 'You send your PS sign-in QR code on Messenger' },
      { text: 'We sign you in, and you play' }
    ];
    if ($('ckNext')) {
      $('ckNext').innerHTML = '<div class="ck-send-h">WHAT HAPPENS NEXT</div>' + steps.map(function (step, i) {
        var mark = step.done ? '<i class="done">✓</i>' : '<i>' + (i + 1) + '</i>';
        return '<div class="ck-next-row">' + mark + '<span>' + esc(step.text) + '</span></div>';
      }).join('');
    }
    var sheet = root.querySelector('.ck-sheet');
    if (sheet) {
      sheet.classList.add('ck-paying');
      sheet.setAttribute('aria-labelledby', 'ckDoneTitle');
      sheet.scrollTop = 0;
    }
  }

  function uploadBasketProof(next) {
    if (!session || !next) return;
    if (!/^image\//.test(next.type || '')) { err('Upload an image (JPG, PNG, or WebP).'); return; }
    if (next.size > 8 * 1024 * 1024) { err('That image is over 8 MB.'); return; }
    err('');
    var body = new FormData();
    body.append('channel', 'upload');
    body.append('method', session.method || '');
    body.append('k', session.k || '');
    body.append('proof', next);
    var btn = $('ckUploadBtn');
    if (btn) btn.disabled = true;
    fetch('/order/' + encodeURIComponent(session.ref) + '/payment-proof', { method: 'POST', body: body })
      .then(function (res) {
        var url = String(res.url || '');
        if (url.indexOf('msg=payment_submitted') !== -1) { showBasketDone(); return; }
        if (url.indexOf('msg=no_file') !== -1) { err('Pick an image first.'); return; }
        if (url.indexOf('msg=file_too_large') !== -1) { err('That image is over 8 MB.'); return; }
        if (url.indexOf('msg=stale') !== -1) { err('That step was already handled.'); return; }
        err('Could not submit that screenshot.');
      })
      .catch(function () { err('Could not submit that screenshot.'); })
      .then(function () { if (btn) btn.disabled = false; });
  }

  function messageInstead(e) {
    var name = String((session && session.fb_name) || '').trim();
    if (!session || name.length < 2) return;
    if (e) e.preventDefault();
    fetch('/api/checkout/' + encodeURIComponent(session.ref) + '/messenger', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ k: session.k, fb_name: name })
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        window.open((res.ok && res.j && res.j.href) || msgUrl(), '_blank', 'noopener');
      })
      .catch(function () { window.open(msgUrl(), '_blank', 'noopener'); });
  }

  window.checkoutShowPay = function (data) {
    if (!$('ckPayStep') || !data || !data.ref) {
      if (data && data.href) window.location.href = data.href;
      return;
    }
    err('');
    closeLight();
    session = {
      ref: data.ref,
      k: data.k,
      href: data.href || ('/order/' + data.ref),
      hold_expires_at: data.hold_expires_at || null,
      created_at: data.created_at || null,
      fb_name: data.fb_name || '',
      labels: data.labels || {},
      lines: data.lines || [],
      methods: data.methods || [],
      method: '',
      basket: true
    };
    session.methods = payMethods();
    show('ckSummary', false);
    show('ckLine', false);
    show('ckChoices', false);
    show('ckMethods', false);
    show('ckPayBox', false);
    show('ckNameWrap', false);
    show('ckHold', false);
    $('ckDone').hidden = true;
    $('ckTitle').hidden = true;
    show('ckDoneStep', false);
    show('ckPayStep', true);
    var total = (session.labels && session.labels.total) || '';
    if ($('ckPayStepper')) $('ckPayStepper').innerHTML = stepperHtml(3, 'Pay · ₱' + total);
    if ($('ckRef')) $('ckRef').textContent = session.ref;
    if ($('ckRefCopy')) $('ckRefCopy').setAttribute('data-copy', session.ref || '');
    if ($('ckTrack')) $('ckTrack').href = session.href;
    paintGameLines();
    paintChips(session.methods[0] && session.methods[0].key);
    startPayClock(session.hold_expires_at);
    var sheet = root.querySelector('.ck-sheet');
    if (sheet) {
      sheet.classList.add('ck-paying');
      sheet.setAttribute('aria-labelledby', 'ckPayTitle');
      sheet.scrollTop = 0;
    }
    root.hidden = false;
  };

  var payStep = $('ckPayStep');
  if (payStep) {
    payStep.addEventListener('click', function (e) {
      var copyBtn = e.target.closest && e.target.closest('.ck-copy');
      if (copyBtn) {
        e.preventDefault();
        copyValue(copyBtn.getAttribute('data-copy') || '', copyBtn);
        return;
      }
      if (e.target.closest && e.target.closest('#ckQrOpen, #ckEnlarge')) openLight();
      if (e.target.closest && e.target.closest('#ckDownloadQr')) downloadQr();
    });
  }
  if ($('ckUploadBtn') && $('ckPayFile')) {
    $('ckUploadBtn').addEventListener('click', function () { $('ckPayFile').click(); });
    $('ckPayFile').addEventListener('change', function () {
      var next = $('ckPayFile').files && $('ckPayFile').files[0];
      $('ckPayFile').value = '';
      if (next) uploadBasketProof(next);
    });
  }
  if ($('ckMsgInstead')) $('ckMsgInstead').addEventListener('click', messageInstead);
  if ($('ckReceipt')) $('ckReceipt').addEventListener('click', function () {
    var model = basketReceipt();
    if (model && window.PHReceipt) window.PHReceipt.download(model);
  });
  if ($('ckKeep')) $('ckKeep').addEventListener('click', function () { window.checkoutClose(); });

  document.querySelectorAll('.bp-card .gd-line-card form').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!document.querySelector('.gd-dur-btn.active')) return;
      var kind = (form.querySelector('[name=kind]') || {}).value === 'queue' ? 'line' : 'priority';
      openModal(kind);
      // The card's own submit handler would demand the hidden name field.
      e.stopImmediatePropagation();
    }, true);
  });
})();
