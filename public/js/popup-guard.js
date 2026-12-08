// Welcome pop-up vs poster pop-out. The welcome one opens once per visit.
// If the poster pop-out is open, or it opened earlier this visit, the welcome
// one stays closed so the two never sit on screen together.
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PSHPopupGuard = api;
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this), function () {
  function welcomeMayOpen(state) {
    const s = state || {};
    return !s.dismissed && !s.posterOpen && !s.skippedForVisit;
  }
  return { welcomeMayOpen: welcomeMayOpen };
});
