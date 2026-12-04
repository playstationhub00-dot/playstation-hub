// Receipt content for the checkout pop-up and the order page.
// Pure data in, text out. The canvas painter only draws this model.
// Prices are the ones already stored on the order. Nothing here reprices a line.
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PHReceipt = api;
})(typeof window !== 'undefined' ? window : this, function () {
  var NOT_PAID = {
    awaiting_payment: 1,
    verifying_payment: 1,
    payment_rejected: 1,
    cancelled: 1,
    waitlisted: 1
  };
  var METHOD_LABELS = {
    gcash: 'GCash',
    maya: 'Maya',
    qrph: 'QR Ph',
    paypal: 'PayPal',
    bank: 'Bank transfer',
    gateway: 'Online payment'
  };

  function formatPeso(n) {
    var v = Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100;
    var body = Number.isInteger(v) ? String(v) : v.toFixed(2);
    var parts = body.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts.join('.');
  }

  function formatPht(iso) {
    var t = Date.parse(iso || '');
    if (!isFinite(t)) return '';
    var shifted = new Date(t + 8 * 60 * 60 * 1000);
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var h = shifted.getUTCHours();
    var min = String(shifted.getUTCMinutes()).padStart(2, '0');
    var ap = h < 12 ? 'AM' : 'PM';
    h = h % 12 || 12;
    return shifted.getUTCDate() + ' ' + months[shifted.getUTCMonth()] + ' ' + shifted.getUTCFullYear() + ', ' + h + ':' + min + ' ' + ap + ' PHT';
  }

  function cardish(value) {
    return /card/i.test(String(value == null ? '' : value));
  }

  function clean(value) {
    var s = String(value == null ? '' : value).trim();
    return cardish(s) ? '' : s;
  }

  function typeName(type) {
    return type === 'tr' ? 'Trophy' : type === 'ps4' ? 'PS4 Primary' : 'Non-Trophy';
  }

  function planName(item) {
    if (item && item.plan) return item.plan;
    if (item && item.is_buy) return 'Permanent';
    return Number(item && item.days) === 30 ? 'Monthly' : 'Weekly';
  }

  function lineFrom(item) {
    var row = item || {};
    var price = row.price;
    var free = !!row.free && !(Number(price) > 0);
    var type = row.type_name || typeName(row.account_type);
    var plan = planName(row);
    var detail = [type, plan].filter(Boolean).join(' · ');
    if (free) detail += ' · Free (Rent 2 Get 1)';
    var given = row.price_label != null && row.price_label !== '' ? row.price_label : row.priceLabel;
    return {
      title: row.game_title || row.title || '',
      detail: row.detail || detail,
      priceLabel: given != null && given !== '' ? String(given) : formatPeso(price),
      free: free
    };
  }

  function fileName(ref) {
    var safe = String(ref || 'order').replace(/[^\w.-]+/g, '');
    return 'PlayStationHub-receipt-' + (safe || 'order') + '.png';
  }

  function buildReceipt(input) {
    var src = input || {};
    var lines = (src.lines || []).map(lineFrom);
    var status = src.paid ? 'Paid' : 'Payment sent · being checked';
    var ref = src.ref || '';
    var paidWith = clean(src.methodLabel);
    var paidTo = clean(src.paidTo);
    var model = {
      brand: 'PLAYSTATION HUB',
      site: 'playstation-hub.com',
      heading: 'Rental receipt',
      ref: ref,
      fileName: fileName(ref),
      status: status,
      totalLabel: src.totalLabel == null ? '' : String(src.totalLabel),
      lines: lines,
      rows: [
        { label: 'Order', value: ref },
        { label: 'Date', value: formatPht(src.at) },
        { label: 'Facebook name', value: src.fb_name || '' },
        { label: 'Paid with', value: paidWith },
        { label: 'Paid to', value: paidTo },
        { label: 'Status', value: status }
      ],
      footer: 'Keep this for your records. Questions? Message us on Messenger with order ' + ref + '. This receipt updates to Paid once we confirm your payment.'
    };
    return model;
  }

  function methodOf(methods, key) {
    var want = String(key || '');
    var rows = methods || [];
    for (var i = 0; i < rows.length; i++) {
      if (rows[i] && rows[i].key === want) return rows[i];
    }
    return null;
  }

  function fromOrder(order, methods, extra) {
    var o = order || {};
    var more = extra || {};
    var items = (Array.isArray(o.items) && o.items.length) ? o.items : [{
      game_title: o.game_title,
      account_type: o.account_type,
      days: o.days,
      is_buy: o.is_buy,
      price: o.amount_due,
      free: false
    }];
    var method = methodOf(methods, o.payment_method);
    var label = '';
    var paidTo = '';
    var blocked = cardish(o.payment_method) || (method && (cardish(method.key) || cardish(method.label)));
    if (!blocked) {
      label = (method && method.label) || METHOD_LABELS[o.payment_method] || '';
      if (method) {
        paidTo = [method.account_name, method.account_number].filter(Boolean).join(' · ');
      }
    }
    var paid = more.paid != null ? !!more.paid : !NOT_PAID[String(o.state || '')];
    var totalLabel = more.totalLabel != null
      ? String(more.totalLabel)
      : formatPeso((Number(o.amount_due) || 0) + (Number(o.deposit_due) || 0));
    return buildReceipt({
      ref: o.ref,
      at: more.at || o.paid_at || o.created_at,
      fb_name: o.fb_name || '',
      methodLabel: label,
      paidTo: paidTo,
      paid: paid,
      totalLabel: totalLabel,
      lines: items
    });
  }

  function receiptText(model) {
    var src = model || {};
    var parts = [src.brand, src.site, src.heading];
    (src.rows || []).forEach(function (row) {
      parts.push(row.label, row.value);
    });
    (src.lines || []).forEach(function (line) {
      parts.push(line.title, line.detail, '₱' + line.priceLabel);
    });
    parts.push('Total sent', '₱' + src.totalLabel, src.footer);
    return parts.filter(function (part) { return part != null && part !== ''; }).join('\n');
  }

  var RECEIPT_FONT = '"Noto Sans", "Liberation Sans", sans-serif';

  function wrapText(ctx, text, max) {
    var words = String(text || '').split(/\s+/);
    var lines = [];
    var current = '';
    words.forEach(function (word) {
      var next = current ? current + ' ' + word : word;
      if (current && ctx.measureText(next).width > max) {
        lines.push(current);
        current = word;
      } else current = next;
    });
    if (current) lines.push(current);
    return lines.length ? lines : [''];
  }

  function paintReceipt(canvas, model) {
    if (!canvas || !canvas.getContext || !model) return false;
    var width = 720;
    var pad = 40;
    var ctx = canvas.getContext('2d');
    ctx.font = '14px ' + RECEIPT_FONT;
    var inner = width - pad * 2;
    var footerLines = wrapText(ctx, model.footer, inner);
    var height = 48 + 22 + 28 + (model.rows.length * 26) + 24;
    (model.lines || []).forEach(function (line) {
      ctx.font = '700 15px ' + RECEIPT_FONT;
      height += 22 + (wrapText(ctx, line.detail, inner - 120).length * 16) + 10;
    });
    height += 36 + (footerLines.length * 18) + 36;

    var scale = 2;
    canvas.width = width * scale;
    canvas.height = Math.ceil(height) * scale;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    var y = 48;
    ctx.fillStyle = '#111111';
    ctx.font = '700 20px ' + RECEIPT_FONT;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(model.brand, pad, y);
    ctx.fillStyle = '#666666';
    ctx.font = '13px ' + RECEIPT_FONT;
    ctx.textAlign = 'right';
    ctx.fillText(model.site, width - pad, y);
    y += 22;
    ctx.textAlign = 'left';
    ctx.fillText(model.heading, pad, y);
    y += 28;
    (model.rows || []).forEach(function (row) {
      ctx.fillStyle = '#666666';
      ctx.font = '14px ' + RECEIPT_FONT;
      ctx.textAlign = 'left';
      ctx.fillText(row.label, pad, y);
      ctx.font = '700 14px ' + RECEIPT_FONT;
      if (row.label === 'Status' && model.status !== 'Paid') ctx.fillStyle = '#b07a00';
      else if (row.label === 'Status') ctx.fillStyle = '#1a7f37';
      else ctx.fillStyle = '#111111';
      ctx.textAlign = 'right';
      ctx.fillText(row.value || '', width - pad, y);
      y += 26;
    });
    y += 4;
    ctx.strokeStyle = '#bbbbbb';
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(width - pad, y);
    ctx.stroke();
    ctx.setLineDash([]);
    y += 22;
    (model.lines || []).forEach(function (line) {
      ctx.fillStyle = '#111111';
      ctx.font = '700 15px ' + RECEIPT_FONT;
      ctx.textAlign = 'left';
      ctx.fillText(line.title || '', pad, y);
      ctx.textAlign = 'right';
      ctx.fillText('₱' + (line.priceLabel || ''), width - pad, y);
      y += 18;
      ctx.fillStyle = '#666666';
      ctx.font = '12px ' + RECEIPT_FONT;
      ctx.textAlign = 'left';
      wrapText(ctx, line.detail, inner - 8).forEach(function (part) {
        ctx.fillText(part, pad, y);
        y += 16;
      });
      y += 8;
    });
    y += 4;
    ctx.strokeStyle = '#bbbbbb';
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(width - pad, y);
    ctx.stroke();
    ctx.setLineDash([]);
    y += 28;
    ctx.fillStyle = '#111111';
    ctx.font = '700 18px ' + RECEIPT_FONT;
    ctx.textAlign = 'left';
    ctx.fillText('Total sent', pad, y);
    ctx.textAlign = 'right';
    ctx.fillText('₱' + (model.totalLabel || ''), width - pad, y);
    y += 28;
    ctx.fillStyle = '#777777';
    ctx.font = '12px ' + RECEIPT_FONT;
    ctx.textAlign = 'left';
    footerLines.forEach(function (part) {
      ctx.fillText(part, pad, y);
      y += 18;
    });
    return true;
  }

  function download(model) {
    if (typeof document === 'undefined' || !model) return;
    var canvas = document.createElement('canvas');
    paintReceipt(canvas, model);
    var name = model.fileName || fileName(model.ref);
    function save(url) {
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    if (canvas.toBlob) {
      canvas.toBlob(function (blob) {
        if (!blob) return;
        var url = URL.createObjectURL(blob);
        save(url);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      }, 'image/png');
      return;
    }
    save(canvas.toDataURL('image/png'));
  }

  return {
    formatPeso: formatPeso,
    formatPht: formatPht,
    fileName: fileName,
    buildReceipt: buildReceipt,
    fromOrder: fromOrder,
    receiptText: receiptText,
    paintReceipt: paintReceipt,
    download: download
  };
});
