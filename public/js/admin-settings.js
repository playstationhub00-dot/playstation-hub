// Settings tabs inside the admin shell.
//
// The page is still one document and every save posts to the same route it
// always did. This file only chooses which group is on screen, keeps the
// ?section= and #sec- links in step, and warns before a dirty group is left.
//
// The maps are required from scripts/test-settings-sections.js, so the DOM
// wiring below runs only in the browser.
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.AdminSettings = api;
  if (typeof document !== 'undefined') api.install(document);
})(typeof window !== 'undefined' ? window : global, function () {
  var SECTIONS = [
    { id: 'overview', label: 'Overview', anchors: [] },
    { id: 'themes', label: 'Top bar & themes', anchors: ['sec-themes'] },
    { id: 'announcements', label: 'Announcements', anchors: ['sec-announcements'] },
    { id: 'site', label: 'Store basics', anchors: ['sec-site', 'sec-loyalty', 'sec-password'] },
    { id: 'pricing', label: 'Prices & deposits', anchors: ['sec-promo', 'sec-game-discounts'] },
    { id: 'payments', label: 'Payments', anchors: ['sec-payments', 'sec-reminders'] },
    { id: 'alerts', label: 'Phone alerts', anchors: ['sec-alerts'] },
    { id: 'maintenance', label: 'Shrink pictures', anchors: ['sec-images'] }
  ];

  // The sticky bar always uses this sentence. The detail under it names the
  // fields. Tests and the page both look for this exact heading.
  var BAR_HEADING = 'You have unsaved changes';

  // Switches and dropdowns ask immediately. Text and numbers ask on Save,
  // with the old value and the new value in the message.
  var RISK = {
    payments: { name: 'Payments', msg: 'This changes how customers pay you. A wrong number sends their money to the wrong place.' },
    price: { name: 'Price', msg: 'This changes what customers pay. It shows on the shop as soon as you save.' },
    deposit: { name: 'Deposit', msg: 'This changes the refundable deposit on Trophy and PS4 Primary rentals.' },
    late: { name: 'Late fee', msg: 'This changes the late fee taken from the deposit for each late day.' },
    discount: { name: 'Discount', msg: 'This changes a discount, promo code, or voucher. Customers can use it as soon as you save.' },
    orders: { name: 'Orders', msg: 'When this is On, unpaid orders are cancelled for you after the hold time.' },
    security: { name: 'Security', msg: 'This changes the password you use to open admin.' },
    seats: { name: 'Seats', msg: 'This changes which seats customers can rent.' },
    maintenance: { name: 'Maintenance', msg: 'This rewrites older pictures so pages load faster. It can take a minute.' }
  };

  function fieldMatches(text, query) {
    var q = String(query || '').trim().toLowerCase();
    if (!q) return true;
    var hay = String(text || '').toLowerCase();
    var parts = q.split(/\s+/);
    for (var i = 0; i < parts.length; i++) {
      if (hay.indexOf(parts[i]) === -1) return false;
    }
    return true;
  }

  function isImmediateControl(el) {
    if (!el) return false;
    var type = String(el.type || '').toLowerCase();
    if (type === 'checkbox' || type === 'radio') return true;
    return !!(el.tagName && String(el.tagName).toUpperCase() === 'SELECT');
  }

  function riskCopy(kind) {
    var key = String(kind || '').trim().toLowerCase();
    return Object.prototype.hasOwnProperty.call(RISK, key) ? RISK[key] : null;
  }

  function changeLine(label, from, to) {
    var name = String(label || 'This setting');
    var left = from === undefined || from === null || from === '' ? '(empty)' : String(from);
    var right = to === undefined || to === null || to === '' ? '(empty)' : String(to);
    return name + ': ' + left + ' → ' + right;
  }

  // A save still redirects to /admin?tab=settings&msg=… (some older saves omit
  // the tab). The message opens the group that was just saved.
  var MSG_SECTION = {
    themes_saved: 'themes',
    themes_failed: 'themes',
    announcements_saved: 'announcements',
    announcements_invalid: 'announcements',
    announcement: 'announcements',
    settings_saved: 'site',
    logo_invalid: 'site',
    favicon_invalid: 'site',
    theme_saved: 'site',
    password_changed: 'site',
    wrong_password: 'site',
    password_mismatch: 'site',
    password_too_short: 'site',
    promo_saved: 'pricing',
    game_discounts_saved: 'pricing',
    payment_saved: 'payments',
    reminders_saved: 'payments',
    alerts_saved: 'alerts'
  };

  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // The confirm on "Optimize all images now". Heavy on purpose: it rewrites
  // older uploads on this server.
  var OPTIMIZE_CONFIRM = {
    title: 'Optimize all images now?',
    body: 'This is heavy. It rewrites older PNG and JPG uploads into smaller WebP files and can take a minute on this server. WebP files are skipped, and running it again is safe. Run it when the shop is quiet.',
    ok: 'Optimize now',
    cancel: 'Not now'
  };

  function sectionById(id) {
    var key = String(id || '').trim().toLowerCase();
    for (var i = 0; i < SECTIONS.length; i++) {
      if (SECTIONS[i].id === key) return SECTIONS[i];
    }
    return null;
  }

  function sectionForAnchor(hash) {
    var id = String(hash || '').replace(/^#/, '').trim();
    if (!id) return '';
    for (var i = 0; i < SECTIONS.length; i++) {
      if (SECTIONS[i].anchors.indexOf(id) !== -1) return SECTIONS[i].id;
    }
    return '';
  }

  function sectionForMessage(msg) {
    var key = String(msg || '').trim();
    return Object.prototype.hasOwnProperty.call(MSG_SECTION, key) ? MSG_SECTION[key] : '';
  }

  // Hash wins, then ?section=, then the save message, then Themes.
  // An old #sec-payments link still opens Payments even if section says themes.
  function resolveSection(input) {
    var src = input || {};
    var fromHash = sectionForAnchor(src.hash);
    if (fromHash) return fromHash;
    var requested = String(src.section || '').trim().toLowerCase();
    if (sectionById(requested)) return requested;
    var fromMsg = sectionForMessage(src.msg);
    if (fromMsg) return fromMsg;
    return 'themes';
  }

  // Wall-clock text for a stored Philippines-time value (YYYY-MM-DDTHH:mm).
  // Not parsed with Date, so the browser's timezone cannot shift it.
  function formatSchedule(value) {
    var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(value || '').trim());
    if (!m) return '';
    var month = Number(m[2]);
    var day = Number(m[3]);
    var hour = Number(m[4]);
    if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23) return '';
    var ap = hour >= 12 ? 'PM' : 'AM';
    var h12 = hour % 12;
    if (h12 === 0) h12 = 12;
    return day + ' ' + MONTHS[month - 1] + ' ' + m[1] + ', ' + h12 + ':' + m[5] + ' ' + ap;
  }

  function install(doc) {
    if (!doc || !doc.getElementById || doc.__adminSettingsInstalled) return;
    var shell = doc.getElementById('setShell');
    if (!shell) return;
    doc.__adminSettingsInstalled = true;

    var win = doc.defaultView || (typeof window !== 'undefined' ? window : null);
    var panels = Array.prototype.slice.call(shell.querySelectorAll('[data-set-panel]'));
    var tabs = Array.prototype.slice.call(shell.querySelectorAll('[data-set-tab]'));
    var bar = doc.getElementById('setDirty');
    var barText = doc.getElementById('setDirtyText');
    var barTitle = doc.getElementById('setDirtyTitle');
    var openId = 'themes';
    var initial = new WeakMap();
    var lastForm = null;
    var saving = false;
    var msgUsed = false;

    function sectionLabel(id) {
      var row = sectionById(id);
      return row ? row.label : 'Settings';
    }

    function activePanel() {
      var named = shell.querySelector('[data-set-panel="' + openId + '"]');
      if (named) return named;
      if (!panels.length) return shell;
      return null;
    }

    function tabIs(id) {
      var tab = doc.getElementById('tab-' + id);
      return !!(tab && tab.classList.contains('active'));
    }

    // The group the owner is looking at. Other admin tabs (Site content,
    // Loyalty, and so on) carry their own settings root.
    function activeBox() {
      if (!doc.getElementById('tab-settings') || tabIs('settings')) return activePanel() || shell;
      var nodes = doc.querySelectorAll('[data-settings-ui]');
      for (var i = 0; i < nodes.length; i++) {
        if (nodes[i] === shell) continue;
        var panel = nodes[i].closest && nodes[i].closest('.tab-panel');
        if (panel && !panel.classList.contains('active')) continue;
        return nodes[i];
      }
      return activePanel() || shell;
    }

    function boxLabel(box) {
      if (box && box.getAttribute) {
        var panelId = box.getAttribute('data-set-panel');
        if (panelId) return sectionLabel(panelId);
        var titled = box.closest ? box.closest('[data-set-title]') : null;
        if (titled && titled.getAttribute('data-set-title')) return titled.getAttribute('data-set-title');
        if (box.getAttribute('data-set-title')) return box.getAttribute('data-set-title');
      }
      return sectionLabel(openId);
    }

    function inSettings(node) {
      if (!node) return false;
      if (shell && shell.contains(node)) return true;
      return !!(node.closest && node.closest('[data-settings-ui]'));
    }

    function scopeOf(form) {
      if (!form || !form.closest) return activeBox();
      return form.closest('[data-set-panel]') || form.closest('[data-settings-ui]') || shell;
    }

    function formsIn(panel) {
      if (!panel) return [];
      return Array.prototype.slice.call(panel.querySelectorAll('form'));
    }

    function clean(s) {
      return String(s || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    }

    function fieldLabel(el) {
      var marked = el.closest && el.closest('[data-set-label]');
      if (marked && marked.getAttribute('data-set-label')) return clean(marked.getAttribute('data-set-label'));
      var aria = el.getAttribute && el.getAttribute('aria-label');
      if (aria && aria.trim()) return clean(aria);
      var wrap = el.closest && el.closest('.form-group, .pm-field, .oq-alert-row');
      if (!wrap) return 'This field';
      var named = wrap.querySelector('.oq-alert-name');
      if (named) return clean(named.textContent);
      var lab = wrap.querySelector('label');
      if (lab) {
        var full = clean(lab.textContent);
        var clone = lab.cloneNode(true);
        Array.prototype.forEach.call(clone.querySelectorAll('span'), function (span) { span.remove(); });
        var short = clean(clone.textContent);
        if (short) return short;
        if (full) return full;
      }
      var span = wrap.querySelector('span');
      if (span) return clean(span.textContent);
      return 'This field';
    }

    function keepInput(el) {
      if (!el.name || !el.form || !el.form.querySelector) return null;
      return el.form.querySelector('[name="' + String(el.name).replace(/"/g, '') + '_keep"]');
    }

    // Search boxes, filter controls, and the text field a searchable dropdown
    // adds on top of a real <select> are not settings. Neither is anything
    // the page marks data-no-dirty.
    function tracked(el) {
      if (!el || !el.form || !inSettings(el.form)) return false;
      var type = String(el.type || '').toLowerCase();
      if (type === 'hidden' || type === 'button' || type === 'submit' || type === 'reset' || type === 'search' || type === 'image') return false;
      if (el.hasAttribute && (el.hasAttribute('data-no-dirty') || el.hasAttribute('data-ss-skip'))) return false;
      if (el.closest && el.closest('[data-no-dirty]')) return false;
      if (el.classList && (el.classList.contains('ss-input') || el.classList.contains('gm-search') || el.classList.contains('set-q'))) return false;
      var id = el.id || '';
      if (/^(adminSearch|gdtSearch|gmSearch|gmPlatform|gmSort|loyaltySearch|accSearch|blastSearch|oqSearch|accGameSearch)$/.test(id)) return false;
      return true;
    }

    // Numbers, line endings, and an empty box should compare equal when the
    // owner has not really changed them. "10.0" and "10" are the same price.
    function normValue(el) {
      var v = el.value == null ? '' : String(el.value).replace(/\r\n/g, '\n');
      if (String(el.type || '') === 'number') {
        if (v.trim() === '') return '';
        var n = Number(v);
        if (!isNaN(n)) return String(n);
      }
      return v;
    }

    function snapOf(el) {
      return {
        value: normValue(el),
        checked: !!el.checked,
        files: el.type === 'file' && el.files ? el.files.length : 0
      };
    }

    function changed(el) {
      if (!tracked(el)) return false;
      var snap = initial.get(el);
      if (!snap) return false;
      if (el.type === 'file') return ((el.files && el.files.length) || 0) !== snap.files;
      var keep = keepInput(el);
      if (keep) {
        var keepSnap = initial.get(keep);
        var keepWas = keepSnap ? keepSnap.value : keep.value;
        if (keep.value !== keepWas) return true;
      }
      if (el.type === 'checkbox' || el.type === 'radio') return !!el.checked !== snap.checked;
      return normValue(el) !== snap.value;
    }

    function collect(container) {
      var names = [];
      if (!container || !container.querySelectorAll) return names;
      var list = container.tagName === 'FORM'
        ? container.querySelectorAll('input, textarea, select')
        : container.querySelectorAll('form input, form textarea, form select');
      Array.prototype.forEach.call(list, function (el) {
        if (!changed(el)) return;
        var label = fieldLabel(el);
        if (label && names.indexOf(label) === -1) names.push(label);
      });
      return names;
    }

    // Only the settings the owner can see right now. Orders, the dashboard,
    // and the other record pages have no settings forms, so they never count
    // as dirty — a hidden settings form must not nag them.
    function visibleSettingsRoots() {
      if (shell && !doc.getElementById('tab-settings')) return [shell];
      var tab = doc.querySelector('.tab-panel.active');
      if (!tab) return [];
      if (tab.id === 'tab-settings') {
        var panel = activePanel();
        return panel ? [panel] : [];
      }
      var found = [];
      Array.prototype.forEach.call(tab.querySelectorAll('[data-settings-ui]'), function (node) {
        if (node !== shell) found.push(node);
      });
      return found;
    }

    function visibleDirty() {
      var names = [];
      visibleSettingsRoots().forEach(function (root) {
        collect(root).forEach(function (name) {
          if (names.indexOf(name) === -1) names.push(name);
        });
      });
      return names;
    }

    function anyDirty() {
      return visibleDirty().length > 0;
    }

    function previewNames(names) {
      var shown = names.slice(0, 3).join(', ');
      if (names.length > 3) shown += ', and ' + (names.length - 3) + ' more';
      return shown;
    }

    function remember(scope, force) {
      if (!scope || !scope.querySelectorAll) return;
      Array.prototype.forEach.call(scope.querySelectorAll('input, textarea, select'), function (el) {
        var keepish = el.type === 'hidden' && /_keep$/.test(el.name || '');
        if (!keepish && !tracked(el)) return;
        if (force || !initial.has(el)) initial.set(el, snapOf(el));
      });
    }

    function rememberAll(force) {
      var seen = [];
      function once(root) {
        if (!root || seen.indexOf(root) !== -1) return;
        seen.push(root);
        remember(root, force);
      }
      once(shell);
      Array.prototype.forEach.call(doc.querySelectorAll('[data-settings-ui]'), once);
    }

    function refreshDates(scope) {
      Array.prototype.forEach.call(scope.querySelectorAll('input[type="datetime-local"]'), function (input) {
        if (input._setDateUpdate) input._setDateUpdate();
      });
    }

    function restore(form) {
      Array.prototype.forEach.call(form.querySelectorAll('input, textarea, select'), function (el) {
        var snap = initial.get(el);
        if (!snap) return;
        if (el.type === 'file') {
          try { el.value = ''; } catch (e) { /* a locked file input can refuse */ }
          return;
        }
        if (el.type === 'checkbox' || el.type === 'radio') el.checked = snap.checked;
        else el.value = snap.value;
        paintSwitch(el);
      });
      refreshDates(form);
      if (form._psPlusSync) form._psPlusSync();
    }

    function decorateDates(scope) {
      Array.prototype.forEach.call(scope.querySelectorAll('input[type="datetime-local"]'), function (input) {
        if (input.getAttribute('data-set-date') === '1') return;
        input.setAttribute('data-set-date', '1');
        var row = doc.createElement('div');
        row.className = 'set-date-row';
        var box = doc.createElement('div');
        box.className = 'set-date';
        var face = doc.createElement('span');
        face.className = 'set-date-face';
        var clear = doc.createElement('button');
        clear.type = 'button';
        clear.className = 'set-date-clear';
        clear.textContent = 'Clear';
        var parent = input.parentNode;
        parent.insertBefore(row, input);
        box.appendChild(face);
        box.appendChild(input);
        row.appendChild(box);
        row.appendChild(clear);
        function update() {
          var pretty = formatSchedule(input.value);
          face.textContent = pretty || 'No date set';
          face.classList.toggle('is-empty', !pretty);
          clear.hidden = !input.value;
        }
        input.addEventListener('change', update);
        input.addEventListener('input', update);
        clear.addEventListener('click', function () {
          input.value = '';
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
          update();
        });
        input._setDateUpdate = update;
        update();
      });
    }

    function paintSwitch(input) {
      if (!input || input.type !== 'checkbox') return;
      var host = (input.closest && input.closest('label')) || input.parentNode;
      if (!host) return;
      var txt = host.querySelector('.set-sw-txt');
      if (!txt && host.parentNode) txt = host.parentNode.querySelector('.set-sw-txt');
      if (!txt) {
        txt = doc.createElement('span');
        txt.className = 'set-sw-txt';
        if (host.classList && (host.classList.contains('set-sw') || host.classList.contains('pm-toggle') || host.classList.contains('toggle-switch') || host.classList.contains('oq-alert-row'))) {
          host.appendChild(txt);
        } else if (input.parentNode) {
          input.parentNode.appendChild(txt);
        }
      }
      if (!txt) return;
      txt.textContent = input.checked ? 'On' : 'Off';
      txt.classList.toggle('on', !!input.checked);
    }

    function paintChanged(box) {
      if (!box || !box.querySelectorAll) return;
      Array.prototype.forEach.call(box.querySelectorAll('[data-set-field]'), function (row) {
        var dirty = false;
        Array.prototype.forEach.call(row.querySelectorAll('input, textarea, select'), function (el) {
          if (changed(el)) dirty = true;
        });
        row.classList.toggle('set-changed', dirty);
      });
    }

    function refreshBar() {
      if (!bar || !barText) return;
      var names = visibleDirty();
      bar.hidden = names.length === 0;
      if (barTitle) barTitle.textContent = BAR_HEADING;
      if (!names.length) return;
      var n = names.length;
      var box = visibleSettingsRoots()[0];
      barText.textContent = n + (n === 1 ? ' setting changed on ' : ' settings changed on ') + boxLabel(box)
        + ' (' + previewNames(names) + ').';
      visibleSettingsRoots().forEach(paintChanged);
    }

    function writeUrl(id, anchor) {
      if (!doc.getElementById('tab-settings')) return;
      if (!win || !win.history || !win.location) return;
      var params = new URLSearchParams(win.location.search);
      params.set('tab', 'settings');
      params.delete('msg');
      params.set('section', id);
      var hash = '';
      if (anchor && sectionForAnchor(anchor) === id) hash = '#' + anchor;
      win.history.replaceState({}, '', '/admin?' + params.toString() + hash);
    }

    function settingsOn() {
      var tab = doc.getElementById('tab-settings');
      return !!(tab && tab.classList.contains('active'));
    }

    function showSection(id, opts) {
      opts = opts || {};
      if (!panels.length) return;
      if (!sectionById(id)) id = 'themes';
      if (!opts.force && id !== openId && collect(activePanel()).length) {
        confirmLeave(function () {
          showSection(id, {
            force: true,
            anchor: opts.anchor,
            scroll: opts.scroll,
            write: opts.write
          });
        }, opts.onStay || null);
        return;
      }
      openId = id;
      panels.forEach(function (panel) {
        panel.hidden = panel.getAttribute('data-set-panel') !== id;
      });
      var activeTab = null;
      var wanted = (opts.anchor && sectionForAnchor(opts.anchor) === id) ? opts.anchor : ((sectionById(id) && sectionById(id).anchors[0]) || '');
      tabs.forEach(function (tab) {
        var on = tab.getAttribute('data-set-tab') === id;
        if (on) {
          var href = tab.getAttribute('href') || '';
          var hash = href.indexOf('#') === -1 ? '' : href.slice(href.indexOf('#') + 1);
          if (wanted && hash && hash !== wanted) on = false;
        }
        tab.classList.toggle('set-tab-on', on);
        if (tab.setAttribute) tab.setAttribute('aria-selected', on ? 'true' : 'false');
        if (on) activeTab = tab;
      });
      // Keep the selected tab in view when the row scrolls sideways on a phone.
      if (activeTab && activeTab.parentElement) {
        var scroller = activeTab.parentElement;
        var left = activeTab.offsetLeft - 8;
        if (scroller.scrollLeft > left || scroller.scrollLeft + scroller.clientWidth < left + activeTab.offsetWidth) {
          scroller.scrollLeft = Math.max(0, left - 8);
        }
      }
      if (opts.write !== false) writeUrl(id, opts.anchor || '');
      refreshBar();
      if (shell._setMenuLabel) shell._setMenuLabel();
      if (opts.scroll && opts.anchor && sectionForAnchor(opts.anchor) === id) {
        var target = doc.getElementById(opts.anchor);
        if (target && target.scrollIntoView) {
          setTimeout(function () { target.scrollIntoView({ block: 'start' }); }, 30);
        }
      }
    }

    function confirmLeave(onYes, onNo) {
      var names = visibleDirty();
      if (!names.length) names = collect(activePanel());
      var n = names.length;
      var body = n
        ? (n + ' unsaved change' + (n === 1 ? '' : 's') + ' on ' + sectionLabel(openId)
          + ' (' + previewNames(names) + '). Leaving does not save them, and a reload loses them.')
        : 'This tab has unsaved edits. Leaving does not save them.';
      var opts = {
        title: 'Leave without saving?',
        body: body,
        ok: 'Leave without saving',
        cancel: 'Stay on this tab'
      };
      var ask = win && win.adminConfirmAsk;
      function finish(yes) {
        if (yes) { if (onYes) onYes(); }
        else if (onNo) onNo();
      }
      if (typeof ask !== 'function') {
        finish(win && typeof win.confirm === 'function' ? win.confirm(body) : false);
        return;
      }
      ask(opts).then(function (yes) { finish(!!yes); });
    }

    function readHash() {
      if (!win || !win.location) return '';
      return String(win.location.hash || '').replace(/^#/, '');
    }

    // opts.write === false on the first pass, before the page script has read
    // ?msg= for its toast. Later passes write ?section= and keep the group
    // the owner was already on when the URL does not name one.
    function syncFromUrl(opts) {
      opts = opts || {};
      if (!win || !win.location) return;
      var params = new URLSearchParams(win.location.search);
      var rawMsg = shell.getAttribute('data-msg') || params.get('msg') || '';
      var active = settingsOn();
      var tabIsSettings = params.get('tab') === 'settings';
      if (!active && !tabIsSettings && (msgUsed || !sectionForMessage(rawMsg))) return;

      var hash = opts.anchor ? String(opts.anchor).replace(/^#/, '') : readHash();
      var fromHash = sectionForAnchor(hash);
      var query = String(params.get('section') || '').trim().toLowerCase();
      var fromQuery = sectionById(query) ? query : '';
      var msg = msgUsed ? '' : rawMsg;
      if (msg) msgUsed = true;
      var fromMsg = sectionForMessage(msg);
      var id = fromHash || fromQuery || fromMsg;
      if (!id) id = (active || tabIsSettings) ? openId : 'themes';

      showSection(id, {
        force: true,
        anchor: hash,
        scroll: !!(opts.scroll !== false && active && fromHash),
        write: opts.write === false ? false : !!(active || tabIsSettings)
      });
    }

    var riskLock = false;

    function escHtml(s) {
      return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
      });
    }

    function riskKind(el) {
      if (!el || !el.getAttribute) return '';
      var own = el.getAttribute('data-set-risk');
      if (own) return String(own).toLowerCase();
      var node = el.closest && el.closest('[data-set-risk]');
      return node ? String(node.getAttribute('data-set-risk') || '').toLowerCase() : '';
    }

    function shownValue(el, value) {
      if (!el) return value === '' || value == null ? '(empty)' : String(value);
      if (el.type === 'checkbox' || el.type === 'radio') return value ? 'On' : 'Off';
      if (el.tagName === 'SELECT' && el.options) {
        for (var i = 0; i < el.options.length; i++) {
          if (el.options[i].value === value) return String(el.options[i].textContent || value).replace(/\s+/g, ' ').trim();
        }
      }
      if (value === '' || value == null) return '(empty)';
      return String(value);
    }

    function riskyText(form) {
      var rows = [];
      if (!form || !form.querySelectorAll) return rows;
      Array.prototype.forEach.call(form.querySelectorAll('input, textarea, select'), function (el) {
        if (!changed(el)) return;
        if (!riskCopy(riskKind(el)) || isImmediateControl(el)) return;
        var snap = initial.get(el);
        var label = fieldLabel(el);
        if (el.type === 'password') rows.push(label + ': will be changed (kept hidden)');
        else if (el.type === 'file') rows.push(label + ': a new file will be saved');
        else rows.push(changeLine(label, shownValue(el, snap.value), shownValue(el, el.value)));
      });
      return rows;
    }

    function maybeRisk(el) {
      if (riskLock || !el || !changed(el)) return;
      var copy = riskCopy(riskKind(el));
      if (!copy || !isImmediateControl(el)) return;
      var snap = initial.get(el);
      var from = (el.type === 'checkbox' || el.type === 'radio') ? (snap.checked ? 'On' : 'Off') : shownValue(el, snap.value);
      var to = (el.type === 'checkbox' || el.type === 'radio') ? (el.checked ? 'On' : 'Off') : shownValue(el, el.value);
      var opts = {
        title: 'Careful: ' + copy.name + ' change',
        body: copy.msg + ' ' + changeLine(fieldLabel(el), from, to) + ' You can still press Discard before saving.',
        ok: 'Yes, change it',
        cancel: 'Cancel'
      };
      function undo() {
        riskLock = true;
        if (el.type === 'checkbox' || el.type === 'radio') el.checked = snap.checked;
        else el.value = snap.value;
        paintSwitch(el);
        if (el.form) syncPsPlus(el.form);
        riskLock = false;
        refreshBar();
      }
      var ask = win && win.adminConfirmAsk;
      if (typeof ask !== 'function') {
        if (!(win && win.confirm && win.confirm(opts.body))) undo();
        return;
      }
      ask(opts).then(function (yes) { if (!yes) undo(); });
    }

    function fieldBlob(el) {
      var help = el.querySelector ? el.querySelector('.set-help, .set-hint') : null;
      return [
        el.getAttribute ? el.getAttribute('data-set-label') : '',
        el.getAttribute ? el.getAttribute('data-set-alias') : '',
        help ? help.textContent : '',
        el.textContent || ''
      ].join(' ');
    }

    function indexFields(root) {
      if (!root || !root.querySelectorAll) return;
      Array.prototype.forEach.call(root.querySelectorAll('.form-group, .pm-field, .oq-alert-row, .set-field'), function (el) {
        if (!el.getAttribute('data-set-field')) el.setAttribute('data-set-field', '1');
        if (!el.getAttribute('data-set-label')) {
          var lab = el.querySelector('label, .oq-alert-name, .set-flabel');
          var text = lab ? String(lab.textContent || '').replace(/\s+/g, ' ').trim() : '';
          if (text) el.setAttribute('data-set-label', text.slice(0, 80));
        }
      });
    }

    function upgradeSwitches(root) {
      if (!root || !root.querySelectorAll) return;
      Array.prototype.forEach.call(root.querySelectorAll('input[type="checkbox"]'), function (input) {
        if (input.closest && input.closest('.set-checks, .set-ticks, .mask-field')) return;
        var host = input.closest && input.closest('label, .oq-alert-row, .pm-toggle, .set-sw, .toggle-switch');
        if (!host) return;
        // A row of several tick boxes stays as tick boxes.
        if (host.querySelectorAll('input[type="checkbox"]').length > 1 && !host.classList.contains('set-sw')) return;
        if (!host.querySelector('.set-sw-track') && !host.classList.contains('toggle-switch')) {
          var track = doc.createElement('span');
          track.className = 'set-sw-track';
          track.innerHTML = '<i></i>';
          if (input.nextSibling) host.insertBefore(track, input.nextSibling);
          else host.appendChild(track);
        }
        paintSwitch(input);
      });
    }

    function syncPsPlus(scope) {
      var root = scope && scope.querySelector ? scope : doc;
      var box = root.querySelector ? root.querySelector('[data-psplus-prices]') : null;
      if (!box && scope && scope.closest) box = scope.closest('[data-psplus-prices]');
      if (!box) return;
      var sw = box.querySelector('[name="use_new_games"]');
      var own = box.querySelector('[data-psplus-own]');
      var note = box.querySelector('[data-psplus-note]');
      if (!sw || !own) return;
      var on = !!sw.checked;
      own.classList.toggle('set-dim', on);
      Array.prototype.forEach.call(own.querySelectorAll('input'), function (el) { el.readOnly = on; });
      if (note) note.hidden = !on;
    }

    function valOf(scope, name) {
      var el = scope.querySelector('[name="' + name + '"]');
      if (!el) return '';
      if (el.type === 'checkbox') return el.checked ? '1' : '';
      return el.value || '';
    }

    function updatePreviews(scope) {
      if (!scope || !scope.querySelectorAll) return;
      Array.prototype.forEach.call(scope.querySelectorAll('[data-set-preview]'), function (box) {
        var form = box.closest('form') || scope;
        var kind = box.getAttribute('data-set-preview');
        var html = '';
        if (kind === 'topbar') {
          var text = valOf(form, 'promo_text') || 'Your top bar sentence shows here';
          var code = valOf(form, 'promo_code');
          var mode = valOf(form, 'promo_mode');
          var line = escHtml(text);
          if (code && text.indexOf(code) !== -1) line = line.replace(escHtml(code), '<span class="set-codechip">' + escHtml(code) + '</span>');
          html = mode === 'off'
            ? '<div class="set-pv-off">Hidden. The sentence is off.</div>'
            : '<div class="set-tb">' + line + '</div>';
          html += '<p class="set-pv-foot">Customers see this in the top bar.</p>';
        } else if (kind === 'popup') {
          var on = !!valOf(form, 'enabled');
          var link = valOf(form, 'link_url') || '/browse';
          html = '<div class="set-phone"><div class="set-pop' + (on ? '' : ' is-off') + '"><div class="set-pop-img">Picture</div><div class="set-pop-btn">Open</div><div class="set-pop-fine">' + escHtml(link) + '</div></div></div>';
          html += '<p class="set-pv-foot">' + (on ? 'New visitors see this once on the homepage.' : 'Off. Visitors do not see this.') + '</p>';
        } else if (kind === 'home') {
          html = '<div class="set-hp"><h4>' + escHtml(valOf(form, 'home_tagline') || 'Main tagline') + '</h4>'
            + '<p>' + escHtml(valOf(form, 'home_new_intro') || '') + '</p>'
            + '<p><b>1.</b> ' + escHtml(valOf(form, 'home_how_1_title') || 'Step 1') + '</p>'
            + '<p><b>2.</b> ' + escHtml(valOf(form, 'home_how_2_title') || 'Step 2') + '</p>'
            + '<p><b>3.</b> ' + escHtml(valOf(form, 'home_how_3_title') || 'Step 3') + '</p></div>';
          html += '<p class="set-pv-foot">A short look at the homepage.</p>';
        } else if (kind === 'banner') {
          var live = !!valOf(form, 'enabled');
          html = '<div class="set-ban' + (live ? '' : ' is-off') + '"><span class="lbl">' + escHtml(valOf(form, 'label') || 'Label') + '</span><h4>'
            + escHtml(valOf(form, 'title') || 'Title') + '</h4><p>' + escHtml(valOf(form, 'text') || 'Message') + '</p></div>';
          html += '<p class="set-pv-foot">' + (live ? 'Homepage banner, when that place is ticked.' : 'Off. Customers do not see it.') + '</p>';
        } else if (kind === 'bell') {
          var bellOn = form.querySelector('[name="place_bell"]');
          html = '<div class="set-bellpv"><div class="bh">What\'s New</div><div class="set-bi"><div><b>'
            + escHtml((valOf(form, 'icon') ? valOf(form, 'icon') + ' ' : '') + (valOf(form, 'title') || 'Title'))
            + '</b><small>' + escHtml(valOf(form, 'text') || 'Message') + '</small></div></div></div>';
          html += '<p class="set-pv-foot">' + (bellOn && bellOn.checked ? 'This can show in the bell.' : 'The bell tick is off, so this stays out of the bell.') + '</p>';
        } else if (kind === 'sale') {
          var base = Number(box.getAttribute('data-base')) || 200;
          var pctOn = form.querySelector('[name="percent_enabled"]');
          var campOn = form.querySelector('[name="enabled"]');
          var pct = Number(valOf(form, 'tier_regular')) || 0;
          var active = pctOn && pctOn.checked && (!campOn || campOn.checked);
          var pay = active ? Math.round(base * (1 - Math.min(100, Math.max(0, pct)) / 100)) : base;
          var sample = box.getAttribute('data-sample') || 'Example';
          html = '<table class="set-sale"><tr><th>' + escHtml(sample) + '</th><th>Customer pays</th></tr><tr><td>'
            + (active && pct ? '<s>₱' + base + '</s>' : '₱' + base) + '</td><td class="pay">₱' + pay
            + (active && pct ? ' (-' + pct + '%)' : '') + '</td></tr></table>';
          html += '<p class="set-pv-foot">Non-Trophy weekly. The deposit is never discounted.</p>';
        }
        if (html) box.innerHTML = html;
      });
    }

    function wireSearch(root) {
      if (!root || !root.querySelector) return;
      var input = root.querySelector('.set-q');
      if (!input || input.getAttribute('data-set-wired') === '1') return;
      input.setAttribute('data-set-wired', '1');
      var clearBtn = root.querySelector('.set-q-clear');
      var hits = doc.createElement('div');
      hits.className = 'set-hits';
      hits.hidden = true;
      input.parentNode.appendChild(hits);
      function allFields() {
        return Array.prototype.slice.call(doc.querySelectorAll('[data-set-field]'));
      }
      function run() {
        var q = input.value.trim();
        if (clearBtn) clearBtn.hidden = !q;
        var fields = allFields();
        fields.forEach(function (el) {
          var show = !q || fieldMatches(fieldBlob(el), q);
          el.classList.toggle('set-filter-hide', !!(q && !show));
          if (q && show) {
            var det = el.closest('details');
            if (det) det.open = true;
            var card = el.closest('.adm-card, .set-card, .ann-card, .form-card');
            if (card) card.classList.remove('set-filter-hide');
          }
        });
        if (!q) {
          hits.hidden = true;
          hits.innerHTML = '';
          doc.querySelectorAll('.adm-card.set-filter-hide, .set-card.set-filter-hide').forEach(function (c) { c.classList.remove('set-filter-hide'); });
          return;
        }
        var found = fields.filter(function (el) { return fieldMatches(fieldBlob(el), q); }).slice(0, 8);
        hits.innerHTML = '';
        if (!found.length) {
          hits.hidden = false;
          hits.innerHTML = '<div class="set-hit-btn"><b>No setting matches</b><small>Try GCash, deposit, or hours</small></div>';
          return;
        }
        found.forEach(function (el) {
          var btn = doc.createElement('button');
          btn.type = 'button';
          btn.className = 'set-hit-btn';
          var where = '';
          var tab = el.closest('.tab-panel');
          if (tab && tab.id) where = tab.id.replace(/^tab-/, '');
          var label = el.getAttribute('data-set-label') || 'Setting';
          btn.innerHTML = '<b>' + escHtml(label) + '</b><small>' + escHtml(where) + '</small>';
          btn.addEventListener('click', function () { jumpTo(el); hits.hidden = true; });
          hits.appendChild(btn);
        });
        hits.hidden = false;
      }
      input.addEventListener('input', run);
      input.addEventListener('focus', run);
      if (clearBtn) clearBtn.addEventListener('click', function () { input.value = ''; run(); input.focus(); });
      doc.addEventListener('click', function (e) {
        if (!root.contains(e.target)) hits.hidden = true;
      });
    }

    function jumpTo(el) {
      if (!el) return;
      var tab = el.closest('.tab-panel');
      if (tab && tab.id && win && typeof win.switchTab === 'function' && !tab.classList.contains('active')) {
        var name = tab.id.replace(/^tab-/, '');
        var navBtn = doc.querySelector('[data-tab="' + name + '"]');
        var nav = navBtn && navBtn.getAttribute('data-nav') ? navBtn.getAttribute('data-nav') : name;
        win.switchTab(name, nav);
      }
      var gm = el.closest('[data-gm-panel]');
      if (gm) {
        var key = gm.getAttribute('data-gm-panel');
        Array.prototype.forEach.call(doc.querySelectorAll('[data-gm-panel]'), function (p) {
          p.hidden = p.getAttribute('data-gm-panel') !== key;
        });
        Array.prototype.forEach.call(doc.querySelectorAll('[data-gm-subtab]'), function (b) {
          var on = b.getAttribute('data-gm-subtab') === key;
          b.classList.toggle('gm-subtab-on', on);
          if (b.setAttribute) b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
      }
      var setPanel = el.closest('[data-set-panel]');
      if (setPanel && panels.length) {
        showSection(setPanel.getAttribute('data-set-panel'), { anchor: el.id || '', scroll: false, write: true });
      }
      var det = el.closest('details');
      if (det) det.open = true;
      var ui = el.closest('[data-settings-ui]');
      if (ui) ui.classList.remove('set-nav-open');
      setTimeout(function () { if (el.scrollIntoView) el.scrollIntoView({ block: 'center' }); }, 40);
    }

    function wireDrawer(root) {
      if (!root || root.getAttribute('data-drawer') === '1') return;
      root.setAttribute('data-drawer', '1');
      var btn = root.querySelector('.set-menu-btn');
      var side = root.querySelector('.set-side, .set-tabs');
      if (!btn || !side) return;
      var backdrop = doc.createElement('div');
      backdrop.className = 'set-nav-backdrop';
      root.insertBefore(backdrop, root.firstChild);
      function label() {
        var on = side.querySelector('.set-tab-on') || side.querySelector('[aria-current="true"]');
        var cur = btn.querySelector('.set-menu-cur');
        if (cur) cur.textContent = on ? String(on.textContent || '').replace(/\s+/g, ' ').trim() : 'Choose a group';
      }
      function open(on) { root.classList.toggle('set-nav-open', !!on); }
      btn.addEventListener('click', function () { open(!root.classList.contains('set-nav-open')); });
      backdrop.addEventListener('click', function () { open(false); });
      side.addEventListener('click', function (e) {
        var link = e.target && e.target.closest && e.target.closest('a, button');
        if (link) { label(); open(false); }
      });
      label();
      root._setMenuLabel = label;
    }

    function prepare(root) {
      if (!root) return;
      indexFields(root);
      upgradeSwitches(root);
      decorateDates(root);
      remember(root);
      syncPsPlus(root);
      var form = root.querySelector && root.querySelector('form');
      if (form) form._psPlusSync = function () { syncPsPlus(root); };
      updatePreviews(root);
      wireSearch(root);
      wireDrawer(root);
    }

    prepare(shell);
    Array.prototype.forEach.call(doc.querySelectorAll('[data-settings-ui]'), function (root) {
      if (root !== shell) prepare(root);
    });

    shell.addEventListener('click', function (e) {
      var tab = e.target && e.target.closest && e.target.closest('[data-set-tab]');
      if (!tab || !shell.contains(tab)) return;
      e.preventDefault();
      var href = tab.getAttribute('href') || '';
      var hash = href.indexOf('#') === -1 ? '' : href.slice(href.indexOf('#') + 1);
      showSection(tab.getAttribute('data-set-tab'), { anchor: hash, scroll: true, write: true });
    });

    var userTouched = false;
    var focusedEl = null;

    // Password managers and some dropdown scripts fill fields after the
    // first snapshot. That is not the owner typing. A real keystroke or a
    // click on a control they focused still counts.
    function isAutofillEvent(e) {
      if (!e || !e.target) return false;
      var kind = e.inputType || '';
      if (kind === 'insertReplacementText' || kind === 'insertFromAutocomplete') return true;
      var type = String(e.target.type || '');
      if ((type === 'password' || type === 'email') && e.target !== focusedEl && !userTouched) return true;
      return false;
    }

    function onEdit(e) {
      var el = e.target;
      if (!el || !el.form || !inSettings(el.form)) return;
      if (!tracked(el)) return;
      if (isAutofillEvent(e)) {
        initial.set(el, snapOf(el));
        var keep = keepInput(el);
        if (keep) initial.set(keep, snapOf(keep));
        refreshBar();
        return;
      }
      userTouched = true;
      lastForm = el.form;
      if (e.type === 'change') maybeRisk(el);
      paintSwitch(el);
      syncPsPlus(el.form);
      updatePreviews(scopeOf(el.form));
      refreshBar();
    }
    doc.addEventListener('focusin', function (e) {
      if (e.target && tracked(e.target)) focusedEl = e.target;
    });
    doc.addEventListener('input', onEdit);
    doc.addEventListener('change', onEdit);

    // Take the baseline again once searchable dropdowns, previews, and
    // autofill have written their values. Stop once the owner has edited.
    function settle() {
      if (userTouched) return;
      rememberAll(true);
      refreshBar();
    }
    if (win) {
      setTimeout(settle, 0);
      win.addEventListener('load', settle);
      setTimeout(settle, 400);
      setTimeout(settle, 1200);
    }

    if (bar) {
      var discardBtn = doc.getElementById('setDirtyDiscard');
      var saveBtn = doc.getElementById('setDirtySave');
      if (discardBtn) {
        discardBtn.addEventListener('click', function () {
          formsIn(activePanel()).forEach(restore);
          refreshBar();
        });
      }
      if (saveBtn) {
        saveBtn.addEventListener('click', function () {
          var forms = formsIn(activeBox()).filter(function (form) { return collect(form).length; });
          if (!forms.length) return;
          var form = lastForm && forms.indexOf(lastForm) !== -1 ? lastForm : forms[0];
          if (typeof form.requestSubmit === 'function') form.requestSubmit();
          else form.submit();
        });
      }
    }

    doc.addEventListener('submit', function (e) {
      var form = e.target;
      if (!form || form.tagName !== 'FORM' || !inSettings(form)) return;
      if (form.getAttribute('data-settings-bypass') === '1') {
        form.removeAttribute('data-settings-bypass');
        saving = true;
        return;
      }
      var action = form.getAttribute('action') || '';
      if (form.getAttribute('data-risk-ok') === '1') {
        form.removeAttribute('data-risk-ok');
      } else {
        var risky = riskyText(form);
        if (risky.length) {
          e.preventDefault();
          e.stopPropagation();
          var riskOpts = {
            title: risky.length === 1 ? 'Please check this change' : ('Please check ' + risky.length + ' changes'),
            body: 'These change money, a discount, or how customers pay. ' + risky.join(' '),
            ok: 'Yes, save them',
            cancel: 'Go back'
          };
          function goRisk() {
            form.setAttribute('data-risk-ok', '1');
            if (typeof form.requestSubmit === 'function') form.requestSubmit();
            else form.submit();
          }
          var riskAsk = win && win.adminConfirmAsk;
          if (typeof riskAsk !== 'function') {
            if (win && win.confirm && win.confirm(riskOpts.title + ' ' + riskOpts.body)) goRisk();
            return;
          }
          riskAsk(riskOpts).then(function (yes) { if (yes) goRisk(); });
          return;
        }
      }
      if (win && win.AdminConfirm && win.AdminConfirm.classifyAdminAction(action)) return;
      var others = formsIn(scopeOf(form)).filter(function (other) {
        return other !== form && collect(other).length;
      });
      if (!others.length) {
        saving = true;
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      var opts = {
        title: 'Save this form only?',
        body: 'Another form on this tab still has unsaved edits. Saving reloads the page and those edits will be lost.',
        ok: 'Save this form',
        cancel: 'Stay'
      };
      function go() {
        saving = true;
        form.setAttribute('data-settings-bypass', '1');
        if (typeof form.requestSubmit === 'function') form.requestSubmit();
        else form.submit();
      }
      var ask = win && win.adminConfirmAsk;
      if (typeof ask !== 'function') {
        if (win && win.confirm && win.confirm(opts.body)) go();
        return;
      }
      ask(opts).then(function (yes) { if (yes) go(); });
    }, true);

    if (win) {
      win.addEventListener('beforeunload', function (e) {
        if (saving || !anyDirty()) return;
        e.preventDefault();
        e.returnValue = '';
      });
      win.addEventListener('hashchange', function () {
        if (win.__settingsIgnoreHash) return;
        var hash = readHash('');
        var id = sectionForAnchor(hash);
        if (!id) return;
        if (id === openId) {
          var target = doc.getElementById(hash);
          if (target && target.scrollIntoView && settingsOn()) target.scrollIntoView({ block: 'start' });
          return;
        }
        showSection(id, {
          anchor: hash,
          scroll: true,
          write: true,
          onStay: function () { writeUrl(openId, ''); }
        });
      });
      win.settingsShouldBlock = function (name, nav) {
        // Nothing on this screen was edited. Hidden settings on another tab
        // must not ask "Leave without saving?" over Orders or the dashboard.
        if (!visibleDirty().length) return false;
        var tab = doc.querySelector('.tab-panel.active');
        var here = tab && tab.id.indexOf('tab-') === 0 ? tab.id.slice(4) : '';
        if (!here) return false;
        if (name !== here) return true;
        if (here !== 'settings' || !settingsOn()) return false;
        if (!collect(activePanel()).length) return false;
        var btn = doc.querySelector('[data-nav="' + nav + '"]');
        var anchor = btn && btn.getAttribute ? btn.getAttribute('data-anchor') : '';
        var dest = anchor ? sectionForAnchor(anchor) : '';
        if (!dest || dest === openId) return false;
        return true;
      };
      win.settingsConfirmLeave = function (onYes) { confirmLeave(onYes); };
      win.settingsSyncFromUrl = syncFromUrl;
    }

    // Paint the right group before the tab is shown. Do not rewrite the URL
    // yet: the page script still needs ?msg= so it can show the save toast.
    syncFromUrl({ scroll: false, write: false });
  }

  return {
    SECTIONS: SECTIONS,
    MSG_SECTION: MSG_SECTION,
    sectionForAnchor: sectionForAnchor,
    sectionForMessage: sectionForMessage,
    resolveSection: resolveSection,
    formatSchedule: formatSchedule,
    OPTIMIZE_CONFIRM: OPTIMIZE_CONFIRM,
    BAR_HEADING: BAR_HEADING,
    RISK: RISK,
    fieldMatches: fieldMatches,
    isImmediateControl: isImmediateControl,
    riskCopy: riskCopy,
    changeLine: changeLine,
    install: install
  };
});
