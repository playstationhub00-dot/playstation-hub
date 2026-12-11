// Returns & deposits: Needs action board, dense lists, search, and pages of 50.
// Rows are built on the server (lib/returns.js). This only shows, copies, and
// posts the bulk actions. Loaded on the admin page. The wiring is skipped when
// there is no document, so scripts/test-returns.js can read window.__rdFilter.
(function () {
  'use strict';

  var TABS = ['needs', 'renting', 'refunded', 'all'];
  var DENSE = { renting: 1, refunded: 1, all: 1 };
  var PAGE_SIZE = 50;

  function normalize(raw) {
    var r = raw || {};
    return {
      chip: TABS.indexOf(r.chip) !== -1 ? r.chip : 'needs',
      q: typeof r.q === 'string' ? r.q.slice(0, 100) : ''
    };
  }

  function rowMatches(row, state) {
    var chip = state && state.chip;
    if (chip === 'needs' && row.needs !== '1') return false;
    if (chip === 'renting' && row.renting !== '1') return false;
    if (chip === 'refunded' && row.settled !== '1') return false;
    var q = String(state && state.q || '').trim().toLowerCase();
    return !q || String(row.s || '').indexOf(q) !== -1;
  }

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

  var root = typeof window !== 'undefined' ? window : global;
  root.__rdFilter = {
    CHIPS: TABS,
    PAGE_SIZE: PAGE_SIZE,
    normalize: normalize,
    rowMatches: rowMatches,
    paginate: paginate
  };

  if (typeof document === 'undefined' || !document.getElementById) return;
  var panel = document.getElementById('tab-returns');
  if (!panel) return;

  var state = normalize(null);
  var page = 1;
  var selected = {};
  var menuNode = null;
  var toastTimer = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function $(id) { return document.getElementById(id); }

  function itemsIn(pane) {
    var box = document.querySelector('#tab-returns [data-pane="' + pane + '"]');
    if (!box) return [];
    return Array.prototype.slice.call(box.querySelectorAll('.rd-item'));
  }

  function attrs(el) {
    return {
      needs: el.getAttribute('data-needs') || '',
      renting: el.getAttribute('data-renting') || '',
      settled: el.getAttribute('data-settled') || '',
      s: el.getAttribute('data-s') || ''
    };
  }

  function recordFrom(el) {
    return {
      id: el.getAttribute('data-sel-id') || '',
      name: el.getAttribute('data-name') || 'Customer',
      ref: el.getAttribute('data-ref') || '',
      customerId: el.getAttribute('data-customer') || '',
      amount: el.getAttribute('data-amount') || '',
      refundSkip: el.getAttribute('data-refund-skip') || '',
      returnSkip: el.getAttribute('data-return-skip') || '',
      canKeep: el.getAttribute('data-can-keep') === '1',
      action: el.getAttribute('data-action') || ''
    };
  }

  function selectedRecords() {
    var seen = {};
    var out = [];
    panel.querySelectorAll('.rd-item').forEach(function (el) {
      var id = el.getAttribute('data-sel-id');
      if (!id || !selected[id] || seen[id]) return;
      seen[id] = 1;
      out.push(recordFrom(el));
    });
    return out;
  }

  function syncChecks() {
    panel.querySelectorAll('input[data-sel-id]').forEach(function (box) {
      var id = box.getAttribute('data-sel-id');
      box.checked = !!selected[id];
      var item = box.closest && box.closest('.rd-item');
      if (item) item.classList.toggle('rd-sel', !!selected[id]);
    });
  }

  function toast(text) {
    var el = $('rdToast');
    if (!el) return;
    el.textContent = text;
    el.className = 'rd-toast rd-on';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = 'rd-toast'; }, 2600);
  }

  function closeMenu() {
    if (!menuNode) return;
    menuNode.classList.remove('rd-menu');
    menuNode.hidden = true;
    menuNode.style.left = '';
    menuNode.style.top = '';
    if (menuNode._home) menuNode._home.appendChild(menuNode);
    menuNode = null;
  }

  function closeModal() {
    var modal = $('rdModal');
    if (modal) modal.hidden = true;
  }

  function openModal(html, okLabel, okFn) {
    var modal = $('rdModal');
    var box = $('rdMbox');
    if (!modal || !box) return;
    box.innerHTML = html + '<div class="rd-mbtn"><button type="button" class="rd-btn" data-rd-close>Back</button>' +
      (okLabel ? '<button type="button" class="rd-btn rd-btn-gold" id="rdModalOk">' + okLabel + '</button>' : '') + '</div>';
    modal.hidden = false;
    var ok = $('rdModalOk');
    if (ok) ok.addEventListener('click', function () {
      if (okFn && okFn() === false) return;
      closeModal();
    });
    box.querySelectorAll('[data-rd-close]').forEach(function (btn) {
      btn.addEventListener('click', closeModal);
    });
  }

  function apply() {
    var qState = { chip: 'all', q: state.q };
    TABS.forEach(function (tab) {
      var matched = [];
      itemsIn(tab).forEach(function (el) {
        var ok = rowMatches(attrs(el), { chip: tab, q: state.q });
        if (ok) matched.push(el);
        else el.hidden = true;
      });
      var countEl = panel.querySelector('[data-tab-count="' + tab + '"]');
      if (countEl) countEl.textContent = String(matched.length);
      var pane = document.querySelector('#tab-returns [data-pane="' + tab + '"]');
      if (tab !== state.chip) {
        if (pane) pane.hidden = true;
        return;
      }
      if (pane) pane.hidden = false;
      var windowed = DENSE[tab] ? paginate(matched.length, page, PAGE_SIZE) : { page: 1, pages: 1, start: 0, end: matched.length };
      page = windowed.page;
      matched.forEach(function (el, i) {
        el.hidden = i < windowed.start || i >= windowed.end;
      });
      if (pane) {
        pane.querySelectorAll('.rd-col').forEach(function (col) {
          var visible = Array.prototype.some.call(col.querySelectorAll('.rd-item'), function (el) { return !el.hidden; });
          var clear = col.querySelector('.rd-clear');
          if (clear) clear.hidden = visible;
        });
      }
      var empty = $('rdEmpty');
      if (empty) empty.hidden = matched.length !== 0 || tab === 'needs';
      var pager = $('rdPager');
      var range = $('rdPagerRange');
      var prev = $('rdPagerPrev');
      var next = $('rdPagerNext');
      var showPager = !!DENSE[tab] && matched.length > PAGE_SIZE;
      if (pager) pager.hidden = !showPager;
      if (range) {
        range.textContent = !showPager || !matched.length ? '' : (windowed.start + 1) + '–' + windowed.end + ' of ' + matched.length;
      }
      if (prev) prev.disabled = windowed.page <= 1;
      if (next) next.disabled = windowed.page >= windowed.pages;
    });
    panel.querySelectorAll('.rd-tab').forEach(function (btn) {
      var on = btn.getAttribute('data-tab') === state.chip;
      btn.classList.toggle('rd-tab-on', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
      if (btn.getAttribute('data-tab') === 'needs') {
        var n = parseInt((panel.querySelector('[data-tab-count="needs"]') || {}).textContent, 10) || 0;
        btn.classList.toggle('rd-tab-hot', !on && n > 0);
      }
    });
    var searchFiltered = itemsIn('all').filter(function (el) { return rowMatches(attrs(el), qState); });
    var verify = 0, owed = 0, overdue = 0;
    searchFiltered.forEach(function (el) {
      var action = el.getAttribute('data-action');
      if (action === 'verify') verify++;
      if (action === 'owed' || action === 'pending') owed++;
      if (action === 'overdue') overdue++;
    });
    panel.querySelectorAll('[data-strip-verify]').forEach(function (el) { el.textContent = String(verify); });
    panel.querySelectorAll('[data-strip-owed]').forEach(function (el) { el.textContent = String(owed); });
    panel.querySelectorAll('[data-strip-overdue]').forEach(function (el) { el.textContent = String(overdue); });
    var clearBtn = $('rdSearchClear');
    if (clearBtn) clearBtn.hidden = !state.q;
    renderBulk();
  }

  function go(tab) {
    state.chip = normalize({ chip: tab, q: state.q }).chip;
    page = 1;
    closeMenu();
    apply();
  }

  function renderBulk() {
    var bar = $('rdBulk');
    if (!bar) return;
    var rows = selectedRecords();
    if (!rows.length) {
      bar.hidden = true;
      bar.innerHTML = '';
      panel.classList.remove('rd-bulk-on');
      return;
    }
    var retOk = [], retSkip = [], refOk = [], refSkip = [];
    rows.forEach(function (r) {
      if (r.returnSkip) retSkip.push(r.name + ' — ' + r.returnSkip);
      else retOk.push(r);
      if (r.refundSkip) refSkip.push(r.name + ' — ' + r.refundSkip);
      else refOk.push(r);
    });
    bar.hidden = false;
    panel.classList.add('rd-bulk-on');
    bar.innerHTML = '<div class="rd-bulk-in"><div class="rd-bk-top"><b>' + rows.length + ' selected</b>' +
      '<button type="button" class="rd-btn rd-btn-sm" data-bulk="returned"' + (retOk.length ? '' : ' disabled') + '>Mark returned (' + retOk.length + ')</button>' +
      '<button type="button" class="rd-btn rd-btn-sm rd-btn-gold" data-bulk="refund"' + (refOk.length ? '' : ' disabled') + '>Mark deposit refunded (' + refOk.length + ')</button>' +
      '<button type="button" class="rd-btn rd-btn-sm" data-bulk="clear">Clear</button></div>' +
      '<div class="rd-bk-why">' +
      (retSkip.length ? '<div><b>Mark returned</b> will skip ' + retSkip.length + ': <em>' + esc(retSkip.join(' · ')) + '</em></div>' : '') +
      (refSkip.length ? '<div><b>Mark deposit refunded</b> will skip ' + refSkip.length + ': <em>' + esc(refSkip.join(' · ')) + '</em></div>' : '') +
      '<div>Keep / forfeit is never bulk. It needs a reason, so use More on each row.</div></div></div>';
  }

  function openBulk(kind) {
    var rows = selectedRecords();
    var ok = [], skip = [];
    rows.forEach(function (r) {
      var reason = kind === 'returned' ? r.returnSkip : r.refundSkip;
      if (reason) skip.push(r.name + ' — ' + reason);
      else ok.push(r);
    });
    if (!ok.length) {
      toast(skip.length ? 'Nothing selected can be changed.' : 'Nothing selected.');
      return;
    }
    var label = kind === 'returned' ? 'Mark returned' : 'Mark deposit refunded';
    var noun = ok.length === 1 ? 'rental' : 'rentals';
    var body = '<h3>' + label + ' for ' + ok.length + ' ' + noun + '?</h3>' +
      '<p>' + esc(ok.map(function (r) { return r.name; }).join(', ')) + ' will be updated.</p>' +
      (skip.length ? '<div class="rd-skip"><b>Skipped (' + skip.length + '), not changed:</b><br>' + skip.map(esc).join('<br>') + '</div>' : '') +
      '<p>' + (kind === 'returned'
        ? 'This marks the named customers as done and frees their account slots. Skipped rows stay as they are.'
        : 'This records the refund for the rentals named above. It does not send any money. Skipped rows stay as they are.') + '</p>';
    openModal(body, label, function () { postBulk(kind, rows); });
  }

  function postBulk(kind, rows) {
    var url = kind === 'returned' ? '/admin/returns/bulk-returned' : '/admin/returns/bulk-refunded';
    var payload = kind === 'returned'
      ? { ids: rows.map(function (r) { return r.customerId; }).filter(Boolean) }
      : { refs: rows.map(function (r) { return r.ref; }).filter(Boolean) };
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(payload)
    }).then(function (res) {
      if (!res.ok) throw new Error('bad status');
      return res.json();
    }).then(function (data) {
      var skipped = (data && data.skipped) || [];
      var done = (data && data.done) || [];
      if (!skipped.length) {
        window.location.href = '/admin?tab=returns&msg=' + (kind === 'returned' ? 'customer_updated' : 'refund_marked');
        return;
      }
      var lines = skipped.map(function (s) {
        return esc((s.name || s.ref || s.id || 'Row') + ' — ' + (s.reason || 'skipped'));
      }).join('<br>');
      openModal(
        '<h3>' + done.length + ' updated. ' + skipped.length + ' skipped.</h3>' +
        '<div class="rd-skip"><b>Not changed:</b><br>' + lines + '</div>' +
        '<p>The skipped rows were left as they were.</p>',
        'Reload',
        function () { window.location.href = '/admin?tab=returns'; }
      );
    }).catch(function () {
      toast('Could not save that. Nothing was changed.');
    });
  }

  function openKeep(el) {
    var rec = recordFrom(el);
    if (!rec.canKeep || !rec.ref) {
      toast(el.getAttribute('data-keep-skip') || 'That deposit cannot be kept from here.');
      return;
    }
    var modal = $('rdModal');
    var box = $('rdMbox');
    if (!modal || !box) return;
    box.innerHTML = '<form method="POST" action="/admin/orders/' + encodeURIComponent(rec.ref) + '/deposit-keep" data-no-dirty>' +
      '<h3 id="rdModalTitle">Keep this deposit?</h3>' +
      '<p><b>' + esc(rec.name) + '</b>' + (rec.ref ? ' · ' + esc(rec.ref) : '') + ' · ₱' + esc(rec.amount) + '</p>' +
      '<p>This stays on the record as Kept, with your note. It stops counting as owed. Nothing is sent to the customer, and it is not a refund.</p>' +
      '<label for="rdKeepReason">Reason (required)</label>' +
      '<textarea id="rdKeepReason" name="reason" data-no-dirty required maxlength="300" placeholder="Unreturned after 7 days"></textarea>' +
      '<input type="hidden" name="return_to" value="returns">' +
      '<div class="rd-mbtn"><button type="button" class="rd-btn" data-rd-close>Back</button><button type="submit" class="rd-btn rd-btn-danger">Keep the deposit</button></div></form>';
    modal.hidden = false;
    box.querySelectorAll('[data-rd-close]').forEach(function (btn) {
      btn.addEventListener('click', closeModal);
    });
    var area = $('rdKeepReason');
    var form = box.querySelector('form');
    if (form) form.addEventListener('submit', function (e) {
      if (!area || !String(area.value || '').trim()) {
        e.preventDefault();
        if (area) area.style.borderColor = '#ff8a8a';
        toast('Write a short reason first.');
      }
    });
    if (area) area.focus();
  }

  function viewOrder(ref) {
    if (!ref) return;
    if (window.switchTab) window.switchTab('orders', 'orders');
    var input = $('ocSearch');
    if (input) {
      input.value = ref;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  function copyReply(btn) {
    var item = btn.closest && btn.closest('.rd-item');
    var box = item && item.querySelector('.rd-reply');
    var text = box ? box.value : '';
    if (!text) { toast('No reply for this row.'); return; }
    var done = function () {
      var prev = btn.textContent;
      btn.textContent = 'Copied';
      toast('Copied');
      setTimeout(function () { btn.textContent = prev; }, 1600);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { fallback(text, done); });
    } else fallback(text, done);
  }

  function fallback(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('data-no-dirty', '');
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { toast('Could not copy that.'); }
    ta.remove();
  }

  function openMenu(btn) {
    var item = btn.closest && btn.closest('.rd-item');
    var pop = item && item.querySelector('.rd-pop');
    if (!pop) return;
    if (menuNode === pop) { closeMenu(); return; }
    closeMenu();
    pop._home = pop.parentNode;
    pop.hidden = false;
    pop.classList.add('rd-menu');
    document.body.appendChild(pop);
    menuNode = pop;
    var rect = btn.getBoundingClientRect();
    var w = pop.offsetWidth;
    var h = pop.offsetHeight;
    var left = Math.max(8, Math.min(window.innerWidth - w - 8, rect.right - w));
    var top = rect.bottom + 6;
    if (top + h > window.innerHeight - 8) top = Math.max(8, rect.top - h - 6);
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
  }

  panel.addEventListener('click', function (e) {
    var tab = e.target.closest && e.target.closest('.rd-tab');
    if (tab && panel.contains(tab)) { go(tab.getAttribute('data-tab')); return; }
    var goBtn = e.target.closest && e.target.closest('[data-go]');
    if (goBtn && panel.contains(goBtn)) { go(goBtn.getAttribute('data-go')); return; }
    var copy = e.target.closest && e.target.closest('[data-act="copy"]');
    if (copy && panel.contains(copy)) { closeMenu(); copyReply(copy); return; }
    var more = e.target.closest && e.target.closest('[data-act="more"]');
    if (more && panel.contains(more)) { openMenu(more); return; }
    if (e.target.id === 'rdPagerPrev') { page -= 1; apply(); }
    if (e.target.id === 'rdPagerNext') { page += 1; apply(); }
    if (e.target.id === 'rdSearchClear') {
      var search = $('rdSearch');
      if (search) search.value = '';
      state.q = '';
      page = 1;
      apply();
    }
  });

  document.addEventListener('click', function (e) {
    var bulkBtn = e.target.closest && e.target.closest('#rdBulk [data-bulk]');
    if (bulkBtn) {
      var kind = bulkBtn.getAttribute('data-bulk');
      if (kind === 'clear') { selected = {}; syncChecks(); renderBulk(); return; }
      openBulk(kind === 'returned' ? 'returned' : 'refund');
      return;
    }
    var keep = e.target.closest && e.target.closest('[data-act="keep"]');
    if (keep) {
      var item = menuNode && menuNode._home && menuNode._home.closest && menuNode._home.closest('.rd-item');
      closeMenu();
      if (item) openKeep(item);
      return;
    }
    var view = e.target.closest && e.target.closest('[data-act="view"]');
    if (view) {
      var ref = view.getAttribute('data-ref');
      closeMenu();
      viewOrder(ref);
      return;
    }
    if (menuNode && !(e.target.closest && e.target.closest('.rd-menu')) && !(e.target.closest && e.target.closest('[data-act="more"]'))) {
      closeMenu();
    }
  });

  panel.addEventListener('change', function (e) {
    var box = e.target;
    if (!box || !box.getAttribute || !box.hasAttribute('data-sel-id')) return;
    var id = box.getAttribute('data-sel-id');
    if (box.checked) selected[id] = 1;
    else delete selected[id];
    syncChecks();
    renderBulk();
  });

  var search = $('rdSearch');
  if (search) {
    search.addEventListener('input', function () {
      state.q = search.value || '';
      page = 1;
      apply();
    });
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { closeMenu(); closeModal(); }
  });

  apply();
})();
