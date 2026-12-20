/**
 * 하늘농사 공유 주문판 — Google Apps Script 백엔드 (Code.gs)
 * =====================================================================
 * · 시트: 하늘농사_주문관리
 *   https://docs.google.com/spreadsheets/d/1WDFfet11Bo5e0MKVYQLBzjcj_FO_8B4eNHBD2DydRLE/edit
 * · 시트 이름: orders
 * · 헤더(1행):
 *   order_id | created_at | updated_at | name | phone | address | items_json |
 *   items_summary | estimated_total | shipping_fee | request_note | pw_hash |
 *   status | admin_note
 *
 * 배포 방법(자세한 내용은 같은 폴더 README.md 참고):
 *   1. 위 스프레드시트 → 확장 프로그램 → Apps Script 를 연다.
 *   2. 기본 Code.gs 내용을 모두 지우고 이 파일 내용을 붙여넣은 뒤 저장한다.
 *   3. 오른쪽 위 '배포' → '새 배포' → 유형 '웹 앱'
 *      - 다음 사용자로 실행: 나
 *      - 액세스 권한이 있는 사용자: 모든 사용자(익명 포함)
 *      → 배포 → '웹 앱 URL'(.../exec) 복사
 *   4. schjym/haneul-nongsa 의 index.html 안 ORDER_API_URL 에 그 .../exec 주소를 붙여넣는다.
 *   5. 사이트 '관리자 모드'에서 '관리자 비밀번호 최초 설정'을 눌러 관리자 비밀번호를 정한다.
 *      (ADMIN_HASH 는 이 스크립트의 Script Properties 에 salt$hash 형태로 저장된다.)
 *
 * API 요약
 *  - GET  ?action=health       → { ok:true }
 *  - GET  ?action=list         → 주문 목록(서버에서 이름·연락처·주소·요청사항 마스킹, 개인정보 원문 미노출)
 *  - GET  ?action=admin_info   → { ok:true, admin_set:true|false, admin_salt }
 *  - POST { action:'create' }                 → 새 주문 등록(상태 '접수', pw_hash 저장)
 *  - POST { action:'verify_user' }            → order_id + pw_hash 일치 확인(성공 시에만 수정용 본인 주문 원문 반환)
 *  - POST { action:'update_by_user' }         → order_id + pw_hash 일치 시 발송 전 주문 수정/취소
 *  - POST { action:'admin_init' }             → ADMIN_HASH 최초 설정(이미 있으면 현재 admin_hash 검증 후 변경)
 *  - POST { action:'admin_list' }             → 관리자 전체 정보 조회(admin_hash 검증)
 *  - POST { action:'admin_update' }           → 관리자 상태 변경/메모/주문 내용 수정
 *  - POST { action:'admin_delete' }           → 관리자 주문 삭제
 *
 * CORS 우회를 위해 클라이언트는 POST 를 Content-Type: text/plain 으로 보내고,
 * 본문에 JSON 문자열을 담는다. 이 스크립트는 e.postData.contents 를 JSON 으로 해석한다.
 */

var SPREADSHEET_ID = '1WDFfet11Bo5e0MKVYQLBzjcj_FO_8B4eNHBD2DydRLE';
var SHEET_NAME = 'orders';
var HEADERS = [
  'order_id', 'created_at', 'updated_at', 'name', 'phone', 'address',
  'items_json', 'items_summary', 'estimated_total', 'shipping_fee',
  'request_note', 'pw_hash', 'status', 'admin_note'
];
var STATUSES = ['접수', '입금확인', '준비중', '발송', '배송완료', '취소'];
var LOCKED_STATUSES = ['발송', '배송완료'];
var ADMIN_HASH_KEY = 'ADMIN_HASH';

/* ------------------------------------------------------------------ */
/* HTTP 진입점                                                        */
/* ------------------------------------------------------------------ */

function doGet(e) {
  try {
    var action = (e && e.parameter && e.parameter.action) || 'health';
    if (action === 'health') {
      return json_({ ok: true, service: 'haneulnongsa-orders', time: new Date().toISOString() });
    }
    if (action === 'list') {
      return json_(listMasked_());
    }
    if (action === 'admin_info') {
      return json_(adminInfo_());
    }
    return json_({ ok: false, error: '알 수 없는 요청입니다: ' + action });
  } catch (err) {
    return json_({ ok: false, error: errorMessage_(err) });
  }
}

function doPost(e) {
  try {
    var body = parseBody_(e);
    var action = String(body.action || '');
    if (action === 'create') return json_(createOrder_(body));
    if (action === 'verify_user') return json_(verifyUser_(body));
    if (action === 'update_by_user') return json_(updateByUser_(body));
    if (action === 'admin_init') return json_(adminInit_(body));
    if (action === 'admin_list') return json_(adminList_(body));
    if (action === 'admin_update') return json_(adminUpdate_(body));
    if (action === 'admin_delete') return json_(adminDelete_(body));
    return json_({ ok: false, error: '알 수 없는 요청입니다: ' + action });
  } catch (err) {
    return json_({ ok: false, error: errorMessage_(err) });
  }
}

/* ------------------------------------------------------------------ */
/* 공통 유틸                                                          */
/* ------------------------------------------------------------------ */

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function errorMessage_(err) {
  if (!err) return '알 수 없는 오류가 발생했습니다.';
  return String(err.message ? err.message : err);
}

function parseBody_(e) {
  if (!e) return {};
  if (e.postData && e.postData.contents) {
    var raw = e.postData.contents;
    try {
      var parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch (err) {
      // application/x-www-form-urlencoded 로 들어온 경우도 받아준다.
      if (raw.indexOf('=') >= 0) {
        var out = {};
        raw.split('&').forEach(function (pair) {
          var kv = pair.split('=');
          var k = decodeURIComponent(kv[0].replace(/\+/g, ' '));
          var v = decodeURIComponent((kv[1] || '').replace(/\+/g, ' '));
          out[k] = v;
        });
        return out;
      }
      throw new Error('요청 본문(JSON)을 해석하지 못했습니다.');
    }
  }
  if (e.parameter) return e.parameter;
  return {};
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function sheet_() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
  }
  if (sh.getLastRow() < 1 || String(sh.getRange(1, 1).getValue()) !== HEADERS[0]) {
    sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
    try { sh.setFrozenRows(1); } catch (err) {}
  }
  return sh;
}

function readOrders_() {
  var sh = sheet_();
  var lastRow = sh.getLastRow();
  if (lastRow < 2) return [];
  var values = sh.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var r = values[i];
    if (!r[0] && !r[3]) continue; // 빈 줄 건너뜀
    out.push({
      rowIndex: i + 2,
      order_id: String(r[0] == null ? '' : r[0]),
      created_at: r[1],
      updated_at: r[2],
      name: String(r[3] == null ? '' : r[3]),
      phone: String(r[4] == null ? '' : r[4]),
      address: String(r[5] == null ? '' : r[5]),
      items_json: String(r[6] == null ? '' : r[6]),
      items_summary: String(r[7] == null ? '' : r[7]),
      estimated_total: String(r[8] == null ? '' : r[8]),
      shipping_fee: r[9],
      request_note: String(r[10] == null ? '' : r[10]),
      pw_hash: String(r[11] == null ? '' : r[11]),
      status: String(r[12] == null ? '' : r[12]) || '접수',
      admin_note: String(r[13] == null ? '' : r[13])
    });
  }
  return out;
}

function findOrder_(orderId) {
  var id = String(orderId || '').trim();
  if (!id) return null;
  var rows = readOrders_();
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].order_id === id) return rows[i];
  }
  return null;
}

function rowValues_(rec) {
  return [
    rec.order_id, rec.created_at, rec.updated_at, rec.name, rec.phone, rec.address,
    rec.items_json, rec.items_summary, rec.estimated_total, rec.shipping_fee,
    rec.request_note, rec.pw_hash, rec.status, rec.admin_note
  ];
}

function writeOrderRow_(sh, rec) {
  sh.getRange(rec.rowIndex, 1, 1, HEADERS.length).setValues([rowValues_(rec)]);
}

function toMs_(v) {
  if (typeof v === 'number' && isFinite(v)) return v;
  var n = Number(v);
  if (isFinite(n) && n > 0) return n;
  var p = Date.parse(String(v || ''));
  return isFinite(p) ? p : 0;
}

function newOrderId_() {
  return 'ord-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
}

function comma_(n) {
  var s = String(Math.round(Number(n) || 0));
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/* ------------------------------------------------------------------ */
/* 마스킹 (목록 응답에는 개인정보 원문을 절대 넣지 않는다)              */
/* ------------------------------------------------------------------ */

function maskName_(name) {
  var chars = String(name == null ? '' : name).trim().split('');
  if (!chars.length) return '';
  if (chars.length === 1) return '*';
  if (chars.length === 2) return chars[0] + '*';
  var stars = '';
  for (var i = 0; i < chars.length - 2; i++) stars += '*';
  return chars[0] + stars + chars[chars.length - 1];
}

function maskPhone_(phone) {
  var digits = String(phone == null ? '' : phone).replace(/\D/g, '');
  if (digits.length === 11) return digits.slice(0, 3) + '-****-' + digits.slice(7);
  if (digits.length === 10 && digits.slice(0, 2) === '02') return '02-****-' + digits.slice(6);
  if (digits.length === 10) return digits.slice(0, 3) + '-***-' + digits.slice(6);
  if (digits.length === 9 && digits.slice(0, 2) === '02') return '02-***-' + digits.slice(5);
  if (digits.length > 4) return '****-' + digits.slice(-4);
  return digits ? '****' : '';
}

function maskAddress_(address) {
  var tokens = String(address == null ? '' : address).trim().split(/\s+/)
    .map(function (t) { return t.replace(/,$/, ''); })
    .filter(function (t) { return t.length > 0; });
  var hadPostcode = false;
  if (tokens.length && /^\(?\d{5}\)?$/.test(tokens[0])) {
    tokens.shift();
    hadPostcode = true;
  }
  if (!tokens.length) return '';
  var limit = Math.min(tokens.length, 4);
  var keep = -1, i;
  for (i = 0; i < limit; i++) { if (/구$/.test(tokens[i])) keep = i; }
  if (keep < 0) { for (i = 0; i < limit; i++) { if (/(시|군)$/.test(tokens[i])) keep = i; } }
  if (keep < 0) { for (i = 0; i < limit; i++) { if (/도$/.test(tokens[i])) keep = i; } }
  if (keep < 0) return '***';
  var shown = tokens.slice(0, keep + 1).join(' ');
  if (hadPostcode || keep < tokens.length - 1) shown += ' ***';
  return shown;
}

/* ------------------------------------------------------------------ */
/* 상품·금액 계산                                                     */
/* ------------------------------------------------------------------ */

function sanitizeItems_(rawItems) {
  if (!Array.isArray(rawItems) || !rawItems.length) {
    throw new Error('상품을 먼저 선택해 주세요.');
  }
  if (rawItems.length > 30) {
    throw new Error('한 번에 주문할 수 있는 상품 종류가 너무 많습니다.');
  }
  var out = [];
  for (var i = 0; i < rawItems.length; i++) {
    var it = rawItems[i] || {};
    var name = String(it.name == null ? '' : it.name).trim().slice(0, 80);
    var unit = String(it.unit == null ? '' : it.unit).trim().slice(0, 40);
    var lo = Number(it.lo), hi = Number(it.hi), qty = Number(it.qty);
    if (!name || !unit) throw new Error('상품 정보가 올바르지 않습니다.');
    if (!isFinite(lo) || !isFinite(hi) || lo < 0 || hi < lo || hi > 100000000) {
      throw new Error('상품 가격 정보가 올바르지 않습니다.');
    }
    if (!isFinite(qty) || Math.floor(qty) !== qty || qty < 1 || qty > 999) {
      throw new Error('수량은 1~999 사이 숫자여야 합니다.');
    }
    out.push({ name: name, unit: unit, lo: Math.round(lo), hi: Math.round(hi), qty: qty });
  }
  return out;
}

function parseItems_(jsonText) {
  try {
    var parsed = JSON.parse(String(jsonText || '[]'));
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    return [];
  }
}

function totalsFor_(items) {
  var lo = 0, hi = 0;
  for (var i = 0; i < items.length; i++) {
    lo += (Number(items[i].lo) || 0) * (Number(items[i].qty) || 0);
    hi += (Number(items[i].hi) || 0) * (Number(items[i].qty) || 0);
  }
  var fee;
  if (lo >= 30000) fee = 0;
  else if (hi < 30000) fee = 3500;
  else fee = ''; // 확정 금액이 3만 원을 넘는지에 따라 결정
  var goods = comma_(lo) + (lo === hi ? '' : '~' + comma_(hi)) + '원';
  var total;
  if (fee === '') {
    total = goods + ' + 배송비';
  } else {
    total = comma_(lo + fee) + (lo === hi ? '' : '~' + comma_(hi + fee)) + '원';
  }
  var summary = items.map(function (it) {
    return it.name + ' ' + it.unit + ' ×' + it.qty;
  }).join(', ');
  return {
    lo: lo, hi: hi, goods: goods, shippingFee: fee, total: total, summary: summary
  };
}

/* ------------------------------------------------------------------ */
/* 비밀번호 해시 도우미                                               */
/* ------------------------------------------------------------------ */

function pwSaltOf_(stored) {
  var s = String(stored || '');
  var idx = s.indexOf('$');
  return idx > 0 ? s.slice(0, idx) : '';
}

function pwHashOf_(stored) {
  var s = String(stored || '');
  var idx = s.indexOf('$');
  return idx >= 0 ? s.slice(idx + 1) : '';
}

function hashEqual_(a, b) {
  a = String(a || '').toLowerCase();
  b = String(b || '').toLowerCase();
  if (!a || a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function validatePwFields_(pwSalt, pwHash) {
  var salt = String(pwSalt || '');
  var hash = String(pwHash || '').toLowerCase();
  if (!/^[0-9a-f]{16,64}$/.test(salt)) throw new Error('비밀번호 salt 형식이 올바르지 않습니다.');
  if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error('비밀번호 해시 형식이 올바르지 않습니다.');
  return { salt: salt, hash: hash };
}

function userMatchesHash_(rec, givenHash) {
  var storedHash = pwHashOf_(rec.pw_hash);
  if (!storedHash) return false;
  return hashEqual_(storedHash, givenHash);
}

/* ------------------------------------------------------------------ */
/* 응답 변환                                                          */
/* ------------------------------------------------------------------ */

function maskedOrder_(rec) {
  var items = parseItems_(rec.items_json);
  return {
    id: rec.order_id,
    createdAt: toMs_(rec.created_at),
    updatedAt: toMs_(rec.updated_at),
    name: maskName_(rec.name),
    phone: maskPhone_(rec.phone),
    address: maskAddress_(rec.address),
    memo: rec.request_note ? '*** (마스킹됨)' : '',
    hasMemo: !!rec.request_note,
    items: items,
    itemsSummary: rec.items_summary,
    estimatedTotal: rec.estimated_total,
    shippingFee: rec.shipping_fee,
    status: rec.status || '접수',
    masked: true,
    hasPassword: !!rec.pw_hash,
    pwSalt: pwSaltOf_(rec.pw_hash)
  };
}

/* 비밀번호 확인(verify_user)에 성공한 본인에게만 돌려주는 원문 — 목록(list)에는 절대 쓰지 않는다. */
function userOrder_(rec) {
  return {
    id: rec.order_id,
    createdAt: toMs_(rec.created_at),
    updatedAt: toMs_(rec.updated_at),
    name: rec.name,
    phone: rec.phone,
    address: rec.address,
    memo: rec.request_note,
    items: parseItems_(rec.items_json),
    status: rec.status || '접수'
  };
}

function adminOrder_(rec) {
  var items = parseItems_(rec.items_json);
  return {
    id: rec.order_id,
    createdAt: toMs_(rec.created_at),
    updatedAt: toMs_(rec.updated_at),
    name: rec.name,
    phone: rec.phone,
    address: rec.address,
    memo: rec.request_note,
    hasMemo: !!rec.request_note,
    items: items,
    itemsSummary: rec.items_summary,
    estimatedTotal: rec.estimated_total,
    shippingFee: rec.shipping_fee,
    status: rec.status || '접수',
    adminNote: rec.admin_note || '',
    masked: false,
    hasPassword: !!rec.pw_hash,
    pwSalt: pwSaltOf_(rec.pw_hash)
  };
}

/* ------------------------------------------------------------------ */
/* 주문 등록 · 본인 확인 · 수정/취소                                   */
/* ------------------------------------------------------------------ */

function listMasked_() {
  var rows = readOrders_();
  var list = rows.map(maskedOrder_);
  list.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
  return { ok: true, orders: list };
}

function createOrder_(body) {
  var name = String(body.name == null ? '' : body.name).trim();
  var phone = String(body.phone == null ? '' : body.phone).trim();
  var address = String(body.address == null ? '' : body.address).trim();
  var memo = String(body.memo == null ? '' : body.memo).trim();
  if (!name || name.length > 60) throw new Error('이름을 올바르게 입력해 주세요.');
  if (!phone || phone.replace(/\D/g, '').length < 8) throw new Error('연락처를 올바르게 입력해 주세요.');
  if (!address || address.length > 300) throw new Error('주소를 올바르게 입력해 주세요.');
  if (memo.length > 500) throw new Error('요청사항은 500자 이내로 입력해 주세요.');

  var pw = validatePwFields_(body.pw_salt, body.pw_hash);
  var items = sanitizeItems_(body.items);
  var totals = totalsFor_(items);
  var now = Date.now();

  var rec = {
    order_id: newOrderId_(),
    created_at: now,
    updated_at: now,
    name: name,
    phone: phone,
    address: address,
    items_json: JSON.stringify(items),
    items_summary: totals.summary,
    estimated_total: totals.total,
    shipping_fee: totals.shippingFee,
    request_note: memo,
    pw_hash: pw.salt + '$' + pw.hash,
    status: '접수',
    admin_note: ''
  };

  var created = withLock_(function () {
    var sh = sheet_();
    var rowIndex = sh.getLastRow() + 1;
    rec.rowIndex = rowIndex;
    sh.getRange(rowIndex, 1, 1, HEADERS.length).setValues([rowValues_(rec)]);
    return rec;
  });

  return { ok: true, order: maskedOrder_(created) };
}

function verifyUser_(body) {
  var orderId = String(body.order_id || '').trim();
  var givenHash = String(body.pw_hash || '').toLowerCase();
  var rec = findOrder_(orderId);
  if (!rec) return { ok: false, error: '주문을 찾을 수 없습니다.' };
  if (!rec.pw_hash) return { ok: false, error: '이 주문은 주문 비밀번호가 등록되어 있지 않습니다. 관리자에게 문의해 주세요.' };
  if (!userMatchesHash_(rec, givenHash)) {
    return { ok: false, error: '비밀번호가 맞지 않습니다. 다시 입력해 주세요.' };
  }
  return { ok: true, order_id: rec.order_id, status: rec.status, order: userOrder_(rec) };
}

function updateByUser_(body) {
  var orderId = String(body.order_id || '').trim();
  var givenHash = String(body.pw_hash || '').toLowerCase();

  var result = withLock_(function () {
    var rec = findOrder_(orderId);
    if (!rec) throw new Error('주문을 찾을 수 없습니다.');
    if (!rec.pw_hash) throw new Error('이 주문은 주문 비밀번호가 등록되어 있지 않습니다. 관리자에게 문의해 주세요.');
    if (!userMatchesHash_(rec, givenHash)) {
      throw new Error('비밀번호가 맞지 않습니다. 다시 입력해 주세요.');
    }
    if (LOCKED_STATUSES.indexOf(rec.status) >= 0) {
      throw new Error('발송이 시작된 주문은 수정하거나 취소할 수 없습니다.');
    }

    var wantCancel = (String(body.status || '') === '취소') || body.cancel === true;
    if (wantCancel) {
      if (rec.status === '취소') throw new Error('이미 취소된 주문입니다.');
      rec.status = '취소';
      rec.updated_at = Date.now();
      writeOrderRow_(sheet_(), rec);
      return { ok: true, order_id: rec.order_id, status: '취소', order: maskedOrder_(rec) };
    }

    if (body.status && String(body.status) !== '') {
      throw new Error('주문자는 진행상태를 바꿀 수 없습니다.');
    }
    if (rec.status === '취소') {
      throw new Error('취소된 주문은 수정할 수 없습니다. 다시 주문하려면 새 주문서를 작성해 주세요.');
    }

    var name = String(body.name == null ? '' : body.name).trim();
    var phone = String(body.phone == null ? '' : body.phone).trim();
    var address = String(body.address == null ? '' : body.address).trim();
    var memo = String(body.memo == null ? '' : body.memo).trim();
    if (!name || name.length > 60) throw new Error('이름을 올바르게 입력해 주세요.');
    if (!phone || phone.replace(/\D/g, '').length < 8) throw new Error('연락처를 올바르게 입력해 주세요.');
    if (!address || address.length > 300) throw new Error('주소를 올바르게 입력해 주세요.');
    if (memo.length > 500) throw new Error('요청사항은 500자 이내로 입력해 주세요.');

    var items = sanitizeItems_(body.items);
    var totals = totalsFor_(items);

    rec.name = name;
    rec.phone = phone;
    rec.address = address;
    rec.request_note = memo;
    rec.items_json = JSON.stringify(items);
    rec.items_summary = totals.summary;
    rec.estimated_total = totals.total;
    rec.shipping_fee = totals.shippingFee;
    rec.updated_at = Date.now();
    writeOrderRow_(sheet_(), rec);
    return { ok: true, order_id: rec.order_id, status: rec.status, order: maskedOrder_(rec) };
  });
  return result;
}

/* ------------------------------------------------------------------ */
/* 관리자                                                             */
/* ------------------------------------------------------------------ */

function adminInfo_() {
  var stored = PropertiesService.getScriptProperties().getProperty(ADMIN_HASH_KEY);
  return {
    ok: true,
    admin_set: !!stored,
    admin_salt: stored ? pwSaltOf_(stored) : ''
  };
}

function adminInit_(body) {
  var props = PropertiesService.getScriptProperties();
  var existing = props.getProperty(ADMIN_HASH_KEY);
  var pw = validatePwFields_(body.pw_salt, body.pw_hash);

  if (existing) {
    var given = String(body.admin_hash || '').toLowerCase();
    if (!hashEqual_(pwHashOf_(existing), given)) {
      throw new Error('현재 관리자 비밀번호가 맞지 않습니다.');
    }
  }
  props.setProperty(ADMIN_HASH_KEY, pw.salt + '$' + pw.hash);
  return { ok: true, admin_set: true };
}

function requireAdmin_(body) {
  var stored = PropertiesService.getScriptProperties().getProperty(ADMIN_HASH_KEY);
  if (!stored) {
    throw new Error('관리자 비밀번호가 아직 설정되지 않았습니다. 먼저 관리자 비밀번호 최초 설정을 해주세요.');
  }
  var storedHash = pwHashOf_(stored);
  var given = String(body.admin_hash || '').toLowerCase();
  if (!storedHash || !hashEqual_(storedHash, given)) {
    throw new Error('관리자 비밀번호가 맞지 않습니다.');
  }
}

function adminList_(body) {
  requireAdmin_(body);
  var rows = readOrders_();
  var list = rows.map(adminOrder_);
  list.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
  return { ok: true, orders: list, admin_set: true };
}

function adminUpdate_(body) {
  requireAdmin_(body);
  var orderId = String(body.order_id || '').trim();

  return withLock_(function () {
    var rec = findOrder_(orderId);
    if (!rec) throw new Error('주문을 찾을 수 없습니다.');

    if (body.status !== undefined && body.status !== null && String(body.status) !== '') {
      var nextStatus = String(body.status);
      if (STATUSES.indexOf(nextStatus) < 0) throw new Error('허용되지 않는 진행상태입니다: ' + nextStatus);
      rec.status = nextStatus;
    }

    if (body.admin_note !== undefined && body.admin_note !== null) {
      var note = String(body.admin_note).trim();
      if (note.length > 500) throw new Error('관리자 메모는 500자 이내로 입력해 주세요.');
      rec.admin_note = note;
    }

    var editing = (body.items !== undefined) || (body.name !== undefined) ||
      (body.phone !== undefined) || (body.address !== undefined) || (body.memo !== undefined);
    if (editing) {
      var name = body.name !== undefined ? String(body.name || '').trim() : rec.name;
      var phone = body.phone !== undefined ? String(body.phone || '').trim() : rec.phone;
      var address = body.address !== undefined ? String(body.address || '').trim() : rec.address;
      var memo = body.memo !== undefined ? String(body.memo || '').trim() : rec.request_note;
      if (!name || name.length > 60) throw new Error('이름을 올바르게 입력해 주세요.');
      if (!phone || phone.replace(/\D/g, '').length < 8) throw new Error('연락처를 올바르게 입력해 주세요.');
      if (!address || address.length > 300) throw new Error('주소를 올바르게 입력해 주세요.');
      if (memo.length > 500) throw new Error('요청사항은 500자 이내로 입력해 주세요.');
      var items = (body.items !== undefined) ? sanitizeItems_(body.items) : parseItems_(rec.items_json);
      var totals = totalsFor_(items);
      rec.name = name;
      rec.phone = phone;
      rec.address = address;
      rec.request_note = memo;
      rec.items_json = JSON.stringify(items);
      rec.items_summary = totals.summary;
      rec.estimated_total = totals.total;
      rec.shipping_fee = totals.shippingFee;
    }

    rec.updated_at = Date.now();
    writeOrderRow_(sheet_(), rec);
    return { ok: true, order_id: rec.order_id, order: adminOrder_(rec) };
  });
}

function adminDelete_(body) {
  requireAdmin_(body);
  var orderId = String(body.order_id || '').trim();
  return withLock_(function () {
    var rec = findOrder_(orderId);
    if (!rec) throw new Error('주문을 찾을 수 없습니다.');
    var sh = sheet_();
    sh.deleteRow(rec.rowIndex);
    return { ok: true, deleted: orderId };
  });
}
