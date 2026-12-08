// Promos list: every row is a button. Enter, Space, or a tap opens the
// pop-out. /promos#slug opens that promo's pop-out on load.
(function () {
  var promos = Array.prototype.slice.call(document.querySelectorAll('.pp .promo'));
  if (!promos.length || !window.PHPromoPopup) return;

  function hashId() {
    try { return decodeURIComponent((location.hash || '').slice(1)); }
    catch (e) { return (location.hash || '').slice(1); }
  }

  function openFromHash() {
    var id = hashId();
    if (!id) return;
    var row = document.getElementById(id);
    if (!row || !row.classList.contains('promo')) return;
    row.scrollIntoView({ block: 'center' });
    window.PHPromoPopup.open(id);
  }

  promos.forEach(function (row) {
    var btn = row.querySelector('.promo-sum');
    if (!btn) return;
    btn.addEventListener('click', function () {
      window.PHPromoPopup.open(row.id);
    });
  });

  openFromHash();
  window.addEventListener('hashchange', openFromHash);
})();
