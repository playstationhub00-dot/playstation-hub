(function () {
  var btn = document.getElementById('ordReceiptBtn');
  var node = document.getElementById('ordReceiptJson');
  if (!btn || !node || !window.PHReceipt) return;
  btn.addEventListener('click', function () {
    try { window.PHReceipt.download(JSON.parse(node.textContent)); } catch (e) {}
  });
})();
