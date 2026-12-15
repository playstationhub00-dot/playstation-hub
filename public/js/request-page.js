// Request a game: suggestions, Me too, and the request sheet.
// The forms still post without this script. Fetch is only the faster path.
(function () {
  var board = document.getElementById('rqBoard');
  var search = document.getElementById('rqSearch');
  var list = document.getElementById('rqSuggest');
  var box = document.getElementById('rqSearchBox');
  if (!board || !search || !list) return;

  var NAME_ERROR = 'Enter your Facebook / Messenger name';
  var catalog = [];
  var voting = [];
  try { voting = JSON.parse((document.getElementById('rqVotes') || {}).textContent || '[]'); } catch (e) { voting = []; }

  function merged() {
    var out = catalog.slice();
    voting.forEach(function (row) {
      var href = '/requests#req-' + row.slug;
      var found = out.some(function (entry) { return entry && entry.y === 'requested' && entry.u === href; });
      if (!found) out.push({ t: row.title, y: 'requested', v: row.votes || 0, u: href, img: row.img || '' });
    });
    return out;
  }

  fetch('/api/search-index', { credentials: 'same-origin' })
    .then(function (res) { return res.json(); })
    .then(function (rows) { catalog = Array.isArray(rows) ? rows : []; if (!list.hidden) draw(); })
    .catch(function () { catalog = []; });

  var timer = null;
  var active = -1;
  var shown = [];

  function cleanName(raw) {
    var s = String(raw || '').trim().replace(/\s+/g, ' ');
    if (s.length < 2 || s.length > 80) return '';
    return s;
  }

  function countText(n) { return n === 1 ? '1 request' : n + ' requests'; }

  function closeList() {
    list.hidden = true;
    search.setAttribute('aria-expanded', 'false');
    search.removeAttribute('aria-activedescendant');
    active = -1;
  }

  function setActive(index) {
    var opts = list.querySelectorAll('[role="option"]');
    active = index;
    Array.prototype.forEach.call(opts, function (opt, i) {
      opt.classList.toggle('is-active', i === index);
      if (i === index) opt.scrollIntoView({ block: 'nearest' });
    });
    if (opts[index]) search.setAttribute('aria-activedescendant', opts[index].id);
    else search.removeAttribute('aria-activedescendant');
  }

  function coverNode(src) {
    if (src) {
      var img = document.createElement('img');
      img.className = 'rq-sugg-cover';
      img.alt = '';
      img.src = src;
      return img;
    }
    var ph = document.createElement('div');
    ph.className = 'rq-sugg-cover is-empty';
    ph.setAttribute('aria-hidden', 'true');
    ph.textContent = '🎮';
    return ph;
  }

  function titleNode(title, query) {
    var node = document.createElement('div');
    node.className = 'rq-sugg-title';
    var q = String(query || '');
    var at = q ? title.toLowerCase().indexOf(q.toLowerCase()) : -1;
    if (at < 0) { node.textContent = title; return node; }
    node.appendChild(document.createTextNode(title.slice(0, at)));
    var mark = document.createElement('mark');
    mark.textContent = title.slice(at, at + q.length);
    node.appendChild(mark);
    node.appendChild(document.createTextNode(title.slice(at + q.length)));
    return node;
  }

  function draw() {
    var query = search.value.trim();
    var clear = document.getElementById('rqClear');
    if (clear) clear.hidden = !search.value;
    if (!window.RequestSuggest || !window.HomeSearchCore) return;
    shown = window.RequestSuggest.build(window.HomeSearchCore, merged(), query);
    list.textContent = '';
    active = -1;
    if (!shown.length) { closeList(); return; }
    var head = document.createElement('div');
    head.className = 'rq-sugg-h';
    head.textContent = 'Suggestions';
    list.appendChild(head);
    shown.forEach(function (row, i) {
      if (row.kind === 'typed') {
        var foot = document.createElement('button');
        foot.type = 'button';
        foot.className = 'rq-sugg-foot';
        foot.id = 'rqOpt' + i;
        foot.setAttribute('role', 'option');
        foot.appendChild(document.createTextNode('Can’t see it? '));
        var strong = document.createElement('b');
        strong.textContent = 'Request “' + row.title + '” as typed ›';
        foot.appendChild(strong);
        foot.addEventListener('click', function () { choose(row); });
        list.appendChild(foot);
        return;
      }
      var item = (row.kind === 'stock' || row.kind === 'link') ? document.createElement('a') : document.createElement('button');
      if (item.tagName === 'BUTTON') item.type = 'button';
      if (item.tagName === 'A') item.href = row.href;
      item.className = 'rq-sugg-item';
      item.id = 'rqOpt' + i;
      item.setAttribute('role', 'option');
      item.appendChild(coverNode(row.img));
      var main = document.createElement('div');
      main.className = 'rq-sugg-main';
      main.appendChild(titleNode(row.title, query));
      var sub = document.createElement('div');
      sub.className = 'rq-sugg-sub' + (row.kind === 'stock' ? ' have' : '');
      sub.textContent = row.sub;
      main.appendChild(sub);
      item.appendChild(main);
      var act = document.createElement('span');
      act.className = 'rq-sugg-act ' + (row.kind === 'stock' ? 'rent' : 'pick');
      act.textContent = row.action;
      item.appendChild(act);
      if (item.tagName === 'BUTTON') item.addEventListener('click', function () { choose(row); });
      list.appendChild(item);
    });
    list.hidden = false;
    search.setAttribute('aria-expanded', 'true');
  }

  function choose(row) {
    if (!row) return;
    if (row.kind === 'stock' || row.kind === 'link') {
      if (row.href) window.location.href = row.href;
      return;
    }
    closeList();
    if (row.kind === 'vote' && row.slug && document.getElementById('req-' + row.slug)) openVote(row.slug);
    else openRequest(row.title || search.value.trim(), row.img || '');
  }

  search.addEventListener('input', function () {
    clearTimeout(timer);
    timer = setTimeout(draw, 180);
  });
  search.addEventListener('focus', function () { box.classList.add('is-focus'); if (search.value.trim().length >= 2) draw(); });
  search.addEventListener('blur', function () { box.classList.remove('is-focus'); });
  search.addEventListener('keydown', function (e) {
    var opts = list.querySelectorAll('[role="option"]');
    if (e.key === 'ArrowDown' && !list.hidden) {
      e.preventDefault();
      setActive(active < 0 ? 0 : Math.min(opts.length - 1, active + 1));
    } else if (e.key === 'ArrowUp' && !list.hidden) {
      e.preventDefault();
      setActive(active <= 0 ? 0 : active - 1);
    } else if (e.key === 'Escape') {
      if (!list.hidden) { e.preventDefault(); closeList(); }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!list.hidden && active >= 0 && shown[active]) {
        var chosen = shown[active];
        if (chosen.kind === 'stock' || chosen.kind === 'link') { if (chosen.href) window.location.href = chosen.href; return; }
        choose(chosen);
      } else openRequest(search.value.trim(), '');
    }
  });
  list.addEventListener('mousedown', function (e) { e.preventDefault(); });
  document.addEventListener('click', function (e) {
    if (!box.contains(e.target) && !list.contains(e.target)) closeList();
  });
  var clearBtn = document.getElementById('rqClear');
  if (clearBtn) clearBtn.addEventListener('click', function () { search.value = ''; closeList(); search.focus(); clearBtn.hidden = true; });

  var lastFocus = null;
  function openSheet(id) {
    lastFocus = document.activeElement;
    document.getElementById(id).hidden = false;
    document.body.classList.add('rq-lock');
  }
  function closeSheets() {
    var vote = document.getElementById('rqVoteSheet');
    var req = document.getElementById('rqRequestSheet');
    if (vote) vote.hidden = true;
    if (req) req.hidden = true;
    document.body.classList.remove('rq-lock');
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  document.querySelectorAll('.rqC-overlay').forEach(function (overlay) {
    overlay.addEventListener('click', function (e) { if (e.target === overlay) closeSheets(); });
  });
  document.querySelectorAll('[data-rq-close]').forEach(function (btn) {
    btn.addEventListener('click', closeSheets);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var vote = document.getElementById('rqVoteSheet');
    var req = document.getElementById('rqRequestSheet');
    if ((vote && !vote.hidden) || (req && !req.hidden)) { e.preventDefault(); closeSheets(); }
  });

  function showError(input, err) {
    input.classList.add('rq-bad');
    err.hidden = false;
    err.textContent = NAME_ERROR;
    input.focus();
  }
  function clearError(input, err) {
    if (!input || !err) return;
    input.classList.remove('rq-bad');
    err.hidden = true;
  }

  function useCover(img, ph, src) {
    if (src) { img.src = src; img.hidden = false; ph.hidden = true; }
    else { img.removeAttribute('src'); img.hidden = true; ph.hidden = false; }
  }

  function openVote(slug) {
    var tile = document.getElementById('req-' + slug);
    if (!tile) return;
    var title = (tile.querySelector('.rqC-tile-t') || {}).textContent || '';
    var count = tile.querySelector('[data-count]');
    var n = count ? parseInt(count.getAttribute('data-n'), 10) || 0 : 0;
    document.getElementById('rqVoteNameTitle').textContent = title;
    document.getElementById('rqVoteCount').textContent = countText(n) + ' so far';
    var tileImg = tile.querySelector('img');
    useCover(document.getElementById('rqVoteImg'), document.getElementById('rqVotePh'), tileImg ? tileImg.getAttribute('src') : '');
    var form = document.getElementById('rqVoteForm');
    form.action = '/requests/' + encodeURIComponent(slug) + '/vote';
    form.dataset.slug = slug;
    clearError(document.getElementById('rqVoteName'), document.getElementById('rqVoteErr'));
    closeList();
    openSheet('rqVoteSheet');
    document.getElementById('rqVoteName').focus();
  }

  function setChip(group, value) {
    var form = document.getElementById('reqForm');
    var hidden = form.querySelector('input[name="' + group + '"]');
    if (hidden) hidden.value = value;
    form.querySelectorAll('[data-group="' + group + '"]').forEach(function (btn) {
      var on = btn.getAttribute('data-value') === value;
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function openRequest(title, img) {
    var name = String(title || '').trim();
    if (name.length < 2) { search.focus(); return; }
    document.getElementById('rqTitle').value = name;
    document.getElementById('rqPickedTitle').textContent = name;
    useCover(document.getElementById('rqPickedImg'), document.getElementById('rqPickedPh'), img || '');
    setChip('platform', 'PS5');
    setChip('account_type', 'nt');
    setChip('plan', 'weekly');
    document.getElementById('rqNote').value = '';
    clearError(document.getElementById('reqName'), document.getElementById('rqNameErr'));
    closeList();
    openSheet('rqRequestSheet');
    document.getElementById('reqName').focus();
  }

  document.querySelectorAll('[data-me-too]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (btn.classList.contains('done')) return;
      openVote(btn.getAttribute('data-me-too'));
    });
  });
  document.querySelectorAll('.rq-chip').forEach(function (btn) {
    btn.addEventListener('click', function () { setChip(btn.getAttribute('data-group'), btn.getAttribute('data-value')); });
  });
  var openBtn = document.getElementById('rqOpenRequest');
  if (openBtn) openBtn.addEventListener('click', function () { openRequest(search.value.trim(), ''); });
  var change = document.getElementById('rqChange');
  if (change) change.addEventListener('click', function () { closeSheets(); search.focus(); search.select(); });

  function postForm(form) {
    return fetch(form.action, {
      method: 'POST',
      headers: { 'Accept': 'application/json' },
      body: new URLSearchParams(new FormData(form)),
      credentials: 'same-origin'
    }).then(function (res) {
      return res.json().then(function (body) { return { ok: res.ok, status: res.status, body: body }; }, function () { return { ok: false, status: res.status, body: null }; });
    });
  }

  function markAdded(slug, count) {
    var tile = document.getElementById('req-' + slug);
    if (!tile) return;
    var btn = tile.querySelector('[data-me-too]');
    var countEl = tile.querySelector('[data-count]');
    var n = count || ((countEl ? parseInt(countEl.getAttribute('data-n'), 10) : 0) + 1);
    if (countEl) {
      var rank = countEl.getAttribute('data-rank') || '';
      countEl.setAttribute('data-n', String(n));
      countEl.textContent = '#' + rank + ' · ' + countText(n);
    }
    if (btn) {
      btn.classList.add('done');
      btn.textContent = '✓ Added';
      btn.disabled = true;
      btn.setAttribute('aria-label', 'Added: ' + ((tile.querySelector('.rqC-tile-t') || {}).textContent || ''));
    }
  }

  function showToast() {
    var toast = document.getElementById('rqToast');
    if (!toast) return;
    toast.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () { toast.hidden = true; }, 4200);
  }

  var voteForm = document.getElementById('rqVoteForm');
  if (voteForm) voteForm.addEventListener('submit', function (e) {
    if (!document.documentElement.classList.contains('rq-js')) return;
    e.preventDefault();
    var input = document.getElementById('rqVoteName');
    var err = document.getElementById('rqVoteErr');
    if (!cleanName(input.value)) { showError(input, err); return; }
    input.value = cleanName(input.value);
    clearError(input, err);
    var submit = voteForm.querySelector('[type="submit"]');
    submit.disabled = true;
    postForm(voteForm).then(function (res) {
      submit.disabled = false;
      if (res.body && res.body.ok) {
        markAdded(voteForm.dataset.slug, res.body.count);
        closeSheets();
        showToast();
        return;
      }
      if (res.body && res.body.reason === 'duplicate') {
        err.hidden = false;
        err.textContent = res.body.error || "You've already voted for that one.";
        return;
      }
      err.hidden = false;
      err.textContent = (res.body && res.body.error) || NAME_ERROR;
      if (res.body && res.body.reason === 'name') input.classList.add('rq-bad');
    }).catch(function () { submit.disabled = false; voteForm.submit(); });
  });

  function fillThanks(thanks) {
    var data = thanks || {};
    document.getElementById('rqThanksTitle').textContent = data.title || '';
    document.getElementById('rqThanksName').textContent = data.name || '';
    document.getElementById('rqThanksConsole').textContent = data.platform || '';
    document.getElementById('rqThanksAccount').textContent = data.account || '';
    document.getElementById('rqThanksPlan').textContent = data.plan || '';
    document.getElementById('rqThanksNote').textContent = data.note ? data.note : '—';
    var link = document.getElementById('rqThanksMsg');
    if (data.messengerHref) link.href = data.messengerHref;
    else if (window.PHMessengerText && data.messengerText) link.href = window.PHMessengerText.messengerHref(data.messengerText);
    board.hidden = true;
    var pane = document.getElementById('rqThanks');
    pane.hidden = false;
    window.scrollTo(0, 0);
  }

  var reqForm = document.getElementById('reqForm');
  if (reqForm) reqForm.addEventListener('submit', function (e) {
    if (!document.documentElement.classList.contains('rq-js')) return;
    e.preventDefault();
    var input = document.getElementById('reqName');
    var err = document.getElementById('rqNameErr');
    if (!cleanName(input.value)) { showError(input, err); return; }
    input.value = cleanName(input.value);
    clearError(input, err);
    var submit = document.getElementById('rqSend');
    submit.disabled = true;
    postForm(reqForm).then(function (res) {
      submit.disabled = false;
      if (res.body && res.body.ok && res.body.thanks) {
        closeSheets();
        fillThanks(res.body.thanks);
        return;
      }
      if (res.body && res.body.reason === 'stocked' && res.body.url) { window.location.href = res.body.url; return; }
      if (res.body && (res.body.reason === 'name' || res.body.reason === 'missing')) { showError(input, err); return; }
      err.hidden = false;
      err.textContent = (res.body && res.body.error) || 'Something went wrong. Please try again.';
    }).catch(function () { submit.disabled = false; reqForm.submit(); });
  });

  if (search.value.trim().length >= 2) draw();
})();
