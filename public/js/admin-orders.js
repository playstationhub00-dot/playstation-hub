// Admin → Orders tab: ledger filters (status chip, type, search) that persist
// for the session, Needs You group and By game card open/closed memory, the QR countdowns and
// "x ago" ages, and the Payment link button. Loaded on the admin page; the
// page wiring is skipped when there is no document (the test sandbox).
(function () {
  'use strict';

  var CHIPS = ['all', 'unpaid', 'review', 'signin', 'out', 'verify', 'reserved', 'line', 'paid', 'cancelled'];
  var PAGE_SIZE = 50;
  var TYPES = ['all', 'rental', 'purchase', 'reservation'];
  var GROUP_KEYS = ['now', 'released', 'refunds', 'bygame'];
  var LEDGER_KEY = 'oqLedger';
  var GROUPS_KEY = 'oqGroups';
  // By game cards (views/partials/admin/orders/needs-you.ejs data-oq-card):
  // '<game_id>|<type>', e.g. '3|nt', 'psplus|tr', 'upcoming_4|tr'.
  var CARDS_KEY = 'oqCards';
  var CARD_KEY_RE = /^[A-Za-z0-9_]{1,40}\|(tr|nt|ps4)$/;
  var MAX_CARDS = 300;

  // Anything read back from storage is untrusted: unknown values fall back to
  // defaults rather than filtering the ledger down to nothing.
  function normalizeLedgerState(raw) {
    var r = raw || {};
    return {
      chip: CHIPS.indexOf(r.chip) !== -1 ? r.chip : 'all',
      type: TYPES.indexOf(r.type) !== -1 ? r.type : 'all',
      q: typeof r.q === 'string' ? r.q.slice(0, 100) : ''
    };
  }

  // A Coming Soon pre-order carries both is_buy and is_reservation; it is a
  // reservation first. views/partials/admin/orders/ledger.ejs applies the same
  // rule when it writes each row's data-t.
  function orderType(order) {
    var o = order || {};
    if (o.is_reservation) return 'reservation';
    if (o.is_buy) return 'purchase';
    return 'rental';
  }

  function rowMatches(row, state) {
    if (state.chip !== 'all' && row.g !== state.chip) return false;
    if (state.type !== 'all' && row.t !== state.type) return false;
    var q = String(state.q || '').trim().toLowerCase();
    return !q || row.s.indexOf(q) !== -1;
  }

  function isFiltering(state) {
    return state.chip !== 'all' || state.type !== 'all' || String(state.q || '').trim() !== '';
  }

  function normalizeGroups(raw) {
    var out = {};
    if (raw && typeof raw === 'object') {
      GROUP_KEYS.forEach(function (k) {
        if (typeof raw[k] === 'boolean') out[k] = raw[k];
      });
    }
    return out;
  }

  // Same rule for the cards: only well-formed keys with boolean values, and a
  // cap so years of games cannot grow the stored object without end.
  function normalizeCards(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object') return out;
    var n = 0;
    Object.keys(raw).forEach(function (k) {
      if (n >= MAX_CARDS) return;
      if (CARD_KEY_RE.test(k) && typeof raw[k] === 'boolean') { out[k] = raw[k]; n++; }
    });
    return out;
  }

  // "Cancel selected" on the By game board: the bar's count and the question
  // asked before anything is cancelled.
  function bulkLabel(n) {
    return n + ' selected';
  }

  function bulkConfirm(n) {
    return 'Cancel ' + n + ' selected order' + (n === 1 ? '' : 's') +
      '?\n\nThey leave the board; the records stay in All orders.';
  }

  // Page window over the rows that already match the filters. page is 1-based.
  function paginate(count, page, size) {
    var n = Math.max(0, Number(count) || 0);
    var per = Math.max(1, Number(size) || PAGE_SIZE);
    var pages = Math.max(1, Math.ceil(n / per) || 1);
    var p = Math.floor(Number(page) || 1);
    if (p < 1) p = 1;
    if (p > pages) p = pages;
    var start = n === 0 ? 0 : (p - 1) * per;
    var end = Math.min(n, start + per);
    return { page: p, pages: pages, per: per, start: start, end: end };
  }

  // Select all only adds cards the current search is showing. A hidden real
  // order must not ride along because it was ticked before the filter.
  function selectVisible(cards, selected, checked) {
    var next = Object.assign({}, selected || {});
    (cards || []).forEach(function (card) {
      if (!card || !card.ref) return;
      if (card.hidden) {
        if (checked) delete next[card.ref];
        return;
      }
      if (checked) next[card.ref] = 1;
      else delete next[card.ref];
    });
    return next;
  }

  function visibleCount(cards) {
    return (cards || []).filter(function (card) { return card && !card.hidden; }).length;
  }

  function pickScope(filtering) {
    return filtering ? 'matching' : 'in this tab';
  }

  function pruneFiltered(cards, selected, filtering) {
    var next = Object.assign({}, selected || {});
    if (!filtering) return next;
    (cards || []).forEach(function (card) {
      if (card && card.matches === false) delete next[card.ref];
    });
    return next;
  }

  function refsInSelection(cards, selected, filtering) {
    return (cards || []).filter(function (card) {
      if (!card || !selected || !selected[card.ref]) return false;
      if (filtering && card.matches === false) return false;
      return true;
    }).map(function (card) { return card.ref; });
  }

  function deletePlan(cards) {
    var priority = [];
    var erase = [];
    var skip = [];
    (cards || []).forEach(function (card) {
      var detail = [card.chip, card.plan].filter(Boolean).join(' · ');
      var row = { ref: card.ref, name: card.name, why: '', detail: detail, extra: card.extra || '' };
      if (card.kind === 'priority') priority.push(row);
      else if (card.kind === 'erase') erase.push(row);
      else {
        row.why = card.why || '';
        skip.push(row);
      }
    });
    return { priority: priority, erase: erase, skip: skip };
  }

  function plural(n, one, many) {
    return n === 1 ? one : many;
  }

  // The red Delete button stays disabled until this sentence is checked.
  // Zero deletable rows (everything selected is skipped) has no sentence.
  function deleteConfirmLabel(priorityCount, eraseCount) {
    var p = Math.max(0, Math.floor(Number(priorityCount) || 0));
    var e = Math.max(0, Math.floor(Number(eraseCount) || 0));
    var n = p + e;
    if (!n) return '';
    if (p && e) {
      return 'I confirm: delete ' + n + ' ' + plural(n, 'order', 'orders') +
        ' (' + e + ' erased permanently, ' + p + ' priority removed)';
    }
    if (p) return 'I confirm: remove ' + p + ' paid priority ' + plural(p, 'entry', 'entries');
    return 'I confirm: permanently delete ' + e + ' ' + plural(e, 'order', 'orders') + ' (cannot be undone)';
  }

  function deleteButtonLabel(priorityCount, eraseCount) {
    var n = Math.max(0, Math.floor(Number(priorityCount) || 0)) + Math.max(0, Math.floor(Number(eraseCount) || 0));
    return n ? ('Delete ' + n) : 'Delete';
  }

  function deleteCanSubmit(opts) {
    opts = opts || {};
    var p = Math.max(0, Math.floor(Number(opts.priorityCount) || 0));
    var e = Math.max(0, Math.floor(Number(opts.eraseCount) || 0));
    if (!(p || e)) return false;
    if (!opts.confirmed) return false;
    if (p && !opts.feesChosen) return false;
    return true;
  }

  function returnPlan(cards) {
    var go = [];
    var skip = [];
    (cards || []).forEach(function (card) {
      var detail = [card.chip, card.plan, card.deposit, card.stay].filter(Boolean).join(' · ');
      var row = { ref: card.ref, name: card.name, why: '', detail: detail };
      if (card.kind === 'return') go.push(row);
      else {
        row.why = card.why || '';
        skip.push(row);
      }
    });
    return { go: go, skip: skip };
  }

  function returnConfirmLabel(count) {
    var n = Math.max(0, Math.floor(Number(count) || 0));
    if (!n) return '';
    return 'I confirm: move ' + n + ' ' + plural(n, 'order', 'orders') + ' to Done';
  }

  function returnButtonLabel(count) {
    var n = Math.max(0, Math.floor(Number(count) || 0));
    return n ? ('Move ' + n + ' to Done') : 'Move to Done';
  }

  function returnCanSubmit(opts) {
    opts = opts || {};
    var n = Math.max(0, Math.floor(Number(opts.count) || 0));
    if (!n) return false;
    return !!opts.confirmed;
  }

  function reopenPlan(cards) {
    var go = [];
    var skip = [];
    (cards || []).forEach(function (card) {
      var permanent = card.stay === 'stays Bought';
      var detail = card.kind === 'reopen'
        ? (permanent ? 'Permanent · stays Bought' : 'rental · restores Renting')
        : [card.chip, card.plan].filter(Boolean).join(' · ');
      var row = { ref: card.ref, name: card.name, why: '', detail: detail };
      if (card.kind === 'reopen') go.push(row);
      else {
        row.why = card.why || '';
        skip.push(row);
      }
    });
    return { go: go, skip: skip };
  }

  function reopenConfirmLabel(count) {
    var n = Math.max(0, Math.floor(Number(count) || 0));
    if (!n) return '';
    return 'I confirm: move ' + n + ' ' + plural(n, 'order', 'orders') + ' back to Active';
  }

  function reopenButtonLabel(count) {
    var n = Math.max(0, Math.floor(Number(count) || 0));
    return n ? ('Move ' + n + ' back to Active') : 'Move back to Active';
  }

  function reopenCanSubmit(opts) {
    opts = opts || {};
    var n = Math.max(0, Math.floor(Number(opts.count) || 0));
    if (!n) return false;
    return !!opts.confirmed;
  }

  // The Done tab always offers the undo. Anywhere else, only when a completed
  // order is actually in the selection — cancelled rows on another tab do not.
  function reopenBarVisible(tab, rows) {
    var list = rows || [];
    if (!list.length) return false;
    if (tab === 'done') return true;
    return list.some(function (row) { return row && row.kind === 'reopen'; });
  }

  // Desktop only. Flip when the menu does not fit below the button and there
  // is more room above it. Mobile keeps the bottom sheet.
  function menuDropsUp(spaceBelow, spaceAbove, need, mobile) {
    if (mobile) return false;
    return spaceBelow < need && spaceAbove > spaceBelow;
  }

  window.__oqFilter = {
    normalizeLedgerState: normalizeLedgerState,
    orderType: orderType,
    rowMatches: rowMatches,
    isFiltering: isFiltering,
    normalizeGroups: normalizeGroups,
    normalizeCards: normalizeCards,
    bulkLabel: bulkLabel,
    bulkConfirm: bulkConfirm,
    paginate: paginate,
    PAGE_SIZE: PAGE_SIZE,
    selectVisible: selectVisible,
    visibleCount: visibleCount,
    pickScope: pickScope,
    pruneFiltered: pruneFiltered,
    refsInSelection: refsInSelection,
    deletePlan: deletePlan,
    deleteConfirmLabel: deleteConfirmLabel,
    deleteButtonLabel: deleteButtonLabel,
    deleteCanSubmit: deleteCanSubmit,
    returnPlan: returnPlan,
    returnConfirmLabel: returnConfirmLabel,
    returnButtonLabel: returnButtonLabel,
    returnCanSubmit: returnCanSubmit,
    reopenPlan: reopenPlan,
    reopenConfirmLabel: reopenConfirmLabel,
    reopenButtonLabel: reopenButtonLabel,
    reopenCanSubmit: reopenCanSubmit,
    reopenBarVisible: reopenBarVisible,
    menuDropsUp: menuDropsUp
  };

  // ── Page wiring ──────────────────────────────────────────────────────────
  if (typeof document === 'undefined' || !document.getElementById) return;

  var CHIP_TAB = {
    signin: { tab: 'needs', group: 'codes' },
    review: { tab: 'needs', group: 'pay' },
    verify: { tab: 'needs', group: 'ret' },
    out: { tab: 'active', group: 'out' },
    unpaid: { tab: 'wait', group: 'site' },
    reserved: { tab: 'line', group: 'pri' },
    line: { tab: 'line', group: 'free' },
    paid: { tab: 'done', group: 'ok' },
    cancelled: { tab: 'done', group: 'can' }
  };

  var selected = {};
  var toastTimer = null;

  function $(id) { return document.getElementById(id); }
  function toArray(list) { return Array.prototype.slice.call(list || []); }
  function cards() { return toArray(document.querySelectorAll('article.oc')); }
  function decode(s) { try { return decodeURIComponent(s || ''); } catch (e) { return s || ''; } }

  function showTab(id) {
    toArray(document.querySelectorAll('.oc-tab')).forEach(function (btn) {
      var on = btn.getAttribute('data-tab') === id;
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    toArray(document.querySelectorAll('.oc-pane')).forEach(function (pane) {
      var on = pane.getAttribute('data-pane') === id;
      pane.classList.toggle('on', on);
      if (on) pane.removeAttribute('hidden'); else pane.setAttribute('hidden', '');
    });
  }

  function currentTab() {
    var on = document.querySelector('.oc-tab.on');
    return on ? on.getAttribute('data-tab') : 'needs';
  }

  function query() {
    var input = $('ocSearch');
    return input ? String(input.value || '').trim().toLowerCase() : '';
  }

  function olderHits(q) {
    if (!q) return [];
    var node = $('ocOlder');
    if (!node) return [];
    var rows = [];
    try { rows = JSON.parse(node.textContent || '[]'); } catch (e) { rows = []; }
    return rows.filter(function (row) {
      return String(row.q || (row.name + ' ' + row.ref + ' ' + row.game)).toLowerCase().indexOf(q) !== -1;
    });
  }

  function nameMode() {
    var sel = $('ocName');
    return sel && sel.value === 'missing' ? 'missing' : 'all';
  }

  function cardMatches(card, q, type, game, names) {
    if (names === 'missing' && card.getAttribute('data-noname') !== '1') return false;
    if (type && type !== 'all' && card.getAttribute('data-kind') !== type) return false;
    if (game && card.getAttribute('data-game') !== game) return false;
    if (!q) return true;
    return String(card.getAttribute('data-q') || '').indexOf(q) !== -1;
  }

  function applyFilters() {
    var q = query();
    var type = $('ocType') ? $('ocType').value : 'all';
    var game = $('ocGame') ? $('ocGame').value : '';
    var names = nameMode();
    var tab = currentTab();
    var counts = {};
    var filtering = !!(q || (type && type !== 'all') || game || names === 'missing');
    var described = cards().map(function (card) {
      var match = cardMatches(card, q, type, game, names);
      return { ref: card.getAttribute('data-ref'), matches: match, hidden: !match };
    });
    selected = window.__oqFilter.pruneFiltered(described, selected, filtering);
    cards().forEach(function (card) {
      var match = cardMatches(card, q, type, game, names);
      var inTab = card.getAttribute('data-tab') === tab;
      card.hidden = !(match && inTab);
      if (match) {
        var t = card.getAttribute('data-tab');
        counts[t] = (counts[t] || 0) + 1;
      }
      var box = card.querySelector('.oc-pick');
      if (box) box.checked = !!selected[card.getAttribute('data-ref')];
      card.classList.toggle('sel', !!selected[card.getAttribute('data-ref')]);
    });
    toArray(document.querySelectorAll('.oc-tab')).forEach(function (btn) {
      var id = btn.getAttribute('data-tab');
      var n = btn.querySelector('.n');
      if (!n) return;
      if (!n.getAttribute('data-base')) n.setAttribute('data-base', n.textContent);
      n.textContent = filtering ? String(counts[id] || 0) : n.getAttribute('data-base');
    });
    toArray(document.querySelectorAll('.oc-pane')).forEach(function (pane) {
      var id = pane.getAttribute('data-pane');
      var visible = toArray(pane.querySelectorAll('article.oc')).filter(function (c) { return !c.hidden; });
      toArray(pane.querySelectorAll('.oc-grp')).forEach(function (grp) {
        var any = false;
        var el = grp.nextElementSibling;
        while (el && !el.classList.contains('oc-grp') && !el.classList.contains('oc-pickall')) {
          if (el.classList && el.classList.contains('oc') && !el.hidden) any = true;
          el = el.nextElementSibling;
        }
        grp.hidden = !any;
      });
      var empty = pane.querySelector('.oc-empty');
      if (!visible.length) {
        if (!empty) {
          empty = document.createElement('div');
          empty.className = 'oc-empty';
          pane.appendChild(empty);
        }
        empty.hidden = false;
        empty.textContent = names === 'missing'
          ? 'No orders in this tab are missing a name.'
          : (q ? 'No orders in this tab match that search.' : (id === 'needs' ? 'Nothing needs you right now.' : 'Nothing here.'));
      } else if (empty) empty.hidden = true;
      var pick = pane.querySelector('.oc-pick-all');
      if (pick) {
        var label = pick.parentNode;
        if (label) label.hidden = !visible.length;
        pick.checked = visible.length > 0 && visible.every(function (c) { return !!selected[c.getAttribute('data-ref')]; });
        pick.setAttribute('aria-label', filtering ? 'Select all matching orders' : 'Select all in this tab');
      }
      var n = pane.querySelector('.oc-pick-n');
      if (n) {
        n.textContent = String(window.__oqFilter.visibleCount(toArray(pane.querySelectorAll('article.oc')).map(function (c) {
          return { hidden: !!c.hidden };
        })));
      }
      var scope = pane.querySelector('.oc-pick-scope');
      if (scope) scope.textContent = window.__oqFilter.pickScope(filtering);
    });
    var also = $('ocAlso');
    var clear = $('ocClear');
    if (clear) clear.hidden = !q;
    if (also) {
      if (!q && type === 'all' && !game && names === 'all') { also.hidden = true; also.textContent = ''; }
      else {
        var bits = [];
        toArray(document.querySelectorAll('.oc-tab')).forEach(function (btn) {
          var id = btn.getAttribute('data-tab');
          if (id === tab) return;
          var n = counts[id] || 0;
          if (n) bits.push('<button type="button" data-goto-tab="' + id + '">' + btn.querySelector('span').textContent + ' (' + n + ')</button>');
        });
        var old = olderHits(q);
        var html = '';
        if (bits.length) html += 'Also found in: ' + bits.join(' · ');
        if (old.length) {
          html += (html ? ' ' : '') + 'Older orders hidden: <button type="button" id="ocAllTime">Search all time</button>';
        }
        also.innerHTML = html;
        also.hidden = !html;
      }
    }
    renderBulk();
  }

  function renderBulk() {
    var n = Object.keys(selected).length;
    var bar = $('ocBulk');
    var num = $('ocBulkN');
    if (num) num.textContent = String(n);
    if (bar) bar.classList.toggle('show', n > 0);
    var reopenBtn = $('ocBulkReopen');
    if (reopenBtn) {
      var rows = selectedCards().map(function (card) {
        return { kind: card.getAttribute('data-bulk-reopen') || '' };
      });
      reopenBtn.hidden = !window.__oqFilter.reopenBarVisible(currentTab(), rows);
    }
  }

  function selectedCards() {
    var type = $('ocType') ? $('ocType').value : 'all';
    var game = $('ocGame') ? $('ocGame').value : '';
    var names = nameMode();
    var filtering = !!(query() || (type && type !== 'all') || game || names === 'missing');
    var described = cards().map(function (card) {
      return {
        ref: card.getAttribute('data-ref'),
        matches: cardMatches(card, query(), type, game, names),
        hidden: !!card.hidden
      };
    });
    var wanted = {};
    window.__oqFilter.refsInSelection(described, selected, filtering).forEach(function (ref) { wanted[ref] = 1; });
    return cards().filter(function (card) { return wanted[card.getAttribute('data-ref')]; });
  }

  function toast(title, sub) {
    var el = $('ocToast');
    if (!el) return;
    el.innerHTML = '';
    el.appendChild(document.createTextNode(title));
    if (sub) {
      var small = document.createElement('small');
      small.textContent = sub;
      el.appendChild(small);
    }
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }

  function copyText(text) {
    function done() { toast('Copied'); }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done).catch(function () { fallback(); });
    } else fallback();
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (e) {}
      ta.remove();
      done();
    }
  }

  function closeModal() {
    var modal = $('ocModal');
    if (modal) modal.hidden = true;
  }

  function openModal(opts) {
    var modal = $('ocModal');
    if (!modal) return;
    $('ocModalTitle').textContent = opts.title || '';
    $('ocModalSub').textContent = opts.sub || '';
    $('ocModalBody').innerHTML = opts.body || '';
    var ok = $('ocModalOk');
    ok.textContent = opts.ok || 'Confirm';
    ok.disabled = opts.okDisabled !== false;
    ok.className = 'oc-btn ' + (opts.danger === false ? 'oc-btn-gold' : 'oc-btn-danger');
    modal.hidden = false;
    modal._run = opts.run || function () {};
    if (opts.bind) opts.bind(modal);
  }

  function listHtml(title, rows, kind) {
    if (!rows.length) return '';
    var h = '<div class="oc-lst ' + kind + '"><h5>' + title + ' · ' + rows.length + '</h5>';
    rows.forEach(function (row) {
      h += '<div class="oc-lst-row"><div class="who"><b>' + escapeHtml(row.name || row.ref) + '</b> <span class="oc-ref">' + escapeHtml(row.ref) + '</span>';
      if (row.detail) h += '<small>' + escapeHtml(row.detail) + '</small>';
      if (row.why) h += '<small>' + escapeHtml(row.why) + '</small>';
      h += '</div>' + (row.extra || '') + '</div>';
    });
    return h + '</div>';
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function rowOf(card, why) {
    return { ref: card.getAttribute('data-ref'), name: card.getAttribute('data-name'), why: why || '' };
  }

  function openCancel() {
    var chosen = selectedCards();
    var go = [];
    var skip = [];
    chosen.forEach(function (card) {
      if (card.getAttribute('data-bulk-cancel') === 'cancel') go.push(rowOf(card));
      else skip.push(rowOf(card, card.getAttribute('data-bulk-cancel-why')));
    });
    openModal({
      title: 'Cancel selected?',
      sub: 'Unpaid orders and free line entries are cancelled. The records stay.',
      ok: 'Cancel ' + go.length,
      okDisabled: !go.length,
      body: listHtml('Will be cancelled', go, 'go') + listHtml('Skipped, not changed', skip, 'skip'),
      run: function () {
        var form = $('ocBulkCancelForm');
        if (!form || !go.length) return;
        form.innerHTML = '';
        go.forEach(function (row) {
          var input = document.createElement('input');
          input.type = 'hidden';
          input.name = 'refs';
          input.value = row.ref;
          form.appendChild(input);
        });
        form.submit();
      }
    });
  }

  function feePair(ref) {
    return '<div class="oc-mini" data-fee-for="' + escapeHtml(ref) + '" data-no-dirty>' +
      '<label data-fee="refunded"><input type="radio" data-no-dirty name="fee-' + escapeHtml(ref) + '" value="refunded"> Refunded</label>' +
      '<label data-fee="kept"><input type="radio" data-no-dirty name="fee-' + escapeHtml(ref) + '" value="kept"> Kept</label></div>';
  }

  function planInput(card) {
    return {
      ref: card.getAttribute('data-ref'),
      name: card.getAttribute('data-name'),
      kind: card.getAttribute('data-bulk-delete'),
      why: card.getAttribute('data-bulk-delete-why') || '',
      chip: card.getAttribute('data-chip') || '',
      plan: card.getAttribute('data-plan') || ''
    };
  }

  function openDelete() {
    var chosen = selectedCards();
    var plan = window.__oqFilter.deletePlan(chosen.map(planInput));
    var priority = plan.priority;
    var erase = plan.erase;
    var skip = plan.skip;
    var priRows = priority.map(function (row) {
      row.extra = feePair(row.ref);
      return row;
    });
    var same = priority.length > 1
      ? '<div class="oc-lst ask"><h5>Same answer for all</h5><div class="oc-lst-row"><div class="who">Use one answer for every ₱100</div>' + feePair('__all') + '</div></div>'
      : '';
    var label = window.__oqFilter.deleteConfirmLabel(priority.length, erase.length);
    var confirm = label
      ? '<label class="oc-confirm" data-no-dirty><input type="checkbox" id="ocDelConfirm" data-no-dirty> <span>' + escapeHtml(label) + '</span></label>'
      : '';
    openModal({
      title: 'Delete selected?',
      sub: 'Paid priority entries stay on record as Removed. Everything under Deleted for good, including unconfirmed check-payment orders, is erased.',
      ok: window.__oqFilter.deleteButtonLabel(priority.length, erase.length),
      okDisabled: true,
      body: '<div class="oc-del-lists">' + same + listHtml('Paid priority: was the ₱100 refunded or kept?', priRows, 'ask') + listHtml('Deleted for good', erase, 'go') + listHtml('Skipped, not changed', skip, 'skip') + '</div>' + confirm,
      bind: function (modal) {
        function answers() {
          var out = {};
          var all = modal.querySelector('[data-fee-for="__all"] input:checked');
          priority.forEach(function (row) {
            var own = modal.querySelector('[data-fee-for="' + row.ref + '"] input:checked');
            out[row.ref] = (own && own.value) || (all && all.value) || '';
          });
          return out;
        }
        function gate() {
          var map = answers();
          var feesChosen = priority.every(function (row) { return map[row.ref] === 'refunded' || map[row.ref] === 'kept'; });
          var box = modal.querySelector('#ocDelConfirm');
          return window.__oqFilter.deleteCanSubmit({
            priorityCount: priority.length,
            eraseCount: erase.length,
            feesChosen: feesChosen,
            confirmed: !!(box && box.checked)
          });
        }
        function sync() {
          $('ocModalOk').disabled = !gate();
          modal.querySelectorAll('.oc-mini label').forEach(function (label) {
            var input = label.querySelector('input');
            label.classList.toggle('on', !!(input && input.checked));
            label.classList.toggle('ref', !!(input && input.checked && input.value === 'refunded'));
          });
        }
        modal.addEventListener('change', sync);
        sync();
        modal._answers = answers;
        modal._canDelete = gate;
      },
      run: function () {
        var form = $('ocBulkDeleteForm');
        var modal = $('ocModal');
        if (!form || !modal || (modal._canDelete && !modal._canDelete())) return;
        var map = modal._answers ? modal._answers() : {};
        form.innerHTML = '';
        function add(name, value) {
          var input = document.createElement('input');
          input.type = 'hidden';
          input.name = name;
          input.value = value;
          form.appendChild(input);
        }
        priority.forEach(function (row) { add('refs', row.ref); add('fee_' + row.ref, map[row.ref]); });
        erase.forEach(function (row) { add('refs', row.ref); });
        form.submit();
      }
    });
  }

  function returnInput(card) {
    return {
      ref: card.getAttribute('data-ref'),
      name: card.getAttribute('data-name'),
      kind: card.getAttribute('data-bulk-return'),
      why: card.getAttribute('data-bulk-return-why') || '',
      chip: card.getAttribute('data-chip') || '',
      plan: card.getAttribute('data-plan') || '',
      deposit: card.getAttribute('data-deposit') || '',
      stay: card.getAttribute('data-stay') || ''
    };
  }

  function openReturn() {
    var chosen = selectedCards();
    var plan = window.__oqFilter.returnPlan(chosen.map(returnInput));
    var go = plan.go;
    var skip = plan.skip;
    var label = window.__oqFilter.returnConfirmLabel(go.length);
    var confirm = label
      ? '<label class="oc-confirm" data-no-dirty><input type="checkbox" id="ocRetConfirm" data-no-dirty> <span>' + escapeHtml(label) + '</span></label>'
      : '';
    openModal({
      title: 'Move selected to Done?',
      sub: 'Active and overdue rentals, and Waiting for sign-in orders, move to Done and free any still-open rental slots. Permanent access orders move to Done while keeping the customer marked Bought. Payment records and unrefunded deposits stay intact.',
      ok: window.__oqFilter.returnButtonLabel(go.length),
      okDisabled: true,
      danger: false,
      body: '<div class="oc-return-lists">' + listHtml('Will move to Done', go, 'go') + listHtml('Skipped, not changed', skip, 'skip') + '</div>' + confirm,
      bind: function (modal) {
        function gate() {
          var box = modal.querySelector('#ocRetConfirm');
          return window.__oqFilter.returnCanSubmit({
            count: go.length,
            confirmed: !!(box && box.checked)
          });
        }
        function sync() {
          $('ocModalOk').disabled = !gate();
        }
        modal.addEventListener('change', sync);
        sync();
        modal._canReturn = gate;
      },
      run: function () {
        var form = $('ocBulkReturnForm');
        var modal = $('ocModal');
        if (!form || !modal || (modal._canReturn && !modal._canReturn()) || !go.length) return;
        form.innerHTML = '';
        go.forEach(function (row) {
          var input = document.createElement('input');
          input.type = 'hidden';
          input.name = 'refs';
          input.value = row.ref;
          form.appendChild(input);
        });
        form.submit();
      }
    });
  }

  function reopenInput(card) {
    return {
      ref: card.getAttribute('data-ref'),
      name: card.getAttribute('data-name'),
      kind: card.getAttribute('data-bulk-reopen'),
      why: card.getAttribute('data-bulk-reopen-why') || '',
      chip: card.getAttribute('data-chip') || '',
      plan: card.getAttribute('data-plan') || '',
      stay: card.getAttribute('data-stay') || ''
    };
  }

  function openReopen() {
    var chosen = selectedCards();
    var plan = window.__oqFilter.reopenPlan(chosen.map(reopenInput));
    var go = plan.go;
    var skip = plan.skip;
    var label = window.__oqFilter.reopenConfirmLabel(go.length);
    var confirm = label
      ? '<label class="oc-confirm" data-no-dirty><input type="checkbox" id="ocReopenConfirm" data-no-dirty> <span>' + escapeHtml(label) + '</span></label>'
      : '';
    openModal({
      title: 'Move selected back to Active?',
      sub: 'Rental customers set to Done switch back to Renting. Their previous PSN slot is linked again when it is still open. If that slot was taken, or none was found, assign it by hand in Accounts & slots. Permanent access orders stay Bought. Payments and deposits stay untouched.',
      ok: window.__oqFilter.reopenButtonLabel(go.length),
      okDisabled: true,
      danger: false,
      body: '<div class="oc-reopen-lists">' + listHtml('Will move back to Active', go, 'go') + listHtml('Skipped, not changed', skip, 'skip') + '</div>' + confirm,
      bind: function (modal) {
        function gate() {
          var box = modal.querySelector('#ocReopenConfirm');
          return window.__oqFilter.reopenCanSubmit({
            count: go.length,
            confirmed: !!(box && box.checked)
          });
        }
        function sync() {
          $('ocModalOk').disabled = !gate();
        }
        modal.addEventListener('change', sync);
        sync();
        modal._canReopen = gate;
      },
      run: function () {
        var form = $('ocBulkReopenForm');
        var modal = $('ocModal');
        if (!form || !modal || (modal._canReopen && !modal._canReopen()) || !go.length) return;
        form.innerHTML = '';
        go.forEach(function (row) {
          var input = document.createElement('input');
          input.type = 'hidden';
          input.name = 'refs';
          input.value = row.ref;
          form.appendChild(input);
        });
        form.submit();
      }
    });
  }

  function openRemove(card) {
    var ref = card.getAttribute('data-ref');
    var name = card.getAttribute('data-name') || ref;
    openModal({
      title: 'Delete paid priority?',
      sub: 'Was the ₱100 priority fee refunded or kept? This is the priority fee, not the rental deposit.',
      ok: 'Remove from the line',
      okDisabled: true,
      body: '<div class="oc-choice" data-no-dirty><label data-pick="refunded"><input type="radio" name="onefee" value="refunded" data-no-dirty><b>Refunded</b><span>The ₱100 stops counting as income.</span></label><label data-pick="kept"><input type="radio" name="onefee" value="kept" data-no-dirty><b>Kept</b><span>The ₱100 stays counted as income.</span></label></div><label class="oc-note" data-no-dirty>Note (optional)<input type="text" id="ocPriNote" maxlength="300" data-no-dirty placeholder="Only you see this"></label><p class="oc-after" id="ocPriAfter">Pick one. Nothing is selected yet.</p>',
      bind: function (modal) {
        function sync() {
          var picked = modal.querySelector('input[name="onefee"]:checked');
          $('ocModalOk').disabled = !picked;
          modal.querySelectorAll('.oc-choice label').forEach(function (label) {
            label.classList.toggle('on', label.getAttribute('data-pick') === (picked && picked.value));
          });
          var after = $('ocPriAfter');
          if (after) after.textContent = picked ? ('Done → Removed · ₱100 ' + picked.value) : 'Pick one. Nothing is selected yet.';
        }
        modal.addEventListener('change', sync);
      },
      run: function () {
        var picked = document.querySelector('#ocModal input[name="onefee"]:checked');
        if (!picked) return;
        var form = document.createElement('form');
        form.method = 'POST';
        form.action = '/admin/orders/' + encodeURIComponent(ref) + '/remove-priority';
        function add(name, value) {
          var input = document.createElement('input');
          input.type = 'hidden';
          input.name = name;
          input.value = value;
          form.appendChild(input);
        }
        add('fee', picked.value);
        add('note', ($('ocPriNote') && $('ocPriNote').value) || '');
        document.body.appendChild(form);
        form.submit();
      }
    });
  }

  function ageText(iso) {
    var t = Date.parse(iso || '');
    if (!isFinite(t)) return '';
    var min = Math.round((Date.now() - t) / 60000);
    if (min < 1) return 'just now';
    if (min < 60) return min + 'm ago';
    var hr = Math.round(min / 60);
    if (hr < 48) return hr + 'h ago';
    return Math.round(hr / 24) + 'd ago';
  }

  function tick() {
    toArray(document.querySelectorAll('.oc-timer')).forEach(function (el) {
      var end = Date.parse(el.getAttribute('data-expires') || '');
      if (!isFinite(end)) return;
      var left = Math.max(0, end - Date.now());
      var s = Math.round(left / 1000);
      var m = Math.floor(s / 60);
      var r = s % 60;
      el.textContent = (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
      el.classList.toggle('dead', left <= 0);
    });
    toArray(document.querySelectorAll('.oc-age')).forEach(function (el) {
      var label = ageText(el.getAttribute('datetime'));
      if (label) el.textContent = label;
    });
  }

  function parseDetail(row) {
    var raw = row.getAttribute('data-detail');
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (e) { return null; }
  }

  function fillText(root, sel, value) {
    var el = root.querySelector(sel);
    if (el) el.textContent = value == null ? '' : String(value);
  }

  function initDrawer() {
    var drawer = $('oqDrawer');
    var panel = $('tab-orders');
    if (!drawer || !panel) return;
    function close() {
      drawer.hidden = true;
      drawer.setAttribute('aria-hidden', 'true');
    }
    function open(row) {
      var detail = parseDetail(row);
      if (!detail) return;
      fillText(drawer, '[data-od-ref]', detail.ref || 'Order');
      fillText(drawer, '[data-od-customer]', detail.customer);
      fillText(drawer, '[data-od-psn]', detail.psn);
      fillText(drawer, '[data-od-phone]', detail.phone);
      fillText(drawer, '[data-od-game]', detail.game);
      var voucherRow = drawer.querySelector('[data-od-voucher-row]');
      if (voucherRow) {
        voucherRow.hidden = !detail.voucher;
        fillText(drawer, '[data-od-voucher]', detail.voucher || '');
      }
      fillText(drawer, '[data-od-rental]', detail.rental);
      fillText(drawer, '[data-od-dates]', detail.dates);
      fillText(drawer, '[data-od-total]', detail.total);
      fillText(drawer, '[data-od-deposit]', detail.deposit);
      fillText(drawer, '[data-od-method]', detail.method);
      fillText(drawer, '[data-od-status]', detail.status);
      fillText(drawer, '[data-od-slot]', detail.slot);
      fillText(drawer, '[data-od-note]', detail.note);
      var paidRow = drawer.querySelector('[data-od-paidto-row]');
      if (paidRow) {
        paidRow.hidden = !detail.paidToMask;
        fillText(drawer, '[data-od-paidto]', detail.paidToMask || '');
        var reveal = drawer.querySelector('[data-od-reveal]');
        if (reveal) reveal.setAttribute('data-mask-subject', detail.ref || '');
      }
      var history = drawer.querySelector('[data-od-history]');
      if (history) {
        history.innerHTML = '';
        (detail.history || []).forEach(function (h) {
          var li = document.createElement('li');
          li.textContent = (h.label || '') + (h.at ? ' · ' + h.at : '');
          history.appendChild(li);
        });
      }
      var actions = drawer.querySelector('[data-od-actions]');
      if (actions) {
        actions.innerHTML = '';
        if (detail.extend && detail.extend.id) {
          var ext = document.createElement('button');
          ext.type = 'button';
          ext.className = 'adm-btn adm-btn-secondary adm-btn-sm cst-extend';
          ext.textContent = 'Extend';
          ext.setAttribute('data-id', detail.extend.id);
          ext.setAttribute('data-name', detail.extend.name || '');
          ext.setAttribute('data-game', detail.extend.game || '');
          ext.setAttribute('data-end', detail.extend.end || '');
          ext.setAttribute('data-p7', String(detail.extend.p7 || 0));
          ext.setAttribute('data-p30', String(detail.extend.p30 || 0));
          ext.setAttribute('data-today', detail.extend.today || '');
          actions.appendChild(ext);
        }
      }
      drawer.hidden = false;
      drawer.setAttribute('aria-hidden', 'false');
    }
    panel.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      if (t.closest('button, a, input, select, textarea, label, summary, form, .oc-act, .oc-ck')) return;
      var row = t.closest('article.oc[data-od-open]');
      if (!row || !panel.contains(row)) return;
      open(row);
    });
    panel.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest && e.target.closest('[data-open-detail]');
      if (!btn || !panel.contains(btn)) return;
      var row = btn.closest('article.oc');
      if (row) open(row);
    });
    drawer.addEventListener('click', function (e) {
      if (e.target && e.target.closest && e.target.closest('[data-od-close]')) close();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if ($('ocEditCustomer') && !$('ocEditCustomer').hidden) { $('ocEditCustomer').hidden = true; return; }
        if ($('ocModal') && !$('ocModal').hidden) { closeModal(); return; }
        if ($('ocLb') && !$('ocLb').hidden) { $('ocLb').hidden = true; return; }
        if (!drawer.hidden) close();
      }
    });
  }

  function placeMoreMenu(details) {
    if (!details || !details.classList || !details.classList.contains('oc-more')) return;
    var card = details.closest && details.closest('article.oc');
    if (card) card.classList.toggle('oc-menu-open', !!details.open);
    details.classList.remove('oc-drop-up');
    if (!details.open) return;
    var summary = details.querySelector('summary');
    var menu = details.querySelector('.oc-menu');
    if (!summary || !menu) return;
    var mobile = !!(window.matchMedia && window.matchMedia('(max-width: 640px)').matches);
    var rect = summary.getBoundingClientRect();
    var spaceBelow = window.innerHeight - rect.bottom;
    var spaceAbove = rect.top;
    var box = menu.getBoundingClientRect();
    var need = (box.height || menu.scrollHeight || 0) + 8;
    if (window.__oqFilter.menuDropsUp(spaceBelow, spaceAbove, need, mobile)) details.classList.add('oc-drop-up');
  }

  try {
    if (/FBAN|FBAV|FB_IAB|FB4A|FBIOS/i.test(navigator.userAgent || '')) {
      document.documentElement.classList.add('fb-iab');
    }
  } catch (e) {}

  function scrollEditField(el) {
    if (!el || typeof el.scrollIntoView !== 'function') return;
    setTimeout(function () {
      try { el.scrollIntoView({ block: 'center', inline: 'nearest' }); }
      catch (err) { try { el.scrollIntoView(true); } catch (e2) {} }
    }, 60);
  }

  function openEditCustomer(btn) {
    var card = btn.closest('article.oc');
    var ref = btn.getAttribute('data-edit-customer') || '';
    var form = $('ocEditCustomerForm');
    var modal = $('ocEditCustomer');
    if (!form || !modal || !ref) return;
    form.action = '/admin/orders/' + encodeURIComponent(ref) + '/edit-customer';
    var name = $('ocEditName');
    var contact = $('ocEditContact');
    var sub = $('ocEditSub');
    if (name) name.value = card ? (card.getAttribute('data-name') || '') : '';
    if (contact) contact.value = card ? (card.getAttribute('data-contact') || '') : '';
    if (sub) sub.textContent = ref + ' — the name shows on this order and on the linked customer.';
    modal.hidden = false;
    if (name) {
      if (!name.dataset.scrollBound) {
        name.dataset.scrollBound = '1';
        name.addEventListener('focus', function () { scrollEditField(name); });
      }
      name.focus();
      scrollEditField(name);
    }
    var sheet = modal.querySelector('.oc-mbox');
    var vv = window.visualViewport;
    if (sheet && vv && !sheet.dataset.vvBound) {
      sheet.dataset.vvBound = '1';
      function fit() {
        var gap = Math.max(0, window.innerHeight - vv.height - (vv.offsetTop || 0));
        if (window.innerWidth > 640 && gap < 80) {
          sheet.style.maxHeight = '';
          return;
        }
        sheet.style.maxHeight = Math.max(240, Math.round(vv.height - 12)) + 'px';
        if (gap > 40 && document.activeElement && sheet.contains(document.activeElement)) {
          scrollEditField(document.activeElement);
        }
      }
      vv.addEventListener('resize', fit);
      vv.addEventListener('scroll', fit);
    }
  }

  function init() {
    var root = $('tab-orders');
    if (!root) return;
    tick();
    setInterval(tick, 1000);
    var search = $('ocSearch');
    if (search) search.addEventListener('input', applyFilters);
    var clear = $('ocClear');
    if (clear) clear.addEventListener('click', function () { if (search) search.value = ''; applyFilters(); });
    ['ocType', 'ocGame', 'ocName'].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('change', applyFilters);
    });
    var missingBtn = $('ocMissingName');
    if (missingBtn) missingBtn.addEventListener('click', function () {
      var sel = $('ocName');
      var on = missingBtn.getAttribute('aria-pressed') !== 'true';
      missingBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (sel) sel.value = on ? 'missing' : 'all';
      applyFilters();
    });
    var nameSel = $('ocName');
    if (nameSel) nameSel.addEventListener('change', function () {
      if (missingBtn) missingBtn.setAttribute('aria-pressed', nameSel.value === 'missing' ? 'true' : 'false');
    });
    var filtersBtn = $('ocFiltersBtn');
    if (filtersBtn) filtersBtn.addEventListener('click', function () {
      var box = $('ocFilters');
      if (!box) return;
      var open = box.classList.toggle('open');
      filtersBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    root.addEventListener('click', function (e) {
      var tab = e.target && e.target.closest && e.target.closest('.oc-tab');
      if (tab && root.contains(tab)) { showTab(tab.getAttribute('data-tab')); applyFilters(); }
      var goto = e.target && e.target.closest && e.target.closest('[data-goto-tab]');
      if (goto) { showTab(goto.getAttribute('data-goto-tab')); applyFilters(); }
      if (e.target && e.target.id === 'ocAllTime') {
        var params = new URLSearchParams(window.location.search);
        params.set('tab', 'orders');
        params.set('operiod', 'all');
        if (query()) params.set('oq', query());
        window.location = '/admin?' + params.toString();
      }
      var copy = e.target && e.target.closest && e.target.closest('[data-copy]');
      if (copy && root.contains(copy)) {
        var card = copy.closest('article.oc');
        if (!card) return;
        var which = copy.getAttribute('data-copy');
        var text = which === 'code' ? (card.getAttribute('data-code') || '')
          : which === 'alt' ? decode(card.getAttribute('data-reply-alt'))
          : which === 'release' ? decode(card.getAttribute('data-release'))
          : decode(card.getAttribute('data-reply'));
        if (which === 'release' && !text) text = decode(card.getAttribute('data-reply'));
        copyText(text);
      }
      var proof = e.target && e.target.closest && e.target.closest('[data-proof]');
      if (proof) {
        var lb = $('ocLb');
        if (!lb) return;
        $('ocLbImg').src = proof.getAttribute('data-proof');
        var cap = proof.closest('article.oc');
        $('ocLbCap').textContent = cap ? (cap.getAttribute('data-name') + ' · ' + cap.getAttribute('data-ref')) : 'Payment screenshot';
        lb.hidden = false;
      }
      var soon = e.target && e.target.closest && e.target.closest('[data-go-soon]');
      if (soon) {
        if (typeof window.switchTab === 'function') window.switchTab('games', 'games');
        if (window.gmActivateSubtab) window.gmActivateSubtab('soon');
      }
      var remove = e.target && e.target.closest && e.target.closest('[data-remove-priority]');
      if (remove) {
        var card = remove.closest('article.oc');
        if (card) openRemove(card);
      }
      var edit = e.target && e.target.closest && e.target.closest('[data-edit-customer]');
      if (edit && root.contains(edit)) openEditCustomer(edit);
    });
    root.addEventListener('change', function (e) {
      var t = e.target;
      if (!t || !t.classList) return;
      if (t.classList.contains('oc-pick')) {
        var card = t.closest('article.oc');
        if (!card) return;
        var ref = card.getAttribute('data-ref');
        if (t.checked) selected[ref] = 1; else delete selected[ref];
        card.classList.toggle('sel', !!selected[ref]);
        renderBulk();
        applyFilters();
      }
      if (t.classList.contains('oc-pick-all')) {
        var pane = t.closest('.oc-pane');
        if (!pane) return;
        var rows = toArray(pane.querySelectorAll('article.oc')).map(function (card) {
          return { ref: card.getAttribute('data-ref'), hidden: !!card.hidden };
        });
        selected = window.__oqFilter.selectVisible(rows, selected, t.checked);
        applyFilters();
      }
    });
    var bulkCancel = $('ocBulkCancel');
    var bulkReturn = $('ocBulkReturn');
    var bulkReopen = $('ocBulkReopen');
    var bulkDelete = $('ocBulkDelete');
    var bulkClear = $('ocBulkClear');
    if (bulkCancel) bulkCancel.addEventListener('click', openCancel);
    if (bulkReturn) bulkReturn.addEventListener('click', openReturn);
    if (bulkReopen) bulkReopen.addEventListener('click', openReopen);
    if (bulkDelete) bulkDelete.addEventListener('click', openDelete);
    if (bulkClear) bulkClear.addEventListener('click', function () { selected = {}; applyFilters(); });
    root.addEventListener('toggle', function (e) {
      placeMoreMenu(e.target);
    }, true);
    var modalCancel = $('ocModalCancel');
    var modalOk = $('ocModalOk');
    var editCancel = $('ocEditCancel');
    if (editCancel) editCancel.addEventListener('click', function () {
      var modal = $('ocEditCustomer');
      if (modal) modal.hidden = true;
    });
    if (modalCancel) modalCancel.addEventListener('click', closeModal);
    if (modalOk) modalOk.addEventListener('click', function () {
      var modal = $('ocModal');
      if (modal && modal._run) modal._run();
    });
    var lbClose = $('ocLbClose');
    if (lbClose) lbClose.addEventListener('click', function () { $('ocLb').hidden = true; });
    if (search && /[?&]oq=/.test(window.location.search)) {
      var params = new URLSearchParams(window.location.search);
      if (params.get('oq')) search.value = params.get('oq');
    }
    applyFilters();
    initDrawer();
    initActivity();
  }

  function activityStatusWord(status) {
    var s = String(status || '').replace(/_/g, ' ').trim();
    if (!s) return 'the previous state';
    return s.split(' ').map(function (word) {
      if (word.toLowerCase() === 'qr') return 'QR';
      return word.charAt(0).toUpperCase() + word.slice(1);
    }).join(' ');
  }

  function renderActivityEntry(entry) {
    var live = entry.undoable && !entry.undone_at;
    var badge = '<span class="oc-act-badge' + (live ? '' : ' muted') + '">' + escapeHtml(entry.badge || '') + '</span>';
    var tail = '';
    if (entry.undone_at) {
      tail = '<div class="oc-act-undone"><span class="oc-act-badge muted">Undone</span><span class="oc-act-note">' + escapeHtml(entry.undone_when || '') + '</span></div>';
    } else if (!entry.undoable) {
      tail = '<div class="oc-act-note">Cannot undo (deleted)' + (entry.non_undoable_reason ? ' — ' + escapeHtml(entry.non_undoable_reason) : '') + '</div>';
    } else {
      tail = '<button type="button" class="oc-btn oc-btn-gold oc-act-undo" data-activity-undo="' + escapeHtml(entry.id) + '" data-no-dirty>Undo</button>';
    }
    return '<article class="oc-act-row" data-no-dirty data-activity-id="' + escapeHtml(entry.id) + '">' +
      '<div class="oc-act-top">' + badge + '<time class="when">' + escapeHtml(entry.when || '') + '</time></div>' +
      '<b class="oc-act-label">' + escapeHtml(entry.label || '') + '</b>' +
      (entry.refs_label ? '<div class="oc-act-refs">' + escapeHtml(entry.refs_label) + '</div>' : '') +
      tail + '</article>';
  }

  function closeUndo() {
    var modal = $('ocUndoModal');
    if (modal) modal.hidden = true;
  }

  function openUndo(entry) {
    var modal = $('ocUndoModal');
    var body = $('ocUndoBody');
    var form = $('ocUndoForm');
    var sub = $('ocUndoSub');
    var confirm = $('ocUndoConfirm');
    var ok = $('ocUndoOk');
    if (!modal || !body || !form) return;
    if (sub) sub.textContent = entry.label || '';
    var orders = (entry.snapshot && entry.snapshot.orders) || [];
    var customers = (entry.snapshot && entry.snapshot.customers) || [];
    var html = '<p>This puts the whole action back in one step.</p>';
    if (orders.length) {
      html += '<div class="oc-lst go" data-no-dirty><h5>Orders restored</h5>' + orders.map(function (row) {
        return '<div class="oc-lst-row" data-no-dirty><span class="who">' + escapeHtml(row.ref) + '<small>back to ' + escapeHtml(activityStatusWord(row.prev_state)) + '</small></span></div>';
      }).join('') + '</div>';
    }
    if (customers.length) {
      html += '<div class="oc-lst go" data-no-dirty><h5>Customers restored</h5>' + customers.map(function (row) {
        var slot = row.prev_slot ? ' · previous slot re-linked only if it is still open' : '';
        return '<div class="oc-lst-row" data-no-dirty><span class="who">' + escapeHtml(row.name || ('Customer ' + row.id)) + '<small>back to ' + escapeHtml(activityStatusWord(row.prev_status)) + escapeHtml(slot) + '</small></span></div>';
      }).join('') + '</div>';
    }
    html += '<p class="oc-after" data-no-dirty>A PSN slot someone else is using now is left alone. That customer is counted as needing a slot in Accounts & slots. Payments and deposits stay untouched.</p>';
    body.innerHTML = html;
    form.action = '/admin/activity/' + encodeURIComponent(entry.id) + '/undo';
    if (confirm) confirm.checked = false;
    if (ok) ok.disabled = true;
    modal.hidden = false;
  }

  function initActivity() {
    var btn = $('ocActivityBtn');
    var panel = $('ocActivity');
    var list = $('ocActivityList');
    var dataEl = $('ocActivityData');
    if (!btn || !panel || !list || !dataEl) return;
    var entries = [];
    try { entries = JSON.parse(dataEl.textContent || '[]'); } catch (err) { entries = []; }
    if (!entries.length) {
      list.innerHTML = '<p class="oc-activity-empty" data-no-dirty>New order and status actions will appear here, with one-click Undo.</p>';
    } else {
      list.innerHTML = entries.map(renderActivityEntry).join('');
    }
    function open() {
      panel.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
    }
    function close() {
      closeUndo();
      panel.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
    }
    btn.addEventListener('click', function () {
      if (panel.hidden) open();
      else close();
    });
    var closeBtn = $('ocActivityClose');
    if (closeBtn) closeBtn.addEventListener('click', close);
    var back = $('ocActivityBackdrop');
    if (back) back.addEventListener('click', close);
    list.addEventListener('click', function (e) {
      var undo = e.target && e.target.closest && e.target.closest('[data-activity-undo]');
      if (!undo) return;
      var id = undo.getAttribute('data-activity-undo');
      var entry = null;
      entries.forEach(function (row) { if (row.id === id) entry = row; });
      if (entry) openUndo(entry);
    });
    var confirm = $('ocUndoConfirm');
    var ok = $('ocUndoOk');
    if (confirm && ok) {
      confirm.addEventListener('change', function () { ok.disabled = !confirm.checked; });
    }
    var cancel = $('ocUndoCancel');
    if (cancel) cancel.addEventListener('click', closeUndo);
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      var modal = $('ocUndoModal');
      if (modal && !modal.hidden) { closeUndo(); e.stopPropagation(); }
    });
  }

  window.oqFocus = function (opts) {
    opts = opts || {};
    var mapped = CHIP_TAB[opts.chip] || {};
    var tab = mapped.tab || (opts.group === 'now' ? 'needs' : '');
    if (tab) showTab(tab);
    applyFilters();
    var group = mapped.group;
    if (opts.group && opts.group !== 'now' && !mapped.group) group = opts.group;
    if (group) {
      var g = document.querySelector('.oc-pane.on [data-oq-group="' + group + '"]') || document.querySelector('[data-oq-group="' + group + '"]');
      if (g && g.scrollIntoView) g.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  document.addEventListener('click', function (e) {
    var confirmBtn = e.target.closest && e.target.closest('[data-confirm-order]');
    if (confirmBtn && window.qaOpenConfirmOrder) {
      var data = {};
      try { data = JSON.parse(confirmBtn.getAttribute('data-confirm-order') || '{}'); }
      catch (err) { data = {}; }
      window.qaOpenConfirmOrder(data);
      return;
    }
    var btn = e.target.closest && e.target.closest('.oq-paylink');
    if (!btn) return;
    var original = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Creating link…';
    function paymentLinkNote(body) {
      if (body && body.message) return String(body.message);
      if (body && body.reason === 'stale') return 'order already paid';
      return 'Could not create the link';
    }
    fetch('/admin/orders/' + encodeURIComponent(btn.getAttribute('data-ref')) + '/payment-link', {
      method: 'POST',
      headers: { Accept: 'application/json' }
    })
      .then(function (r) { return r.json().then(function (body) { return { ok: r.ok, body: body }; }); })
      .then(function (res) {
        btn.disabled = false;
        if (!res.ok || !res.body || !res.body.ok) {
          btn.textContent = paymentLinkNote(res.body);
          setTimeout(function () { btn.textContent = original; }, 4000);
          return;
        }
        copyText(res.body.url);
        btn.textContent = 'Copied — paste in Messenger';
        setTimeout(function () { btn.textContent = original; }, 2500);
      })
      .catch(function () {
        btn.disabled = false;
        btn.textContent = 'Could not reach the server';
        setTimeout(function () { btn.textContent = original; }, 2500);
      });
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
