// Promos list: one row open at a time, and /promos#slug opens that row.
(function () {
  var promos = Array.prototype.slice.call(document.querySelectorAll('.pp .promo'));
  if (!promos.length) return;

  function setOpen(p, open) {
    p.classList.toggle('is-open', open);
    var btn = p.querySelector('.promo-sum');
    if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  promos.forEach(function (p) {
    var btn = p.querySelector('.promo-sum');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var open = !p.classList.contains('is-open');
      if (open) promos.forEach(function (other) { if (other !== p) setOpen(other, false); });
      setOpen(p, open);
      if (history.replaceState) history.replaceState(null, '', open ? '#' + p.id : location.pathname + location.search);
    });
  });

  function fromHash(scroll) {
    var id = '';
    try { id = decodeURIComponent((location.hash || '').slice(1)); } catch (e) { id = (location.hash || '').slice(1); }
    if (!id) return false;
    var target = document.getElementById(id);
    if (!target || !target.classList.contains('promo')) return false;
    promos.forEach(function (p) { setOpen(p, p === target); });
    if (scroll) {
      setTimeout(function () {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        target.classList.remove('flash');
        void target.offsetWidth;
        target.classList.add('flash');
      }, 60);
    }
    return true;
  }

  fromHash(true);
  window.addEventListener('hashchange', function () { fromHash(true); });
})();
