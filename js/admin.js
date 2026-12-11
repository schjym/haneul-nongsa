/* 하늘농사 관리자 — 브라우저에서 GitHub 저장소의 data/products.json 을 직접 고칩니다.
   토큰은 이 브라우저(localStorage)에만 저장하고, 저장소에는 절대 올리지 않습니다. */
(function () {
  'use strict';

  var REPO = 'schjym/haneul-nongsa';
  var BRANCH = 'gh-pages';        // GitHub Pages 가 게시하는 브랜치
  var MIRROR_BRANCH = 'main';     // 같은 커밋을 가리키게 맞춰 두는 사본 브랜치
  var API = 'https://api.github.com';
  var TOKEN_KEY = 'haneul_nongsa_admin_token';
  var PRODUCTS_PATH = 'data/products.json';
  var SITE_PATH = 'data/site.json';
  var MAX_IMAGE_BYTES = 8 * 1024 * 1024;

  var token = '';
  var products = [];
  var sha = null;
  var site = null;
  var siteSha = null;
  var editingId = null;
  var editImage = '';
  var busy = false;

  function qs(sel) { return document.querySelector(sel); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  /* ── 토큰 저장 ─────────────────────────── */
  function readToken() {
    try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; }
  }
  function writeToken(v) {
    try { localStorage.setItem(TOKEN_KEY, v); } catch (e) { /* 저장 못 해도 이번에는 씀 */ }
  }
  function dropToken() {
    try { localStorage.removeItem(TOKEN_KEY); } catch (e) { /* 무시 */ }
  }

  /* ── GitHub API ────────────────────────── */
  function ApiError(status, message) {
    this.name = 'ApiError';
    this.status = status;
    this.message = message || ('GitHub 오류 ' + status);
  }
  ApiError.prototype = Object.create(Error.prototype);

  function friendly(status, fallback) {
    if (status === 401) return '토큰이 올바르지 않거나 만료되었습니다. 토큰을 다시 만들어 넣어 주세요.';
    if (status === 403) return '권한이 없습니다. 토큰의 Contents 권한이 Read and write 인지 확인해 주세요.';
    if (status === 404) return '저장소나 파일을 찾을 수 없습니다. 토큰의 Repository access 에 haneul-nongsa 가 있는지 확인해 주세요.';
    if (status === 409) return '다른 곳에서 먼저 저장했습니다. 새로 고침한 뒤 다시 시도해 주세요.';
    if (status === 422) return '저장 내용이 거부되었습니다. 사진 크기나 형식을 확인해 주세요.';
    if (status === 429 || status === 403) return '요청이 너무 잦습니다. 잠시 뒤 다시 시도해 주세요.';
    return fallback || ('저장하지 못했습니다. (오류 ' + status + ')');
  }

  function api(path, options) {
    options = options || {};
    var headers = {
      'Authorization': 'Bearer ' + token,
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
    if (options.body) headers['Content-Type'] = 'application/json';

    return fetch(API + path, {
      method: options.method || 'GET',
      headers: headers,
      body: options.body,
      cache: 'no-store'
    }).then(function (res) {
      if (res.status === 204) return null;
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
        if (!res.ok) {
          var msg = data && data.message ? data.message : '';
          if (res.status === 403 && /rate limit/i.test(msg)) {
            throw new ApiError(429, 'GitHub 요청 한도를 넘었습니다. 한 시간 뒤에 다시 시도해 주세요.');
          }
          throw new ApiError(res.status, friendly(res.status, msg));
        }
        return data;
      });
    }, function () {
      throw new ApiError(0, '인터넷 연결을 확인해 주세요.');
    });
  }

  /* ── base64 (UTF-8) ───────────────────── */
  function b64EncodeUtf8(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = '';
    var chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function b64DecodeUtf8(b64) {
    var clean = String(b64).replace(/\s/g, '');
    var bin = atob(clean);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }

  function fileToBase64(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var result = String(reader.result || '');
        var comma = result.indexOf(',');
        resolve(comma >= 0 ? result.slice(comma + 1) : result);
      };
      reader.onerror = function () { reject(new Error('사진을 읽지 못했습니다. 다른 파일로 해 보세요.')); };
      reader.readAsDataURL(file);
    });
  }

  /* ── 제품 읽기/쓰기 ─────────────────────── */
  function loadProducts() {
    return api('/repos/' + REPO + '/contents/' + PRODUCTS_PATH + '?ref=' + encodeURIComponent(BRANCH))
      .then(function (data) {
        if (!data || !data.content) throw new ApiError(0, '제품 파일을 읽지 못했습니다.');
        var text = b64DecodeUtf8(data.content);
        var parsed = JSON.parse(text);
        if (!Array.isArray(parsed)) throw new ApiError(0, '제품 파일 형식이 올바르지 않습니다.');
        products = parsed;
        sha = data.sha;
        return products;
      });
  }

  function syncMirror(commitSha) {
    // gh-pages 에 커밋한 결과를 main 브랜치도 같은 커밋으로 옮겨 둔다.
    if (!commitSha) return Promise.resolve();
    return api('/repos/' + REPO + '/git/refs/heads/' + MIRROR_BRANCH, {
      method: 'PATCH',
      body: JSON.stringify({ sha: commitSha, force: true })
    }).catch(function (err) {
      if (err.status === 404 || err.status === 422) {
        return api('/repos/' + REPO + '/git/refs', {
          method: 'POST',
          body: JSON.stringify({ ref: 'refs/heads/' + MIRROR_BRANCH, sha: commitSha })
        });
      }
      throw err;
    }).catch(function (err) {
      // 사본 브랜치를 못 맞춰도 사이트에는 반영되므로 알림만 남긴다
      console.warn('main 사본 브랜치를 맞추지 못했습니다:', err && err.message);
    });
  }

  function saveProducts(message) {
    var text = JSON.stringify(products, null, 2) + '\n';
    var body = {
      message: message,
      content: b64EncodeUtf8(text),
      branch: BRANCH
    };
    if (sha) body.sha = sha;

    return api('/repos/' + REPO + '/contents/' + PRODUCTS_PATH, {
      method: 'PUT',
      body: JSON.stringify(body)
    }).then(function (data) {
      if (data && data.content && data.content.sha) sha = data.content.sha;
      var commitSha = data && data.commit && data.commit.sha;
      return syncMirror(commitSha).then(function () { return data; });
    });
  }

  /* ── 사이트 문구(data/site.json) 읽기/쓰기 ─── */
  function loadSite() {
    return api('/repos/' + REPO + '/contents/' + SITE_PATH + '?ref=' + encodeURIComponent(BRANCH))
      .then(function (data) {
        if (!data || !data.content) throw new ApiError(0, '사이트 설정 파일을 읽지 못했습니다.');
        var parsed = JSON.parse(b64DecodeUtf8(data.content));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new ApiError(0, '사이트 설정 파일 형식이 올바르지 않습니다.');
        }
        site = parsed;
        siteSha = data.sha;
        return site;
      })
      .catch(function (err) {
        if (err && err.status === 404) { site = {}; siteSha = null; return site; }
        throw err;
      });
  }

  function saveSite(message) {
    var body = {
      message: message,
      content: b64EncodeUtf8(JSON.stringify(site, null, 2) + '\n'),
      branch: BRANCH
    };
    if (siteSha) body.sha = siteSha;

    return api('/repos/' + REPO + '/contents/' + SITE_PATH, {
      method: 'PUT',
      body: JSON.stringify(body)
    }).then(function (data) {
      if (data && data.content && data.content.sha) siteSha = data.content.sha;
      var commitSha = data && data.commit && data.commit.sha;
      return syncMirror(commitSha).then(function () { return data; });
    });
  }

  function loadAll() {
    return Promise.all([
      loadProducts(),
      loadSite().catch(function (err) {
        console.warn('사이트 설정을 읽지 못했습니다:', err && err.message);
        site = site || {};
        return site;
      })
    ]);
  }

  function uploadImage(file, id) {
    if (file.size > MAX_IMAGE_BYTES) {
      throw new Error('사진이 너무 큽니다(8MB 초과). 더 작은 사진으로 해 주세요.');
    }
    var ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!ext) ext = 'jpg';
    var safeId = String(id || 'item').replace(/[^a-zA-Z0-9_-]/g, '') || 'item';
    var stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
    var path = 'images/' + safeId + '-' + stamp + '.' + ext;

    return fileToBase64(file).then(function (b64) {
      return api('/repos/' + REPO + '/contents/' + path, {
        method: 'PUT',
        body: JSON.stringify({
          message: '사진 추가: ' + safeId + '.' + ext,
          content: b64,
          branch: BRANCH
        })
      });
    }).then(function () {
      return path;
    });
  }

  /* ── 화면 ─────────────────────────────── */
  function showLogin(message) {
    qs('#login').hidden = false;
    qs('#panel').hidden = true;
    var err = qs('#login-error');
    if (message) {
      err.textContent = message;
      err.hidden = false;
    } else {
      err.hidden = true;
    }
  }

  function showPanel() {
    qs('#login').hidden = true;
    qs('#panel').hidden = false;
  }

  function toast(message, isError) {
    var box = qs('#toast');
    box.textContent = message;
    box.classList.toggle('is-error', Boolean(isError));
    box.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { box.hidden = true; }, isError ? 7000 : 5000);
  }

  function setBusy(value) {
    busy = value;
    var btn = qs('#save-btn');
    if (btn) {
      btn.disabled = value;
      btn.textContent = value ? '저장하는 중…' : '저장하기';
    }
    qs('#refresh-btn').disabled = value;
    qs('#logout-btn').disabled = value;
  }

  function formError(message) {
    var box = qs('#form-error');
    if (!message) { box.hidden = true; box.textContent = ''; return; }
    box.textContent = message;
    box.hidden = false;
  }

  function priceLabel(p) {
    if (p.priceText && String(p.priceText).trim()) return String(p.priceText).trim();
    var n = Number(p.price);
    if (isFinite(n) && n > 0) return n.toLocaleString('ko-KR') + '원';
    return '가격 문의';
  }

  function thumbOf(p) {
    var box = el('div', 'ai-thumb');
    if (p.image && String(p.image).trim()) {
      var img = el('img');
      img.alt = (p.name || '제품') + ' 사진';
      img.loading = 'lazy';
      img.onerror = function () { img.remove(); box.textContent = '사진 없음'; };
      img.src = String(p.image).trim();
      box.appendChild(img);
    } else {
      box.textContent = '사진 없음';
    }
    return box;
  }

  function renderList() {
    var list = qs('#admin-list');
    var status = qs('#list-status');
    list.textContent = '';

    if (!products.length) {
      status.textContent = '올라가 있는 제품이 없습니다. 위에서 첫 제품을 올려 보세요.';
      status.hidden = false;
      return;
    }
    status.hidden = true;

    products.forEach(function (p, index) {
      var item = el('article', 'admin-item');
      item.dataset.id = p.id || '';

      item.appendChild(thumbOf(p));

      var main = el('div', 'ai-main');
      var name = el('p', 'ai-name', p.name || '(이름 없음)');
      if (p.unit) name.appendChild(el('span', null, ' ' + p.unit));
      main.appendChild(name);
      main.appendChild(el('p', 'ai-meta', priceLabel(p)));
      if (p.desc) main.appendChild(el('p', 'ai-desc', p.desc));

      var flags = el('div', 'ai-flags');
      if (p.soldout) flags.appendChild(el('span', 'tag soldout', '품절'));
      if (p.visible === false) flags.appendChild(el('span', 'tag hidden', '사이트에 숨김'));
      if (flags.children.length) main.appendChild(flags);

      item.appendChild(main);

      var actions = el('div', 'ai-actions');

      function addBtn(label, act, cls) {
        var b = el('button', cls || null, label);
        b.type = 'button';
        b.dataset.act = act;
        actions.appendChild(b);
        return b;
      }

      addBtn('수정', 'edit');
      addBtn(p.soldout ? '품절 해제' : '품절 표시', 'soldout');
      addBtn(p.visible === false ? '다시 보이기' : '숨기기', 'visible');
      addBtn('↑', 'up');
      addBtn('↓', 'down');
      addBtn('삭제', 'delete', 'danger');

      item.appendChild(actions);
      actions.addEventListener('click', function (ev) {
        var btn = ev.target.closest('button[data-act]');
        if (!btn) return;
        onItemAction(btn.dataset.act, index);
      });

      list.appendChild(item);
    });
  }

  /* ── 폼 채우기/비우기 ───────────────────── */
  function parseOptionsField(text) {
    var lines = String(text || '').split(/\r?\n/);
    var out = [];

    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i].trim();
      if (!raw) continue;

      var cut = raw.search(/[,，\t|·]/);
      if (cut < 0) {
        throw new Error((i + 1) + '번째 줄이 이상합니다. "단위, 가격" 형식으로 적어 주세요. (예: 1kg, 15000)');
      }

      var unit = raw.slice(0, cut).trim();
      var priceRaw = raw.slice(cut + 1).trim();
      if (!unit) throw new Error((i + 1) + '번째 줄에 단위가 비었습니다.');

      var opt = { unit: unit, price: 0 };
      if (!priceRaw || /문의/.test(priceRaw)) {
        opt.priceText = priceRaw || '가격 문의';
      } else {
        var num = Number(priceRaw.replace(/[,\s원]/g, ''));
        if (!isFinite(num) || num < 0) {
          throw new Error((i + 1) + '번째 줄의 가격을 숫자로 적어 주세요. 모르면 "가격 문의"라고 쓰세요.');
        }
        opt.price = Math.round(num);
        if (!opt.price) opt.priceText = '가격 문의';
      }

      out.push(opt);
    }

    return out;
  }

  function optionsToText(options) {
    return (Array.isArray(options) ? options : []).map(function (opt) {
      if (!opt || typeof opt !== 'object') return '';
      var unit = opt.unit ? String(opt.unit) : '';
      var n = Number(opt.price);
      var price = isFinite(n) && n > 0 ? String(Math.round(n)) : (opt.priceText || '가격 문의');
      return unit + ', ' + price;
    }).filter(function (line) { return line; }).join('\n');
  }

  function resetForm() {
    editingId = null;
    editImage = '';
    qs('#edit-id').value = '';
    qs('#product-form').reset();
    qs('#form-title').textContent = '새 제품 올리기';
    qs('#cancel-edit-btn').hidden = true;
    qs('#image-preview').hidden = true;
    qs('#image-preview-img').removeAttribute('src');
    qs('#p-image').value = '';
    formError('');
  }

  function fillForm(p) {
    editingId = p.id;
    editImage = p.image || '';
    qs('#form-title').textContent = '제품 고치기 — ' + (p.name || '');
    qs('#cancel-edit-btn').hidden = false;
    qs('#p-name').value = p.name || '';
    qs('#p-unit').value = p.unit || '';
    qs('#p-price').value = Number(p.price) > 0 ? String(p.price) : '';
    qs('#p-pricetext').value = p.priceText || '';
    qs('#p-options').value = optionsToText(p.options);
    qs('#p-desc').value = p.desc || '';
    qs('#p-image').value = '';
    formError('');

    if (editImage) {
      var img = qs('#image-preview-img');
      img.src = editImage;
      qs('#image-preview').hidden = false;
    } else {
      qs('#image-preview').hidden = true;
    }

    qs('#p-name').focus();
    qs('#product-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ── 동작 ─────────────────────────────── */
  function newId() {
    return 'p' + Date.now().toString(36);
  }

  function onItemAction(act, index) {
    if (busy) return;
    var p = products[index];
    if (!p) return;

    if (act === 'edit') { fillForm(p); return; }

    if (act === 'delete') {
      var ok = window.confirm('"' + (p.name || '제품') + '" 을(를) 목록에서 지울까요?\n사이트에서 바로 사라집니다. (사진 파일은 그대로 남습니다)');
      if (!ok) return;
      products.splice(index, 1);
      persist('제품 삭제: ' + (p.name || p.id), '삭제했습니다. 사이트에 1~2분 뒤 반영됩니다.');
      return;
    }

    if (act === 'soldout') {
      p.soldout = !p.soldout;
      persist('품절 ' + (p.soldout ? '표시' : '해제') + ': ' + (p.name || p.id), '품절 상태를 바꿨습니다.');
      return;
    }

    if (act === 'visible') {
      p.visible = p.visible === false;
      persist((p.visible ? '다시 보이기: ' : '숨기기: ') + (p.name || p.id), '숨김 상태를 바꿨습니다.');
      return;
    }

    if (act === 'up' || act === 'down') {
      var to = act === 'up' ? index - 1 : index + 1;
      if (to < 0 || to >= products.length) return;
      var moved = products.splice(index, 1)[0];
      products.splice(to, 0, moved);
      persist('제품 순서 바꾸기: ' + (moved.name || moved.id), '순서를 바꿨습니다.');
      return;
    }
  }

  function persist(message, doneText) {
    setBusy(true);
    renderList();
    saveProducts(message).then(function () {
      setBusy(false);
      renderList();
      toast(doneText || '저장했습니다. 사이트에 1~2분 뒤 반영됩니다.');
      if (editingId) resetForm();
    }).catch(function (err) {
      setBusy(false);
      toast(err.message || '저장하지 못했습니다.', true);
      // 서버 상태로 되돌린다
      refresh().catch(function () {});
    });
  }

  function refresh() {
    return loadAll().then(function () {
      renderList();
      fillSiteForm();
    }).catch(function (err) {
      var status = qs('#list-status');
      status.hidden = false;
      status.textContent = '제품 목록을 불러오지 못했습니다. ' + (err.message || '');
      throw err;
    });
  }

  /* ── 사진 미리 보기 ─────────────────────── */
  function onImagePick(ev) {
    var file = ev.target.files && ev.target.files[0];
    var wrap = qs('#image-preview');
    var img = qs('#image-preview-img');

    if (!file) {
      if (editImage) { img.src = editImage; wrap.hidden = false; }
      else wrap.hidden = true;
      return;
    }

    if (file.size > MAX_IMAGE_BYTES) {
      formError('사진이 너무 큽니다(8MB 초과). 더 작은 사진으로 해 주세요.');
      ev.target.value = '';
      return;
    }
    formError('');
    img.src = URL.createObjectURL(file);
    wrap.hidden = false;
  }

  function removeImage() {
    var input = qs('#p-image');
    input.value = '';
    editImage = '';
    var img = qs('#image-preview-img');
    img.removeAttribute('src');
    qs('#image-preview').hidden = true;
    formError('');
  }

  /* ── 저장 ─────────────────────────────── */
  function onSubmit(ev) {
    ev.preventDefault();
    if (busy) return;

    var name = qs('#p-name').value.trim();
    if (!name) { formError('제품 이름을 적어 주세요.'); qs('#p-name').focus(); return; }

    var priceRaw = qs('#p-price').value.trim();
    var priceNum = priceRaw === '' ? 0 : Math.round(Number(priceRaw));
    if (priceRaw !== '' && (!isFinite(priceNum) || priceNum < 0)) {
      formError('가격은 0보다 큰 숫자로 적어 주세요. 모르면 비워 두면 됩니다.');
      return;
    }

    var options;
    try {
      options = parseOptionsField(qs('#p-options').value);
    } catch (err) {
      formError(err.message);
      qs('#p-options').focus();
      return;
    }

    var base = editingId ? products.find(function (p) { return p.id === editingId; }) : null;
    if (editingId && !base) { formError('고칠 제품을 찾지 못했습니다. 새로 고침해 주세요.'); return; }

    var id = editingId || newId();
    var priceText = qs('#p-pricetext').value.trim();
    var file = qs('#p-image').files && qs('#p-image').files[0];

    // 고칠 때는 기존 항목의 다른 칸(options 등)을 잃지 않도록 복사해서 고친다
    var product = base
      ? JSON.parse(JSON.stringify(base))
      : { id: id, name: '', unit: '', price: 0, priceText: '', desc: '', image: '', soldout: false, visible: true };

    product.id = id;
    product.name = name;
    product.unit = qs('#p-unit').value.trim();
    product.price = priceNum;
    product.priceText = priceText || (priceNum > 0 ? '' : '가격 문의');
    product.desc = qs('#p-desc').value.trim();
    product.image = editImage || '';
    if (!base) {
      product.soldout = false;
      product.visible = true;
    }
    if (options.length) product.options = options;
    else delete product.options;

    setBusy(true);
    formError('');

    var uploadStep = file
      ? uploadImage(file, id).then(function (path) { product.image = path; })
      : Promise.resolve();

    uploadStep.then(function () {
      if (base) {
        var at = products.indexOf(base);
        products[at] = product;
      } else {
        products.push(product);
      }
      return saveProducts((base ? '제품 수정: ' : '제품 추가: ') + name);
    }).then(function () {
      setBusy(false);
      resetForm();
      renderList();
      toast('저장했습니다. 사이트에 1~2분 뒤 반영됩니다.');
    }).catch(function (err) {
      setBusy(false);
      formError(err.message || '저장하지 못했습니다.');
      // 목록이 서버와 어긋났을 수 있으니 다시 읽되, 작성 중인 폼은 그대로 둔다
      loadProducts().then(renderList).catch(function () {});
    });
  }

  /* ── 가격표·배송 안내 문구 ───────────────── */
  function siteError(message) {
    var box = qs('#site-form-error');
    if (!box) return;
    if (!message) { box.hidden = true; box.textContent = ''; return; }
    box.textContent = message;
    box.hidden = false;
  }

  function fillSiteForm() {
    site = site || {};
    qs('#s-shipping-note').value = typeof site.shippingNote === 'string' ? site.shippingNote : '';
    qs('#s-price-updated').value = typeof site.priceTableUpdated === 'string' ? site.priceTableUpdated : '';
    siteError('');
  }

  function onSiteSubmit(ev) {
    ev.preventDefault();
    // 사이트 설정을 못 읽었으면 빈 파일로 덮어써 다른 값이 날아갈 수 있으므로 막는다
    if (!site || !Object.keys(site).length) {
      siteError('사이트 설정을 불러오지 못해 저장하지 않았습니다. 위의 [새로 고침]을 눌러 다시 시도해 주세요.');
      return;
    }

    var btn = qs('#site-save-btn');
    var note = qs('#s-shipping-note').value.trim();
    var updated = qs('#s-price-updated').value.trim();

    if (note) site.shippingNote = note;
    else delete site.shippingNote;

    if (updated) site.priceTableUpdated = updated;
    else delete site.priceTableUpdated;

    btn.disabled = true;
    btn.textContent = '저장하는 중…';
    siteError('');

    saveSite('가격표 안내 문구 수정').then(function () {
      btn.disabled = false;
      btn.textContent = '안내 문구 저장';
      toast('안내 문구를 저장했습니다. 사이트에 1~2분 뒤 반영됩니다.');
    }).catch(function (err) {
      btn.disabled = false;
      btn.textContent = '안내 문구 저장';
      siteError(err.message || '저장하지 못했습니다.');
      loadSite().then(fillSiteForm).catch(function () {});
    });
  }

  /* ── 로그인 ───────────────────────────── */
  function onLogin(ev) {
    ev.preventDefault();
    var input = qs('#token');
    var value = input.value.trim();
    var btn = qs('#login-btn');

    if (!value) {
      var err = qs('#login-error');
      err.textContent = '토큰을 붙여넣어 주세요.';
      err.hidden = false;
      return;
    }

    btn.disabled = true;
    btn.textContent = '확인하는 중…';
    token = value;

    loadAll().then(function () {
      writeToken(value);
      btn.disabled = false;
      btn.textContent = '저장하고 들어가기';
      input.value = '';
      showPanel();
      renderList();
      fillSiteForm();
      qs('#login-error').hidden = true;
      toast('들어왔습니다. 제품을 올리거나 고칠 수 있습니다.');
    }).catch(function (err) {
      token = '';
      btn.disabled = false;
      btn.textContent = '저장하고 들어가기';
      showLogin(err.message || '토큰을 확인하지 못했습니다.');
    });
  }

  function onLogout() {
    dropToken();
    token = '';
    products = [];
    sha = null;
    site = null;
    siteSha = null;
    resetForm();
    qs('#admin-list').textContent = '';
    qs('#s-shipping-note').value = '';
    qs('#s-price-updated').value = '';
    siteError('');
    showLogin();
  }

  /* ── 시작 ─────────────────────────────── */
  document.addEventListener('DOMContentLoaded', function () {
    qs('#login-form').addEventListener('submit', onLogin);
    qs('#product-form').addEventListener('submit', onSubmit);
    qs('#site-form').addEventListener('submit', onSiteSubmit);
    qs('#cancel-edit-btn').addEventListener('click', resetForm);
    qs('#remove-image-btn').addEventListener('click', removeImage);
    qs('#p-image').addEventListener('change', onImagePick);
    qs('#logout-btn').addEventListener('click', onLogout);
    qs('#refresh-btn').addEventListener('click', function () {
      if (busy) return;
      setBusy(true);
      refresh().then(function () {
        setBusy(false);
        toast('새로 읽었습니다.');
      }).catch(function (err) {
        setBusy(false);
        toast(err.message || '불러오지 못했습니다.', true);
      });
    });

    var saved = readToken();
    if (!saved) { showLogin(); return; }

    token = saved;
    loadAll().then(function () {
      showPanel();
      renderList();
      fillSiteForm();
    }).catch(function (err) {
      if (err.status === 401 || err.status === 403 || err.status === 404) {
        dropToken();
        token = '';
        showLogin(err.message === '인터넷 연결을 확인해 주세요.' ? err.message : (err.message + ' 토큰을 다시 넣어 주세요.'));
      } else {
        showPanel();
        var status = qs('#list-status');
        status.hidden = false;
        status.textContent = err.message || '제품 목록을 불러오지 못했습니다.';
      }
    });
  });
})();
