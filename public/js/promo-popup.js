// Full-details poster pop-out. Opens from a Promos thumbnail, the enlarged
// poster, or a homepage hero slide that has a matching promo.
(function () {
  if (window.PHPromoPopup) return;
  var node = document.getElementById('promoPopupData');
  var DATA = [];
  try { DATA = node ? JSON.parse(node.textContent || '[]') : []; } catch (e) { DATA = []; }
  if (!DATA.length) return;

  var MSG = (typeof window !== 'undefined' && window.PSH_MESSENGER) || 'http://m.me/PlaystationHub00';
  var activeCount = DATA.filter(function (d) { return !d.past; }).length;

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  var lb = el('div', 'lb');
  lb.id = 'promoLightbox';
  lb.hidden = true;
  lb.innerHTML =
    '<div class="lb-backdrop" data-lb-close></div>' +
    '<div class="lb-wrap">' +
    '<button type="button" class="lb-arrow lb-arrow-side lb-prev" aria-label="Previous promo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg></button>' +
    '<div class="lb-panel" role="dialog" aria-modal="true" aria-labelledby="lbTitle" tabindex="-1">' +
      '<div class="lb-sheet-head"><span class="lb-handle" aria-hidden="true"></span></div>' +
      '<div class="lb-scroll">' +
        '<div class="lb-stage"><div class="lb-poster" id="lbPoster"></div></div>' +
        '<div class="lb-pager" id="lbPager">' +
          '<button type="button" class="lb-arrow lb-arrow-inline lb-prev" aria-label="Previous promo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg></button>' +
          '<span class="lb-counter" id="lbCounterPhone" aria-live="polite"></span>' +
          '<button type="button" class="lb-arrow lb-arrow-inline lb-next" aria-label="Next promo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg></button>' +
        '</div>' +
        '<div class="lb-info">' +
          '<div class="lb-head"><div class="lb-tags"><span class="promo-src" id="lbSrc"></span><span class="badge" id="lbBadge"></span></div><h2 class="lb-title" id="lbTitle"></h2></div>' +
          '<div class="lb-details-grid"><div class="lb-left" id="lbLeft"></div><aside class="lb-right" id="lbRight"></aside></div>' +
          '<div class="lb-ended" id="lbEnded" hidden><span aria-hidden="true">\u23f3</span><span>This promo has ended. Watch the Promos page for the next one.</span></div>' +
        '</div>' +
      '</div>' +
      '<div class="lb-actions-bar"><div class="lb-actions" id="lbActions"></div></div>' +
    '</div>' +
    '<button type="button" class="lb-arrow lb-arrow-side lb-next" aria-label="Next promo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg></button>' +
    '<button type="button" class="lb-close" aria-label="Close" data-lb-close><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
    '<span class="lb-counter lb-counter-poster" id="lbCounter" aria-live="polite"></span>' +
    '</div>';
  document.body.appendChild(lb);
  var panel = lb.querySelector('.lb-panel');
  var idx = 0;
  var lastFocus = null;
  var fromRow = false;

  function rowButton(id) {
    var row = id ? document.getElementById(id) : null;
    if (!row || !row.classList.contains('promo')) return null;
    return row.querySelector('.promo-sum');
  }

  function hashId() {
    try { return decodeURIComponent((location.hash || '').slice(1)); }
    catch (e) { return (location.hash || '').slice(1); }
  }

  function syncHash() {
    if (!fromRow || !history.replaceState) return;
    var d = DATA[idx];
    if (!d || !rowButton(d.slug)) return;
    var next = '#' + d.slug;
    if (location.hash !== next) history.replaceState(null, '', next);
    var btn = rowButton(d.slug);
    if (btn) lastFocus = btn;
  }

  function clearPromoHash() {
    if (!history.replaceState) return;
    var id = hashId();
    if (!id || !rowButton(id)) return;
    history.replaceState(null, '', location.pathname + location.search);
  }

  function thumb(d) {
    var box = el('span', 'ann-thumb');
    var ico = el('span', 'ico');
    ico.setAttribute('aria-hidden', 'true');
    ico.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10v4h3l5 4V6L7 10H4z"/><path d="M16 9a3 3 0 0 1 0 6"/><path d="M18.5 7a6 6 0 0 1 0 10"/></svg>';
    var txt = el('span', 'txt');
    txt.appendChild(el('small', '', d.thumbSmall || 'Announcement'));
    txt.appendChild(el('b', '', d.thumbBig || d.title || 'Promo'));
    box.appendChild(ico);
    box.appendChild(txt);
    return box;
  }

  function fillDetails(d) {
    var left = lb.querySelector('#lbLeft');
    var right = lb.querySelector('#lbRight');
    left.textContent = '';
    right.textContent = '';
    if (d.description) {
      left.appendChild(el('p', 'pp-h', 'About this promo'));
      left.appendChild(el('p', 'promo-desc', d.description));
    }
    if (d.steps && d.steps.length) {
      left.appendChild(el('p', 'pp-h', 'How to claim'));
      var ol = el('ol', 'steps');
      d.steps.forEach(function (step) {
        var li = el('li');
        li.appendChild(el('span', '', step));
        ol.appendChild(li);
      });
      left.appendChild(ol);
    }
    if (d.showDates) {
      var dates = el('div', 'dates');
      var start = el('div', 'date-box');
      start.appendChild(el('span', '', 'Starts'));
      start.appendChild(el('b', '', d.startLabel || 'Now'));
      var end = el('div', 'date-box');
      end.appendChild(el('span', '', 'Ends'));
      end.appendChild(el('b', '', d.endLabel || 'No end date'));
      if (d.endNote) end.appendChild(el('small', '', d.endNote));
      dates.appendChild(start);
      dates.appendChild(end);
      right.appendChild(dates);
    }
    if (d.terms && d.terms.length) {
      var terms = el('div', 'terms');
      terms.appendChild(el('p', 'pp-h', 'Terms & conditions'));
      var ul = el('ul');
      d.terms.forEach(function (term) { ul.appendChild(el('li', '', term)); });
      terms.appendChild(ul);
      right.appendChild(terms);
    }
    var grid = left.parentNode;
    if (grid) grid.hidden = !left.childNodes.length && !right.childNodes.length;
  }

  function render() {
    var d = DATA[idx];
    lb.classList.toggle('is-past', !!d.past);
    lb.classList.toggle('no-nav', !!d.past || activeCount < 2);
    var poster = lb.querySelector('#lbPoster');
    poster.textContent = '';
    if (d.image) {
      var img = el('img');
      img.src = d.image;
      img.alt = d.title || '';
      poster.appendChild(img);
    } else {
      poster.appendChild(thumb(d));
    }
    var n = 0;
    for (var i = 0; i <= idx; i++) if (!DATA[i].past) n++;
    var counter = d.past ? '' : (n + ' / ' + activeCount);
    lb.querySelector('#lbCounter').textContent = counter;
    lb.querySelector('#lbCounterPhone').textContent = counter;
    var src = lb.querySelector('#lbSrc');
    src.className = 'promo-src' + (d.ann ? ' is-ann' : '');
    src.textContent = '';
    src.appendChild(el('span', 'src-dot'));
    src.appendChild(document.createTextNode(d.src || ''));
    var badge = lb.querySelector('#lbBadge');
    badge.className = 'badge ' + (d.badgeCls || '');
    badge.textContent = d.badge || '';
    lb.querySelector('#lbTitle').textContent = d.title || '';
    fillDetails(d);
    lb.querySelector('#lbEnded').hidden = !d.past;
    var actions = lb.querySelector('#lbActions');
    actions.textContent = '';
    if (!d.past && d.rentHref) {
      var rent = el('a', 'pp-btn pp-btn-primary', 'Rent now');
      rent.href = d.rentHref;
      if (d.rentExternal) { rent.target = '_blank'; rent.rel = 'noopener'; }
      actions.appendChild(rent);
    }
    var msg = el('a', 'pp-btn pp-btn-outline');
    msg.href = MSG;
    msg.target = '_blank';
    msg.rel = 'noopener';
    msg.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2C6.3 2 2 6.2 2 11.7c0 2.9 1.2 5.4 3.2 7.2V22l3-1.6c1.2.3 2.4.5 3.8.5 5.7 0 10-4.2 10-9.7S17.7 2 12 2zm1 13.1-2.6-2.7-5 2.7 5.5-5.8 2.6 2.7 4.9-2.7-5.4 5.8z"/></svg>';
    msg.appendChild(document.createTextNode('Message us'));
    actions.appendChild(msg);
    var scroll = lb.querySelector('.lb-scroll');
    if (scroll) scroll.scrollTop = 0;
    syncHash();
  }

  function indexOf(id) {
    for (var i = 0; i < DATA.length; i++) if (DATA[i].slug === id || DATA[i].id === id) return i;
    return -1;
  }

  function open(id) {
    var i = indexOf(id);
    if (i < 0) return;
    try { document.dispatchEvent(new CustomEvent('psh-poster-open')); } catch (e) {}
    idx = i;
    var btn = rowButton(DATA[i].slug);
    fromRow = !!btn;
    lastFocus = btn || document.activeElement;
    render();
    lb.hidden = false;
    document.body.classList.add('lb-lock');
    panel.focus({ preventScroll: true });
  }

  function close() {
    if (lb.hidden) return;
    lb.hidden = true;
    document.body.classList.remove('lb-lock');
    clearPromoHash();
    fromRow = false;
    var back = lastFocus;
    lastFocus = null;
    if (back && back.focus) { try { back.focus({ preventScroll: true }); } catch (e) {} }
  }

  function step(n) {
    if (!DATA[idx] || DATA[idx].past) return;
    var active = [];
    DATA.forEach(function (item, i) { if (!item.past) active.push(i); });
    var pos = active.indexOf(idx);
    if (pos < 0 || active.length < 2) return;
    idx = active[(pos + n + active.length) % active.length];
    render();
  }

  lb.addEventListener('click', function (e) {
    if (e.target.closest('[data-lb-close]')) { close(); return; }
    if (e.target.closest('.lb-prev')) { step(-1); return; }
    if (e.target.closest('.lb-next')) { step(1); }
  });
  document.addEventListener('keydown', function (e) {
    var onHero = document.activeElement && document.activeElement.closest && document.activeElement.closest('[data-popup-promo]');
    if (!lb.hidden) {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
      return;
    }
    if (!onHero) return;
    if (e.key === 'Enter' || e.key === ' ') {
      if (onHero.tagName === 'A' && e.key === 'Enter') return;
      e.preventDefault();
      open(onHero.getAttribute('data-popup-promo'));
    }
  });

  var sx = null;
  var sy = null;
  var stage = lb.querySelector('.lb-poster');
  stage.addEventListener('touchstart', function (e) {
    var t = e.changedTouches[0];
    sx = t.clientX;
    sy = t.clientY;
  }, { passive: true });
  stage.addEventListener('touchend', function (e) {
    if (sx == null) return;
    var t = e.changedTouches[0];
    var dx = t.clientX - sx;
    var dy = t.clientY - sy;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3) step(dx < 0 ? 1 : -1);
    sx = sy = null;
  }, { passive: true });

  var dragY = null;
  var head = lb.querySelector('.lb-sheet-head');
  head.addEventListener('pointerdown', function (e) {
    if (e.target.closest('[data-lb-close]')) return;
    dragY = e.clientY;
  });
  head.addEventListener('pointerup', function (e) {
    if (dragY == null) return;
    if (e.clientY - dragY > 70) close();
    dragY = null;
  });

  var moved = false;
  var originX = 0;
  document.addEventListener('touchstart', function (e) {
    var t = e.touches && e.touches[0];
    originX = t ? t.clientX : 0;
    moved = false;
  }, { passive: true, capture: true });
  document.addEventListener('touchmove', function (e) {
    var t = e.touches && e.touches[0];
    if (t && Math.abs(t.clientX - originX) > 30) moved = true;
  }, { passive: true, capture: true });

  document.addEventListener('click', function (e) {
    var opener = e.target.closest && e.target.closest('[data-popup-promo]');
    if (opener) {
      if (moved) { moved = false; return; }
      e.preventDefault();
      open(opener.getAttribute('data-popup-promo'));
      return;
    }
  });

  window.PHPromoPopup = { open: open, close: close };
})();
