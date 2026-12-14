function promoPctFor(days, type) {
  const site = PROMO.enabled ? (PROMO.discounts[days] || 0) : 0;
  const key = type || '';
  const sale = (typeof SALE !== 'undefined' && key && SALE[key]) ? (Number(SALE[key][days]) || 0) : 0;
  return Math.max(site, sale);
}

// Last server quote for the voucher box. Null until Apply succeeds. The
// displayed total uses these numbers, which are the same ones checkout stores.
let voucherQuote = null;

function chargedRent(type, days) {
  const rt = computeRentTotal(type, days);
  if (voucherQuote && voucherQuote.ok && voucherQuote.sale_kept) {
    return Object.assign({ voucher: false, code: '', sale_kept: true }, rt);
  }
  if (voucherQuote && voucherQuote.ok && voucherQuote.type === type && Number(voucherQuote.days) === Number(days)) {
    return {
      base: voucherQuote.base,
      discount: voucherQuote.discount,
      deposit: voucherQuote.deposit,
      pct: voucherQuote.pct,
      total: voucherQuote.total,
      code: voucherQuote.code,
      voucher: true
    };
  }
  return Object.assign({ voucher: false, code: '' }, rt);
}

function refreshVoucherPrices() {
  updatePrices();
  updateTotal();
  updateCtaState();
  updateReserveLinks();
  syncStickyBar();
}

function phSetVoucherQuote(quote) {
  voucherQuote = quote && quote.ok ? quote : null;
  const field = document.getElementById('orderPromoCode');
  if (field) field.value = voucherQuote ? voucherQuote.code : '';
  try {
    if (voucherQuote && voucherQuote.code) localStorage.setItem('ph-voucher', voucherQuote.code);
    else localStorage.removeItem('ph-voucher');
  } catch (err) {}
  refreshVoucherPrices();
}

// Single source of truth for the rent total, used by the order summary,
// the sticky bar, and the reserve-link message builder so they can never
// independently drift on the deposit/discount rule.
function computeRentTotal(type, days) {
  const base = PRICES[type][days];
  const pct = promoPctFor(days, type);
  const discount = pct > 0 ? Math.round(base * pct / 100) : 0;
  const deposit = (type === 'tr' || type === 'ps4') ? PROMO.deposit : 0;
  return { base, discount, deposit, pct, total: base - discount + deposit };
}

let selectedType = null;
let selectedDays = null;
let selectedBuyType = null;
let currentMode = 'rent';

// ── Mode toggle ──
function setMode(mode) {
  currentMode = mode;
  const isRent = mode === 'rent';
  document.getElementById('rentPanel').style.display = isRent ? 'block' : 'none';
  const buyPanel = document.getElementById('buyPanel');
  if (buyPanel) buyPanel.style.display = isRent ? 'none' : 'block';
  const tr = document.getElementById('toggleRent');
  const tb = document.getElementById('toggleBuy');
  if (tr) tr.classList.toggle('on', isRent);
  if (tb) tb.classList.toggle('on', !isRent);
  if (isRent) { updateTotal(); updateCtaState(); } else { updateBuyPriceHeader(); }
  syncStickyBar();
}

// ── Buy type selection ──
function selectBuyType(type) {
  selectedBuyType = type;
  const ntCard = document.getElementById('buyNtCard');
  const trCard = document.getElementById('buyTrCard');
  if (ntCard) ntCard.style.borderColor = type === 'nt' ? '#22c55e' : '#222';
  if (trCard) trCard.style.borderColor = type === 'tr' ? '#ffc400' : 'rgba(255,196,0,0.2)';
  // A full type sells as a new slot: say what that means for the picked one.
  ['nt', 'tr'].forEach(t => {
    const note = document.getElementById('buyNewSlotNote-' + t);
    if (note) note.hidden = t !== type;
  });
  const typeField = document.getElementById('buyOrderType');
  if (typeField) typeField.value = type;
  updateBuyPriceHeader();
  syncStickyBar();
}

// Shared by both modes — writes the DOM nodes the price header owns.
// `rider` is the small line under the amount ("+ ₱100 refundable deposit")
// — pass null to hide it. Called with `null` for was/save to skip the
// crossed-out "was" price and the "Save ₱X" badge.
function setPriceHeader(kicker, amount, was, save, rider) {
  const kEl = document.getElementById('phKicker');
  const amtEl = document.getElementById('phAmount');
  const wasEl = document.getElementById('phWas');
  const saveEl = document.getElementById('phSave');
  const riderEl = document.getElementById('phRider');
  if (!kEl) return;
  kEl.textContent = kicker;
  amtEl.textContent = '₱' + amount;
  if (was != null && save != null) {
    wasEl.textContent = '₱' + was; wasEl.style.display = '';
    saveEl.textContent = 'Save ₱' + save; saveEl.style.display = '';
  } else {
    wasEl.style.display = 'none'; saveEl.style.display = 'none';
  }
  if (riderEl) {
    if (rider) { riderEl.textContent = rider; riderEl.style.display = ''; }
    else { riderEl.style.display = 'none'; }
  }
}

function resetPriceHeader() {
  const kEl = document.getElementById('phKicker');
  const amtEl = document.getElementById('phAmount');
  if (!kEl) return;
  setPriceHeader(kEl.dataset.defaultKicker, amtEl.dataset.defaultAmount, null, null, null);
}

function updateBuyPriceHeader() {
  if (!selectedBuyType) {
    const kEl = document.getElementById('phKicker');
    const amtEl = document.getElementById('phAmount');
    if (!kEl) return;
    const buyFrom = Number(amtEl.dataset.defaultBuyAmount) || 0;
    // Every type full means there is no price to quote at all yet — the
    // "nothing to buy right now" note in the panel already says why, so this
    // just clears the amount rather than showing ₱0.
    const buyBtn = document.getElementById('buyCtaBtn');
    if (buyBtn) buyBtn.textContent = 'Buy permanent';
    if (buyFrom <= 0) {
      kEl.textContent = 'Buy Permanent';
      amtEl.textContent = '—';
      document.getElementById('phWas').style.display = 'none';
      document.getElementById('phSave').style.display = 'none';
      const riderEl = document.getElementById('phRider');
      if (riderEl) riderEl.style.display = 'none';
      return;
    }
    setPriceHeader(kEl.dataset.defaultKicker, buyFrom, null, null, null);
    return;
  }
  const typeName = selectedBuyType === 'tr' ? 'Trophy · permanent' : 'Non-Trophy · permanent';
  const final = BUY_PRICES[selectedBuyType];
  const list = (typeof BUY_LIST !== 'undefined' && BUY_LIST) ? BUY_LIST[selectedBuyType] : final;
  setPriceHeader(typeName, final, list > final ? list : null, list > final ? (list - final) : null, 'One-time · yours to keep');
  const buyBtn = document.getElementById('buyCtaBtn');
  if (!buyBtn) return;
  if (panelBuyMatches()) {
    buyBtn.textContent = 'Added';
    return;
  }
  const label = 'Add to basket — ₱' + basketPeso(final);
  if (list > final) buyBtn.innerHTML = 'Add to basket — <s>₱' + basketPeso(list) + '</s> ₱' + basketPeso(final);
  else buyBtn.textContent = label;
}

function basketPeso(n) {
  return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function panelBuyMatches() {
  if (typeof PANEL_GAME_ID === 'undefined' || !selectedBuyType) return false;
  return basketRows().some(row => row && row.buy && String(row.id) === String(PANEL_GAME_ID) && row.type === selectedBuyType);
}

// Released-game Buy tab. Stores a permanent line and opens the basket.
// It does not start checkout or a slot hold.
function addBuyToBasket() {
  if (typeof PANEL_BASKET === 'undefined' || !PANEL_BASKET) return;
  if (!selectedBuyType || (selectedBuyType !== 'nt' && selectedBuyType !== 'tr')) {
    const el = document.getElementById('buyValidationMsg');
    if (el) {
      el.textContent = '⚠️ Please select Non-Trophy or Trophy account type first.';
      el.style.display = 'block';
      setTimeout(() => { el.style.display = 'none'; }, 4000);
    }
    return;
  }
  if (!window.phBasket || typeof window.phBasket.addOrReplace !== 'function') return;
  const result = window.phBasket.addOrReplace(PANEL_GAME_ID, selectedBuyType, null, { buy: true });
  if (result && result.full) {
    showValidation(result.message || 'Your basket is full (8 games). Remove one to add this game.');
  }
  updateBuyPriceHeader();
}

function handleBuyClick(e) {
  const el = document.getElementById('buyValidationMsg');
  if (!selectedBuyType) {
    e.preventDefault();
    el.textContent = '⚠️ Please select Non-Trophy or Trophy account type first.';
    el.style.display = 'block';
    setTimeout(() => { el.style.display = 'none'; }, 4000);
    // shake cards
    ['buyNtCard','buyTrCard'].forEach(id => {
      const c = document.getElementById(id);
      if (c) { c.style.transform='translateX(4px)'; setTimeout(()=>c.style.transform='',200); }
    });
    return false;
  }
  const nameField = document.getElementById('buyFbName');
  if (!nameField || !nameField.value.trim()) {
    e.preventDefault();
    el.textContent = '⚠️ Please enter your Facebook name.';
    el.style.display = 'block';
    setTimeout(() => { el.style.display = 'none'; }, 4000);
    return false;
  }
  return true;
}

// ── Rent flow ──
// Expand/collapse a type row's setup panel. Independent of selecting that
// type — the chevron button is a sibling of the <label>, not a descendant,
// so clicking it never fires the label's native radio-click forwarding.
// One shared setup panel instead of a per-type accordion: the pills are too
// compact to carry their own expander, so the wrapper opens once and shows
// whichever type is selected.
function toggleSetupPanel() {
  const panel = document.getElementById('typeSetupWrap');
  const btn = document.getElementById('setupToggle');
  if (!panel || !btn) return;
  const open = panel.dataset.open === '1';
  panel.dataset.open = open ? '0' : '1';
  btn.setAttribute('aria-expanded', String(!open));
}

function fillVoucherCode(code) {
  const box = document.getElementById('voucherBox');
  if (box) box.hidden = false;
  const active = document.querySelector('.gd-dur-btn.active');
  if (!active || active.dataset.days !== '30') {
    const monthly = document.querySelector('.gd-dur-btn[data-days="30"]');
    if (monthly && typeof onDurChange === 'function') onDurChange(monthly);
  }
  const input = document.getElementById('voucherInput');
  const btn = document.getElementById('voucherApply');
  if (!input) return;
  input.readOnly = false;
  input.value = code;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.focus();
  if (btn) {
    btn.disabled = false;
    btn.classList.remove('dis');
    btn.click();
  }
}

function toggleFeesPanel(force) {
  const panel = document.getElementById('feesPanel');
  const btn = document.getElementById('feesToggle');
  if (!panel) return;
  const open = typeof force === 'boolean' ? force : panel.hidden;
  panel.hidden = !open;
  if (btn) btn.setAttribute('aria-expanded', String(open));
}

// Shows only the selected type's setup block. Called from onTypeChange so the
// panel's contents always match the pill the customer just picked.
function syncSetupPanel() {
  document.querySelectorAll('#typeSetupWrap .gd-setup-block').forEach(b => {
    b.style.display = (b.id === 'setup-' + selectedType) ? '' : 'none';
  });
}

function onTypeChange(radio) {
  selectedType = radio.value;
  document.querySelectorAll('.gd-type-card').forEach(c => c.classList.remove('gd-type-selected'));
  document.getElementById('label-' + selectedType)?.classList.add('gd-type-selected');
  syncSetupPanel();
  updatePrices();
  updateTotal();
  updateReserveLinks();
  updateCtaState();
  syncStickyBar();
  // Swap the queue strip and popout to the newly selected account type. Both
  // partial instances are updated because only one of them is ever on the page.
  if (typeof qlShow === 'function') { qlShow('', selectedType); qlShow('All', selectedType); }
}

function onDurChange(btn) {
  selectedDays = parseInt(btn.dataset.days);
  document.querySelectorAll('.gd-dur-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  updateTotal();
  updateReserveLinks();
  updateCtaState();
  syncStickyBar();
}

function codeCoversDays(days) {
  if (!voucherQuote || !voucherQuote.ok) return false;
  const limit = Number(voucherQuote.duration_days) || 0;
  return !limit || limit === Number(days);
}

function updatePrices() {
  if (!selectedType) return;
  const coded = !!document.getElementById('voucherBox');
  RENTAL_DURATIONS.forEach(d => {
    const el = document.getElementById('price-' + d);
    if (!el) return;
    const base = PRICES[selectedType][d];
    const btn = el.closest ? el.closest('button') : null;
    if (!coded) {
      const pct = promoPctFor(d, selectedType);
      if (pct > 0) {
        const final = base - Math.round(base * pct / 100);
        el.innerHTML = '<span class="gd-dur-price-orig">₱' + base + '</span> ₱' + final;
      } else {
        el.textContent = '₱' + base;
      }
      return;
    }
    if (btn) btn.querySelectorAll('.gd-dur-promo:not(.gd-code-off)').forEach(node => { node.hidden = true; });
    if (codeCoversDays(d) && !(voucherQuote && voucherQuote.sale_kept)) {
      const pct = Number(voucherQuote.pct) || 0;
      const final = base - Math.round(base * pct / 100);
      el.innerHTML = '<span class="gd-dur-price-orig">₱' + base + '</span> ₱' + final;
      if (btn) {
        btn.classList.add('code-applies');
        let badge = btn.querySelector('.gd-code-off');
        if (!badge) {
          badge = document.createElement('span');
          badge.className = 'gd-dur-promo gd-code-off';
          btn.appendChild(badge);
        }
        badge.hidden = false;
        badge.textContent = pct + '% OFF';
      }
    } else {
      const pct = promoPctFor(d, selectedType);
      const final = pct > 0 ? base - Math.round(base * pct / 100) : base;
      el.textContent = '₱' + final;
      if (btn) {
        btn.classList.remove('code-applies');
        const badge = btn.querySelector('.gd-code-off');
        if (badge) badge.remove();
      }
    }
  });
  const saveEl = document.getElementById('durSave');
  if (saveEl && PRICES[selectedType][7] && PRICES[selectedType][30]) {
    const week = chargedRent(selectedType, 7);
    const month = chargedRent(selectedType, 30);
    const save = (week.base - week.discount) * 4 - (month.base - month.discount);
    if (save > 0) { saveEl.hidden = false; saveEl.textContent = 'Save ₱' + save + ' vs 4 weeks'; }
    else saveEl.hidden = true;
  }
}

// Order summary is always visible now — this fills it with the exact
// selection once both are picked, or the cheapest "from" figure plus a
// hint line while incomplete, so the box never pops in/out or resizes
// beyond its own row content changing.
function rentTypeWord(type) {
  if (type === 'tr') return 'Trophy';
  if (type === 'ps4') return 'PS4 Primary';
  if (type === 'nt') return 'Non-Trophy';
  return '';
}

function updateTotal() {
  const rowsEl = document.getElementById('totalRows');
  const finalEl = document.getElementById('totalFinal');
  const hintEl = document.getElementById('totalHint');
  const refundEl = document.getElementById('totalRefund');
  const tagEl = document.getElementById('totalTag');
  const breakEl = document.getElementById('totalBreak');
  if (!finalEl || (!rowsEl && !breakEl)) return;

  let base, discount = 0, deposit = 0, pct = 0, baseLabel = 'Base';

  let voucherCode = '';
  if (selectedType && selectedDays) {
    const rt = chargedRent(selectedType, selectedDays);
    base = rt.base; discount = rt.discount; deposit = rt.deposit; pct = rt.pct;
    voucherCode = rt.voucher ? rt.code : '';
    const durWord = selectedDays === 7 ? 'Weekly' : 'Monthly';
    baseLabel = 'Rental · ' + rentTypeWord(selectedType) + ', ' + durWord;
    updatePriceHeaderFromSelection(base, discount);
  } else if (selectedType) {
    // Cheapest available duration for this type (by final, promo-applied,
    // price) — must match what the header shows below, so the two never
    // disagree the way "From ₱332" (every type) vs "Base ₱399" (this type)
    // used to.
    const cheapest = RENTAL_DURATIONS
      .map(d => chargedRent(selectedType, d))
      .reduce((a, b) => b.base - b.discount < a.base - a.discount ? b : a);
    base = cheapest.base; discount = cheapest.discount; deposit = cheapest.deposit; pct = cheapest.pct;
    const typeName = selectedType === 'ps4' ? 'PS4 primary' : rentTypeWord(selectedType);
    const final = base - discount;
    const rider = deposit > 0 ? ('₱' + deposit + ' refundable deposit') : 'No deposit due today';
    setPriceHeader(typeName + ' · from', final, discount > 0 ? base : null, discount > 0 ? discount : null, rider);
  } else {
    const amtEl = document.getElementById('phAmount');
    base = amtEl ? parseInt(amtEl.dataset.defaultAmount, 10) : 0;
    resetPriceHeader();
  }

  const total = base - discount + deposit;
  const rent = base - discount;
  if (rowsEl) {
    let rows = `<div class="gd-total-row"><span>${baseLabel}</span><span>₱${base}</span></div>`;
    if (voucherCode && discount > 0) rows += `<div class="gd-total-row gd-total-disc"><span>${voucherCode} (−${pct}%)</span><span>−₱${discount}</span></div>`;
    else if (discount > 0) rows += `<div class="gd-total-row gd-total-disc"><span>🎉 ${pct}% OFF</span><span>-₱${discount}</span></div>`;
    rows += `<div class="gd-total-row gd-total-dep"><span>Refundable deposit</span><span>₱${deposit}</span></div>`;
    rowsEl.innerHTML = rows;
  }
  finalEl.textContent = '₱' + total;

  // The game page shows one total: a selection tag, the rent-plus-deposit
  // figure, and a single breakdown line. PS Plus has neither element, so it
  // keeps the row list above.
  if (tagEl) {
    const durWord = selectedDays === 7 ? 'Weekly' : (selectedDays ? 'Monthly' : '');
    const typeWord = rentTypeWord(selectedType);
    if (typeWord && durWord) {
      tagEl.hidden = false;
      tagEl.textContent = typeWord + ' · ' + durWord;
    } else if (typeWord) {
      tagEl.hidden = false;
      tagEl.textContent = typeWord;
    } else {
      tagEl.hidden = true;
      tagEl.textContent = '';
    }
  }
  if (breakEl) {
    if (selectedType) {
      breakEl.hidden = false;
      breakEl.textContent = deposit > 0
        ? ('₱' + rent + ' rent + ₱' + deposit + ' refundable deposit')
        : ('₱' + rent + ' rent · No deposit');
    } else {
      breakEl.hidden = true;
      breakEl.textContent = '';
    }
  }

  if (refundEl) {
    if (deposit > 0) { refundEl.textContent = '₱' + deposit + ' comes back when you return on time.'; refundEl.style.display = ''; }
    else { refundEl.style.display = 'none'; }
  }

  if (hintEl) {
    if (!selectedType) { hintEl.textContent = 'Pick an account type to see your exact total.'; hintEl.style.display = ''; }
    else if (!selectedDays) { hintEl.textContent = 'Pick a duration to see your exact total.'; hintEl.style.display = ''; }
    else { hintEl.style.display = 'none'; }
  }
}

function gpAccToggle(btn) {
  if (!btn) return;
  const panel = document.getElementById(btn.getAttribute('aria-controls'));
  if (!panel) return;
  const open = btn.getAttribute('aria-expanded') !== 'true';
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  panel.hidden = !open;
  const item = btn.closest ? btn.closest('.gp-acc-item') : null;
  if (item) item.classList.toggle('is-open', open);
}

function rentBasketIcon() {
  return '<svg class="gd-basket-icon" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 11 9 4"/><path d="m19 11-4-7"/><path d="M3 11h18"/><path d="m4.2 11 1.5 8.2a1.6 1.6 0 0 0 1.6 1.3h9.4a1.6 1.6 0 0 0 1.6-1.3L19.8 11"/><path d="M8.5 11v9.5"/><path d="M15.5 11v9.5"/><path d="M5 15.5h14"/></svg>';
}

// textContent is set first so tests that read it still see the label. The
// icon is painted after, on the real button, without changing that label.
function setRentCtaLabel(btn, label, withIcon) {
  btn.textContent = label;
  if (withIcon) btn.innerHTML = rentBasketIcon() + '<span>' + label + '</span>';
}

// Small bridge to Task 1's setPriceHeader(), kept separate from updateTotal
// so this task doesn't need to know Task 1's exact signature inline twice.
function updatePriceHeaderFromSelection(base, discount) {
  const durName = selectedDays === 7 ? 'Weekly' : 'Monthly';
  const typeName = selectedType === 'tr' ? 'Trophy' : selectedType === 'ps4' ? 'PS4 Primary' : 'Non-Trophy';
  const final = base - discount;
  const deposit = (selectedType === 'tr' || selectedType === 'ps4') ? PROMO.deposit : 0;
  const rider = deposit > 0 ? ('₱' + deposit + ' refundable deposit') : 'No deposit due today';
  setPriceHeader(durName + ' · ' + typeName, final, discount > 0 ? base : null, discount > 0 ? discount : null, rider);
}

// Booked = nothing can be rented right now for what they are looking at: every
// type is full, or the type they picked is. The Messenger message then asks
// about the next slot instead of requesting a rental.
function isBookedNow() {
  return ALL_UNAVAIL || (!!selectedType && AVAIL[selectedType] === false);
}

// A full account type still picks Weekly or Monthly — that duration is what
// the waitlist form already sends as `days`. The total, the website order
// name field, and the Full Slot button stay hidden in updateCtaState.
function syncBookedChrome() {
  updateOwnStripRent();
}

function updateOwnStripRent() {
  const strip = document.getElementById('gdOwnStrip');
  if (!strip || typeof BUY_PRICES === 'undefined') return;
  const price = selectedType && BUY_PRICES[selectedType] ? BUY_PRICES[selectedType] : 0;
  const show = !!selectedType && AVAIL[selectedType] === false && price > 0;
  strip.hidden = !show;
  if (!show) return;
  const name = selectedType === 'tr' ? 'Trophy' : 'Non-Trophy';
  strip.querySelectorAll('.ud-own-type').forEach(el => { el.textContent = name; });
  const go = document.getElementById('gdOwnGo');
  if (go) go.textContent = 'Buy ₱' + Number(price).toLocaleString('en-US') + ' →';
}

function ownInsteadRent() {
  setMode('buy');
  if (selectedType === 'nt' || selectedType === 'tr') selectBuyType(selectedType);
  const panel = document.getElementById('buyPanel');
  if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// Opens / closes the website-order block (price summary, name field, pay
// button). Messenger is the main way to rent; this is the second option.
function toggleOrderBlock(forceOpen) {
  const block = document.getElementById('gdOrderBlock');
  const btn = document.getElementById('orderToggle');
  if (!block) return;
  const open = typeof forceOpen === 'boolean' ? forceOpen : block.hidden;
  block.hidden = !open;
  if (btn) btn.setAttribute('aria-expanded', String(open));
  if (open) block.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// The website-order block's button label tracks how much is left to pick.
// Never disabled — an incomplete click scrolls to and shakes the first missing
// step. (The Messenger button above it has no such gate; see updateReserveLinks.)
function updateCtaState() {
  const ctaBtn = document.getElementById('ctaBtn');
  const ctaSub = document.getElementById('ctaSub');
  const reserveSection = document.getElementById('reserveSection');
  // The rent form and the price summary both belong to a booking that cannot
  // happen when the selected type has no slot. Hiding the whole form (not
  // just its button) is what removes the stranded, unlabelled name input that
  // used to sit above the no-slot banner with nothing to submit it.
  const orderForm = document.getElementById('gdOrderForm');
  const totalBox = document.getElementById('totalBox');
  const orderToggle = document.getElementById('orderToggle');
  // Every type full: #gdOrderForm and #ctaBtn were never rendered, so the
  // logic below (which reads them) doesn't apply — only #totalBox needs
  // hiding here, matching the per-type no-slot case above it.
  // The reserve form's hidden type/days fields exist in two flavours: the
  // suffix:'' instance (per-type no-slot) and the suffix:'All' instance (every
  // type sold out). Keep whichever ones are in the DOM in sync with the
  // current selection — including in the ALL_UNAVAIL branch, which returns
  // early below before the suffix:'' writes further down.
  ['', 'All'].forEach(function (sfx) {
    const rt = document.getElementById('resType' + sfx);
    const rd = document.getElementById('resDays' + sfx);
    if (rt) rt.value = selectedType || '';
    if (rd) rd.value = selectedDays || '';
  });

  if (ALL_UNAVAIL) {
    if (totalBox) totalBox.style.display = 'none';
    syncBookedChrome(true);
    return;
  }
  if (!ctaBtn) return;

  const oType = document.getElementById('orderType');
  const oDays = document.getElementById('orderDays');
  if (oType) oType.value = selectedType || '';
  if (oDays) oDays.value = selectedDays || '';

  const hasSlot = selectedType ? AVAIL[selectedType] !== false : true;
  if (selectedType && !hasSlot) {
    ctaBtn.style.display = 'none';
    if (ctaSub) ctaSub.style.display = 'none';
    // Quoting "To send now ₱349" for a type that cannot be booked reads as a
    // price for something unavailable, so the summary goes with the form — and
    // so does the toggle that would open them.
    if (orderForm) orderForm.style.display = 'none';
    if (totalBox) totalBox.style.display = 'none';
    if (orderToggle) orderToggle.style.display = 'none';
    if (reserveSection) reserveSection.style.display = '';
    syncBookedChrome();
    return;
  }
  ctaBtn.style.display = '';
  if (orderForm) orderForm.style.display = '';
  if (totalBox) totalBox.style.display = '';
  if (orderToggle) orderToggle.style.display = '';
  if (reserveSection) reserveSection.style.display = 'none';
  syncBookedChrome();

  if (!selectedType) {
    ctaBtn.textContent = 'Pick an account type';
    ctaBtn.classList.add('gd-cta-wait');
    ctaBtn.disabled = true;
    if (ctaSub) ctaSub.style.display = 'none';
  } else if (!selectedDays) {
    ctaBtn.textContent = 'Pick a duration';
    ctaBtn.classList.add('gd-cta-wait');
    ctaBtn.disabled = true;
    if (ctaSub) ctaSub.style.display = 'none';
  } else {
    const rt = chargedRent(selectedType, selectedDays);
    const panelBasket = typeof PANEL_BASKET !== 'undefined' && PANEL_BASKET;
    if (panelBasket) {
      // The panel has no voucher field, so the gold button never shows a
      // struck voucher price. The figure is still the same total Reserve used.
      const added = panelBasketMatches();
      setRentCtaLabel(ctaBtn, added ? 'Added' : ('Add to basket — ₱' + rt.total), !added);
    } else if (rt.voucher && rt.discount > 0) {
      ctaBtn.innerHTML = 'Reserve now — <s>₱' + (rt.base + rt.deposit) + '</s> ₱' + rt.total;
    } else {
      ctaBtn.textContent = 'Reserve now — ₱' + rt.total;
    }
    ctaBtn.classList.remove('gd-cta-wait');
    ctaBtn.disabled = false;
    if (ctaSub) ctaSub.style.display = '';
  }
}

function basketRows() {
  if (window.phBasket && typeof window.phBasket.read === 'function') return window.phBasket.read();
  try {
    const raw = JSON.parse(localStorage.getItem('ph-basket') || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch (err) { return []; }
}

function panelBasketMatches() {
  if (typeof PANEL_GAME_ID === 'undefined' || !selectedType || !selectedDays) return false;
  return basketRows().some(row => String(row.id) === String(PANEL_GAME_ID) && row.type === selectedType && Number(row.days) === Number(selectedDays));
}

// Released-game rent panel only. Adds or replaces this game in ph-basket and
// opens the slide-out. It does not start checkout or a slot hold.
function addRentToBasket() {
  if (typeof PANEL_BASKET === 'undefined' || !PANEL_BASKET) return;
  const btn = document.getElementById('ctaBtn');
  if (!btn || btn.disabled || !selectedType || !selectedDays) return;
  if (!window.phBasket || typeof window.phBasket.addOrReplace !== 'function') return;
  const result = window.phBasket.addOrReplace(PANEL_GAME_ID, selectedType, selectedDays);
  if (result && result.full) {
    showValidation(result.message || 'Your basket is full (8 games). Remove one to add this game.');
  }
  updateCtaState();
}

// Mirrors whichever mode is active (rent or buy) into the fixed bottom bar.
// Kept independent from updateCtaState()/updateBuyPriceHeader() because its
// button copy is shorter ("Message us" vs "📘 Message Us on Facebook") and
// it has to represent both modes, not just rent.
function setStickyDeposit(text) {
  const el = document.getElementById('gdSbDeposit');
  if (el) el.textContent = text || '';
}

function syncStickyBar() {
  const kEl = document.getElementById('gdSbKicker');
  const aEl = document.getElementById('gdSbAmount');
  const bEl = document.getElementById('gdSbBtn');
  if (!kEl) return;

  if (currentMode === 'buy') {
    setStickyDeposit('');
    if (!selectedBuyType) {
      const amtEl = document.getElementById('phAmount');
      kEl.textContent = 'From';
      aEl.textContent = '₱' + (amtEl ? amtEl.dataset.defaultBuyAmount : '0');
      bEl.textContent = 'Pick a type';
      bEl.classList.add('gd-cta-wait');
    } else {
      const typeName = selectedBuyType === 'tr' ? 'Trophy · permanent' : 'Non-trophy · permanent';
      kEl.textContent = typeName;
      aEl.textContent = '₱' + BUY_PRICES[selectedBuyType];
      bEl.textContent = 'Message us';
      bEl.classList.remove('gd-cta-wait');
    }
    return;
  }

  // The bar's button mirrors the page's main action: Messenger when the game
  // can be rented, the "get in line" card when it's fully booked. It is never
  // "waiting" — only the figure on its left changes.
  bEl.classList.remove('gd-cta-wait');
  const note = document.getElementById('gdSbCode');
  if (note && (isBookedNow() || !selectedType || !selectedDays)) note.textContent = '';
  if (isBookedNow()) {
    bEl.textContent = 'Get in line';
    kEl.textContent = 'Fully booked';
    aEl.textContent = '';
    setStickyDeposit('');
  } else if (!selectedType || !selectedDays) {
    bEl.textContent = '💬 Message us';
    const amtEl = document.getElementById('phAmount');
    kEl.textContent = 'From';
    aEl.textContent = '₱' + (amtEl ? amtEl.dataset.defaultAmount : '0');
    setStickyDeposit('');
  } else {
    const rt = chargedRent(selectedType, selectedDays);
    kEl.textContent = 'Your total';
    aEl.textContent = '₱' + rt.total;
    if (rt.deposit > 0) {
      bEl.textContent = 'Rent now';
      setStickyDeposit('incl. ₱' + rt.deposit + ' deposit');
    } else {
      bEl.textContent = 'Rent now · ₱' + rt.total;
      setStickyDeposit('');
    }
    const note = document.getElementById('gdSbCode');
    if (note) note.textContent = rt.voucher && rt.discount > 0 ? rt.code + ' −₱' + rt.discount : '';
  }
}

// The "get in line" card that is showing: the per-type one (#lineCard) when
// the picked type is full, the all-types one (#lineCardAll) when every type is.
function visibleLineSuffix() {
  return ALL_UNAVAIL ? 'All' : '';
}

function handleStickyBarClick() {
  if (currentMode === 'buy') {
    if (!selectedBuyType) {
      document.getElementById('buyNtCard')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    document.getElementById('buyCtaBtn')?.click();
    return;
  }
  // Rent mode, fully booked: take them to the line card, name box ready.
  if (isBookedNow()) {
    const sfx = visibleLineSuffix();
    document.getElementById('lineCard' + sfx)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const name = document.getElementById('resFbName' + sfx);
    if (name) { try { name.focus({ preventScroll: true }); } catch (err) { name.focus(); } }
    return;
  }
  // Rent mode, rentable: the bar's button is the Messenger button.
  document.getElementById('ctaMsgPrimary')?.click();
}

function updateReserveLinks() {
  const typeLabel = selectedType === 'tr' ? 'Trophy Account' : selectedType === 'ps4' ? 'PS4 Primary Account' : selectedType === 'nt' ? 'Non-Trophy Account' : '';
  const daysLabel = selectedDays ? selectedDays + ' Days' : '';
  let totalLine = '';
  if (selectedType && selectedDays) {
    const rt = chargedRent(selectedType, selectedDays);
    // The rent the duration cards show; the deposit follows as its own part.
    // rt.total already includes the deposit, so naming it again after rt.total
    // used to count it twice (₱249 rent read as "₱349 + ₱100").
    totalLine = 'Total: ₱' + (rt.base - rt.discount);
    if (rt.voucher && rt.discount > 0) totalLine += ' (incl. ' + rt.code + ' −₱' + rt.discount + ')';
    else if (rt.discount > 0) totalLine += ' (incl. ' + rt.pct + '% promo discount)';
    if (rt.deposit  > 0) totalLine += ' + ₱' + rt.deposit + ' refundable deposit';
  }
  // The big Messenger button, its preview and its wording. Type and duration
  // are optional: whatever is picked is added to the message.
  const booked = isBookedNow();
  const msgText = PHMessengerText.buildMessage({ title: gameTitle, typeLabel, daysLabel, totalLine, booked });
  const msgLink = document.getElementById('ctaMsgPrimary');
  if (msgLink) msgLink.href = PHMessengerText.messengerHref(msgText);
  const msgMain = document.getElementById('ctaMsgMain');
  if (msgMain) {
    if (booked) msgMain.textContent = '💬 Ask us about this game';
    else if (selectedType && selectedDays) {
      const typeWord = selectedType === 'tr' ? 'Trophy' : selectedType === 'ps4' ? 'PS4 Primary' : 'Non-Trophy';
      const durWord = selectedDays === 7 ? 'Weekly' : 'Monthly';
      msgMain.textContent = 'Rent now · ' + typeWord + ' ' + durWord;
    } else msgMain.textContent = 'Rent now';
  }
  const msgSub = document.getElementById('ctaMsgSub');
  if (msgSub) msgSub.textContent = booked ? "We'll tell you when it frees up — or suggest a similar one" : 'Opens Messenger · we reply fastest there';
  const msgAsk = document.getElementById('ctaMsgAsk');
  if (msgAsk && msgLink) msgAsk.href = msgLink.href;
  const msgPreview = document.getElementById('ctaMsgPreview');
  if (msgPreview) msgPreview.textContent = msgText;
  // Fully booked: the "get in line" card is the main action, so the big
  // Messenger button steps aside and the card's small "Have a question?" link
  // carries the same message instead.
  const msgWrap = document.getElementById('ctaMsgWrap');
  if (msgWrap) msgWrap.hidden = booked;
  const typeName = selectedType === 'tr' ? 'Trophy' : selectedType === 'ps4' ? 'PS4 primary' : selectedType === 'nt' ? 'Non-trophy' : '';
  const nextDays = selectedType && typeof NEXT_DAYS !== 'undefined' ? NEXT_DAYS[selectedType] : null;
  const soonText = typeName && nextDays > 0
    ? ' · ' + typeName + ' frees up in about ' + nextDays + ' day' + (nextDays === 1 ? '' : 's')
    : '';
  ['', 'All'].forEach(sfx => {
    const ask = document.getElementById('lineAsk' + sfx);
    if (ask) ask.href = PHMessengerText.messengerHref(msgText);
    const soon = document.getElementById('lineSoon' + sfx);
    if (soon) soon.textContent = soonText;
  });
}

// The line card's name box is display:none. A check against it focuses a
// field the customer cannot see and never reaches the sheet.
function reserveNameIsShown(input) {
  if (!input || typeof window.getComputedStyle !== 'function') return !!input;
  const style = window.getComputedStyle(input);
  return style.display !== 'none' && style.visibility !== 'hidden';
}

function handleReserveFormSubmit(e, valMsgId) {
  const form = e.target && e.target.closest ? e.target.closest('form') : null;
  const nameInput = form && form.querySelector('[name="fb_name"]');
  const nameMissing = !nameInput || (reserveNameIsShown(nameInput) && nameInput.value.trim().length < 2);
  if (nameMissing) {
    e.preventDefault();
    const msg = 'Enter your Facebook / Messenger name.';
    const ids = valMsgId ? [valMsgId] : ['reserveValidationMsg1', 'reserveValidationMsg2'];
    ids.forEach(id => {
      const el = document.getElementById(id);
      if (el) { el.textContent = msg; el.style.display = 'block'; }
    });
    if (nameInput) nameInput.focus();
    return false;
  }
  if (!selectedDays) {
    e.preventDefault();
    const msg = '⚠️ Please select a rental duration (Weekly or Monthly) before continuing.';
    const ids = valMsgId ? [valMsgId] : ['reserveValidationMsg1','reserveValidationMsg2'];
    ids.forEach(id => {
      const el = document.getElementById(id);
      if (el && el.offsetParent !== null) { el.textContent = msg; el.style.display = 'block'; setTimeout(() => el.style.display='none', 4000); }
    });
    highlightDurationGrid();
    return false;
  }
  return true;
}

function handleReserveClick(e, type, valMsgId) {
  if (!selectedDays) {
    e.preventDefault();
    const msg = '⚠️ Please select a rental duration (Weekly or Monthly) before continuing.';
    const ids = valMsgId ? [valMsgId] : ['reserveValidationMsg1','reserveValidationMsg2'];
    ids.forEach(id => {
      const el = document.getElementById(id);
      if (el && el.offsetParent !== null) { el.textContent = msg; el.style.display = 'block'; setTimeout(() => el.style.display='none', 4000); }
    });
    highlightDurationGrid();
    return false;
  }
  return true;
}

function showValidation(msg) {
  const el = document.getElementById('ctaValidationMsg');
  if (!el) return;
  el.textContent = '⚠️ ' + msg; el.style.display = 'block';
  setTimeout(() => el.style.display = 'none', 4000);
}

function highlightDurationGrid() {
  const grid = document.getElementById('durationGrid');
  if (!grid) return;
  grid.classList.add('gd-dur-grid-shake');
  setTimeout(() => grid.classList.remove('gd-dur-grid-shake'), 600);
}

// Auto-select first available type on load
window.addEventListener('ph-basket-change', () => {
  if (typeof PANEL_BASKET !== 'undefined' && PANEL_BASKET) {
    updateCtaState();
    if (typeof updateBuyPriceHeader === 'function') updateBuyPriceHeader();
  }
});

window.addEventListener('DOMContentLoaded', () => {
  const preferred = (AVAIL.tr ? document.querySelector('input[name="rentalType"][value="tr"]') : null)
    || (AVAIL.nt ? document.querySelector('input[name="rentalType"][value="nt"]') : null)
    || (AVAIL.ps4 ? document.querySelector('input[name="rentalType"][value="ps4"]') : null)
    || document.querySelector('input[name="rentalType"]');
  if (preferred) { preferred.checked = true; onTypeChange(preferred); }
  else { syncStickyBar(); }
  const monthly = document.querySelector('.gd-dur-btn[data-days="30"]');
  if (monthly && !document.querySelector('.gd-dur-btn.active')) onDurChange(monthly);
  updateReserveLinks();
  // Auto-switch to buy tab if ?mode=buy
  if (new URLSearchParams(window.location.search).get('mode') === 'buy') {
    const buyBtn = document.getElementById('toggleBuy');
    if (buyBtn) setMode('buy');
  }
  const about = document.getElementById('gdAbout');
  const aboutBtn = document.getElementById('gdAboutMore');
  if (about && aboutBtn) {
    const fits = () => {
      const wasOpen = about.classList.contains('is-open');
      about.classList.add('is-open');
      const full = about.scrollHeight;
      const line = parseFloat(getComputedStyle(about).lineHeight) || 22;
      about.classList.toggle('is-open', wasOpen);
      aboutBtn.hidden = full <= line * 4 + 2;
    };
    aboutBtn.addEventListener('click', () => {
      const open = about.classList.toggle('is-open');
      aboutBtn.textContent = open ? 'Show less' : 'Read more';
      aboutBtn.setAttribute('aria-expanded', String(open));
    });
    fits();
    window.addEventListener('resize', () => { if (!about.classList.contains('is-open')) fits(); });
  }
});
