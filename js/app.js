/* 하늘농사 — 제품과 안내 문구를 data/*.json 에서 읽어 화면에 그립니다. */
(function () {
  'use strict';

  var BRAND_FALLBACK = '하늘농사';

  function qs(sel, root) { return (root || document).querySelector(sel); }
  function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function loadJSON(path) {
    return fetch(path, { cache: 'no-store' }).then(function (res) {
      if (!res.ok) throw new Error(path + ' ' + res.status);
      return res.json();
    });
  }

  function hasText(v) {
    return typeof v === 'string' && v.trim() !== '';
  }

  function telHref(v) {
    return 'tel:' + String(v).replace(/[^0-9+]/g, '');
  }

  function smsHref(v, body) {
    var digits = String(v).replace(/[^0-9+]/g, '');
    return 'sms:' + digits + '?body=' + encodeURIComponent(body);
  }

  function kakaoHref(v) {
    var s = String(v).trim();
    if (/^https?:\/\//i.test(s)) return s;
    return 'https://pf.kakao.com/' + s.replace(/^@/, '');
  }

  function priceLabel(product) {
    if (hasText(product.priceText)) return product.priceText.trim();
    var n = Number(product.price);
    if (isFinite(n) && n > 0) return n.toLocaleString('ko-KR') + '원';
    return '가격 문의';
  }

  function formatWon(value) {
    var n = Number(value);
    if (!isFinite(n) || n <= 0) return '';
    return Math.round(n).toLocaleString('ko-KR') + '원';
  }

  /* 가격표 한 칸의 문구: 숫자 가격이 있으면 '35,000원', 없으면 priceText, 그것도 없으면 '가격 문의' */
  function entryLabel(entry) {
    var won = formatWon(entry.price);
    if (won) return won;
    if (hasText(entry.priceText)) return entry.priceText.trim();
    return '가격 문의';
  }

  /* 한 제품을 '단위·가격' 줄 목록으로 편다.
     options 가 있으면 그 목록을, 없으면 제품 자체를 한 줄로 본다. */
  function variantsOf(product) {
    product = product || {};
    var list = [];

    (Array.isArray(product.options) ? product.options : []).forEach(function (opt) {
      if (!opt || typeof opt !== 'object') return;
      list.push({
        unit: hasText(opt.unit) ? opt.unit.trim() : (hasText(product.unit) ? product.unit.trim() : ''),
        price: Number(opt.price) || 0,
        priceText: hasText(opt.priceText) ? opt.priceText.trim() : '',
        soldout: typeof opt.soldout === 'boolean' ? opt.soldout : Boolean(product.soldout)
      });
    });

    if (!list.length) {
      list.push({
        unit: hasText(product.unit) ? product.unit.trim() : '',
        price: Number(product.price) || 0,
        priceText: hasText(product.priceText) ? product.priceText.trim() : '',
        soldout: Boolean(product.soldout)
      });
    }

    return list;
  }

  /* ── 사이트 문구 ─────────────────────────── */
  function applySite(site) {
    site = site || {};

    qsa('[data-site]').forEach(function (node) {
      var key = node.getAttribute('data-site');
      if (hasText(site[key])) node.textContent = site[key];
    });

    if (hasText(site.brand)) {
      document.title = site.brand + ' — 고추·구기자';
    }

    /* 농장 소개 */
    var farm = qs('#farm-intro');
    if (farm) {
      farm.textContent = '';
      (Array.isArray(site.farmIntro) ? site.farmIntro : []).forEach(function (p) {
        if (hasText(p)) farm.appendChild(el('p', null, p));
      });
    }

    /* 주문·배송 안내 */
    var guide = qs('#order-guide');
    if (guide) {
      guide.textContent = '';
      (Array.isArray(site.orderGuide) ? site.orderGuide : []).forEach(function (line) {
        if (hasText(line)) guide.appendChild(el('li', null, line));
      });
      if (!guide.children.length) guide.parentNode.hidden = true;
    }

    applyContact(site);
    applyBusinessInfo(site);
  }

  function applyContact(site) {
    var box = qs('#contact-actions');
    var empty = qs('#contact-empty');
    if (!box) return;
    box.textContent = '';

    var phone = hasText(site.phone) ? site.phone : (hasText(site.smsPhone) ? site.smsPhone : '');
    var sms = hasText(site.smsPhone) ? site.smsPhone : phone;

    var made = 0;

    if (phone) {
      var a = el('a', 'btn btn-sm', '전화 ' + phone.trim());
      a.href = telHref(phone);
      box.appendChild(a);
      made++;
    }

    if (sms) {
      var s = el('a', 'btn btn-sm', '문자 보내기');
      s.href = smsHref(sms, '[하늘농사] 주문 문의드립니다.');
      box.appendChild(s);
      made++;
    }

    if (hasText(site.kakaoChannel)) {
      var k = el('a', 'btn btn-sm kakao', '카카오톡 채널');
      k.href = kakaoHref(site.kakaoChannel);
      k.target = '_blank';
      k.rel = 'noopener';
      box.appendChild(k);
      made++;
    }

    if (hasText(site.email)) {
      var m = el('a', 'btn btn-sm', '이메일');
      m.href = 'mailto:' + site.email.trim();
      box.appendChild(m);
      made++;
    }

    if (empty) empty.hidden = made > 0;
  }

  function applyBusinessInfo(site) {
    var dl = qs('#biz-info');
    if (!dl) return;

    var rows = [
      ['상호', site.businessName, null],
      ['대표', site.ownerName, null],
      ['사업자등록번호', site.businessNumber, null],
      ['주소', site.address, null],
      ['이메일', site.email, function (v) { return 'mailto:' + String(v).trim(); }]
    ];

    dl.textContent = '';
    var made = 0;

    rows.forEach(function (row) {
      if (!hasText(row[1])) return;
      var div = el('div');
      div.appendChild(el('dt', null, row[0]));
      var dd = el('dd');
      if (row[2]) {
        var a = el('a', null, row[1].trim());
        a.href = row[2](row[1]);
        dd.appendChild(a);
      } else {
        dd.textContent = row[1].trim();
      }
      div.appendChild(dd);
      dl.appendChild(div);
      made++;
    });

    dl.hidden = made === 0;
  }

  /* ── 제품 카드 ─────────────────────────── */
  function placeholderIcon() {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 32 32');
    svg.setAttribute('aria-hidden', 'true');
    var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('fill', 'currentColor');
    path.setAttribute('d', 'M16 3c7.2 0 13 5.8 13 13s-5.8 13-13 13S3 23.2 3 16 8.8 3 16 3zm0 2a11 11 0 100 22 11 11 0 000-22zm0 4.2a1.3 1.3 0 011.3 1.3v5.2l3.4 2a1.3 1.3 0 01-1.3 2.3l-3.4-2-3.4 2a1.3 1.3 0 01-1.3-2.3l3.4-2v-5.2A1.3 1.3 0 0116 9.2z');
    svg.appendChild(path);
    return svg;
  }

  function makeThumb(product) {
    var thumb = el('div', 'thumb');

    var ph = el('div', 'thumb-ph');
    ph.appendChild(placeholderIcon());
    ph.appendChild(el('span', null, '사진 준비 중'));
    thumb.appendChild(ph);

    if (hasText(product.image)) {
      var img = el('img');
      img.alt = (hasText(product.name) ? product.name : '제품') + ' 사진';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.onerror = function () {
        thumb.classList.add('is-empty');
        img.remove();
      };
      img.src = product.image.trim();
      thumb.appendChild(img);
    } else {
      thumb.classList.add('is-empty');
    }

    return thumb;
  }

  function makeCard(product, site) {
    var card = el('article', 'card');
    if (product.soldout) card.classList.add('is-soldout');

    card.appendChild(makeThumb(product));

    var badgeText = null;
    if (product.soldout) badgeText = '품절';
    else if (product.badge) badgeText = String(product.badge);
    if (badgeText) {
      var badge = el('span', 'badge', badgeText);
      card.appendChild(badge);
    }

    var body = el('div', 'card-body');

    var title = el('h3', 'card-title');
    title.appendChild(el('span', 'card-name', hasText(product.name) ? product.name : '제품'));
    if (hasText(product.unit)) title.appendChild(el('span', 'card-unit', product.unit));
    body.appendChild(title);

    /* 용량별 가격(options)이 여러 개면 목록으로, 한 가지면 기존처럼 한 줄로 */
    var variants = variantsOf(product);
    if (variants.length > 1) {
      var optList = el('ul', 'card-options');
      variants.forEach(function (v) {
        var li = el('li');
        li.appendChild(el('span', 'opt-unit', v.unit || '기본'));
        li.appendChild(el('span', 'opt-price', entryLabel(v)));
        if (v.soldout) li.appendChild(el('span', 'opt-out', '품절'));
        optList.appendChild(li);
      });
      body.appendChild(optList);
    } else {
      body.appendChild(el('p', 'card-price', priceLabel(product)));
    }

    if (hasText(product.desc)) body.appendChild(el('p', 'card-desc', product.desc));

    var phone = hasText(site.phone) ? site.phone : (hasText(site.smsPhone) ? site.smsPhone : '');
    var sms = hasText(site.smsPhone) ? site.smsPhone : phone;

    if (phone || sms) {
      var actions = el('div', 'card-actions');
      var bodyText = '[하늘농사] ' + (hasText(product.name) ? product.name : '제품') + ' 주문 문의드립니다.';

      if (product.soldout) {
        var out = el('span', 'btn btn-sm btn-ghost', '품절');
        out.setAttribute('aria-disabled', 'true');
        out.style.pointerEvents = 'none';
        actions.appendChild(out);
      } else {
        if (phone) {
          var call = el('a', 'btn btn-sm btn-primary', '전화 주문');
          call.href = telHref(phone);
          actions.appendChild(call);
        }
        if (sms) {
          var text = el('a', 'btn btn-sm btn-ghost', '문자 주문');
          text.href = smsHref(sms, bodyText);
          actions.appendChild(text);
        }
      }
      body.appendChild(actions);
    }

    card.appendChild(body);
    return card;
  }

  function renderProducts(products, site) {
    var grid = qs('#product-grid');
    var errBox = qs('#products-error');
    if (!grid) return;

    grid.textContent = '';

    var list = (Array.isArray(products) ? products : []).filter(function (p) {
      return p && p.visible !== false;
    });

    if (!list.length) {
      var empty = el('p', 'loading', '지금은 내놓은 제품이 없습니다. 다음 수확 때 다시 찾아 주세요.');
      grid.appendChild(empty);
      return;
    }

    list.forEach(function (p) {
      grid.appendChild(makeCard(p, site || {}));
    });

    if (errBox) errBox.hidden = true;
  }

  /* ── 가격표 ───────────────────────────── */
  function makeEmptyRow(text) {
    var tr = el('tr');
    var td = el('td', 'price-table-empty', text);
    td.colSpan = 4;
    tr.appendChild(td);
    return tr;
  }

  function makeStatusCell(soldout) {
    var td = el('td', 'price-status');
    td.appendChild(el('span', 'status-pill ' + (soldout ? 'is-out' : 'is-on'), soldout ? '품절' : '판매중'));
    return td;
  }

  function renderPriceTable(products, site) {
    var body = qs('#price-table-body');
    if (!body) return;
    body.textContent = '';

    var list = (Array.isArray(products) ? products : []).filter(function (p) {
      return p && p.visible !== false;
    });

    if (!list.length) {
      body.appendChild(makeEmptyRow('지금은 가격표에 올린 품목이 없습니다. 다음 수확 때 다시 찾아 주세요.'));
    }

    list.forEach(function (product) {
      var variants = variantsOf(product);

      variants.forEach(function (v, index) {
        var tr = el('tr');

        if (!index) {
          var nameCell = el('th', 'price-name', hasText(product.name) ? product.name : '제품');
          nameCell.scope = variants.length > 1 ? 'rowgroup' : 'row';
          if (variants.length > 1) nameCell.rowSpan = variants.length;
          tr.appendChild(nameCell);
        }

        tr.appendChild(el('td', 'price-unit', v.unit || '—'));
        tr.appendChild(el('td', 'price-value', entryLabel(v)));
        tr.appendChild(makeStatusCell(v.soldout));
        body.appendChild(tr);
      });
    });

    applyPriceNotes(site || {});
  }

  function applyPriceNotes(site) {
    var box = qs('#price-table-notes');
    if (!box) return;
    box.textContent = '';
    var made = 0;

    if (hasText(site.shippingNote)) {
      box.appendChild(el('p', null, site.shippingNote.trim()));
      made++;
    }

    if (hasText(site.priceTableUpdated)) {
      var updated = site.priceTableUpdated.trim();
      var looksLikeDate = /^\d{4}\s?[-./년]/.test(updated);
      box.appendChild(el('p', 'updated', (looksLikeDate ? '가격 기준일: ' : '') + updated));
      made++;
    }

    box.hidden = made === 0;
  }

  function renderPriceTableError() {
    var body = qs('#price-table-body');
    if (!body) return;
    body.textContent = '';
    body.appendChild(makeEmptyRow('가격표를 불러오지 못했습니다. 잠시 뒤 새로 고쳐 주세요.'));
  }

  /* ── 시작 ─────────────────────────────── */
  var yearEl = qs('#year');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  var sitePromise = loadJSON('data/site.json').then(function (site) {
    applySite(site);
    return site;
  }).catch(function () {
    applySite({});
    return {};
  });

  Promise.all([
    sitePromise,
    loadJSON('data/products.json').catch(function (err) {
      console.error('제품 목록을 불러오지 못했습니다:', err);
      return null;
    })
  ]).then(function (results) {
    var site = results[0] || {};
    var products = results[1];

    if (products === null) {
      var grid = qs('#product-grid');
      if (grid) grid.textContent = '';
      var errBox = qs('#products-error');
      if (errBox) errBox.hidden = false;
      renderPriceTableError();
      applyPriceNotes(site);
      return;
    }

    renderProducts(products, site);
    renderPriceTable(products, site);
  });
})();
