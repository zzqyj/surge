// 中国移动每日签到 · Surge / Loon / QX 三端通用 v2（Env 标准：存储/通知/HTTP 按平台切换，Loon 超时按毫秒换算）
// v2 改动：store/save/notify/httpRaw 全部走 Env（QX 用 $prefs/$notify/$task.fetch），之前只支持 Surge/Loon。
/* cmcc-crypto.js — 纯 JS 加密原语（中国移动 App 签名/加密体系）
 * 与 mli84/cmcc-auto-checkin 的 Python 实现逐字节对齐，实测向量来自真实抓包：
 *   请求体 AES-128-CBC(key=tVkdaRWRY0ZkV1Vr, iv=VjFSQ1ZtVkQxRTlQ) + PKCS7 → base64
 *   响应体 base64 → AES-128-CBC(key=RYV0hCV1lV25KYVJ, iv=VjFSQ1ZtVkQxRTlQ)
 *   x-token base64(AES-128-CBC(key=bAIgvwAuA4tbDr9d, iv=9791027341711819)(xk_path_time_nonce))
 *   xs     md5(url + "_" + 明文JSON + "_Leadeon/SecurityOrganization")
 *   x-sign md5(x-token + "_" + x-time + "_" + x-nonce + "_" + JSESSIONID)
 * S-box 由 GF(2^8) 运算实时生成，避免手写大表出错；MD5 的 K 表由 Math.sin 实时算出。
 * 本文件可在 Node 下直接 require 测试，也可原样内联进 Surge 脚本。
 */
(function (root) {
  'use strict';

  /* ---------------- UTF-8 ---------------- */
  function utf8Encode(str) {
    var out = [], i, c;
    for (i = 0; i < str.length; i++) {
      c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) { out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f)); }
      else if (c >= 0xd800 && c < 0xdc00) {
        var c2 = str.charCodeAt(++i);
        var cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      } else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    return out;
  }
  function utf8Decode(bytes) {
    var out = '', i = 0, c, c2, c3, c4;
    while (i < bytes.length) {
      c = bytes[i++];
      if (c < 0x80) out += String.fromCharCode(c);
      else if (c < 0xe0) { c2 = bytes[i++]; out += String.fromCharCode(((c & 0x1f) << 6) | (c2 & 0x3f)); }
      else if (c < 0xf0) { c2 = bytes[i++]; c3 = bytes[i++]; out += String.fromCharCode(((c & 0x0f) << 12) | ((c2 & 0x3f) << 6) | (c3 & 0x3f)); }
      else {
        c2 = bytes[i++]; c3 = bytes[i++]; c4 = bytes[i++];
        var cp = (((c & 0x07) << 18) | ((c2 & 0x3f) << 12) | ((c3 & 0x3f) << 6) | (c4 & 0x3f)) - 0x10000;
        out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
      }
    }
    return out;
  }

  /* ---------------- base64 ---------------- */
  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  function b64Encode(bytes) {
    var out = '', i;
    for (i = 0; i < bytes.length; i += 3) {
      var b1 = bytes[i], b2 = i + 1 < bytes.length ? bytes[i + 1] : 0, b3 = i + 2 < bytes.length ? bytes[i + 2] : 0;
      out += B64[b1 >> 2] + B64[((b1 & 3) << 4) | (b2 >> 4)];
      out += i + 1 < bytes.length ? B64[((b2 & 15) << 2) | (b3 >> 6)] : '=';
      out += i + 2 < bytes.length ? B64[b3 & 63] : '=';
    }
    return out;
  }
  function b64Decode(str) {
    var clean = str.replace(/[^A-Za-z0-9+/=]/g, ''), out = [], i;
    var rev = {};
    for (i = 0; i < 64; i++) rev[B64[i]] = i;
    for (i = 0; i < clean.length; i += 4) {
      var n1 = rev[clean[i]], n2 = rev[clean[i + 1]];
      var n3 = clean[i + 2] === '=' ? 0 : rev[clean[i + 2]];
      var n4 = clean[i + 3] === '=' ? 0 : rev[clean[i + 3]];
      out.push((n1 << 2) | (n2 >> 4));
      if (clean[i + 2] !== '=') out.push(((n2 & 15) << 4) | (n3 >> 2));
      if (clean[i + 3] !== '=') out.push(((n3 & 3) << 6) | n4);
    }
    return out;
  }

  /* ---------------- MD5 ---------------- */
  var MD5_S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
               5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
               4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
               6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
  var MD5_K = [];
  for (var ki = 0; ki < 64; ki++) MD5_K.push(Math.floor(Math.abs(Math.sin(ki + 1)) * 4294967296) >>> 0);
  function md5Bytes(input) {
    var bytes = typeof input === 'string' ? utf8Encode(input) : input;
    var bitLen = bytes.length * 8;
    var padded = bytes.slice();
    padded.push(0x80);
    while (padded.length % 64 !== 56) padded.push(0);
    for (var i = 0; i < 8; i++) padded.push((bitLen / Math.pow(2, i * 8)) & 0xff);
    var a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    function rl(x, n) { return ((x << n) | (x >>> (32 - n))) >>> 0; }
    for (var off = 0; off < padded.length; off += 64) {
      var M = [];
      for (var j = 0; j < 16; j++) M.push((padded[off + j * 4] | (padded[off + j * 4 + 1] << 8) | (padded[off + j * 4 + 2] << 16) | (padded[off + j * 4 + 3] << 24)) >>> 0);
      var a = a0, b = b0, c = c0, d = d0, f, g;
      for (var k = 0; k < 64; k++) {
        if (k < 16) { f = (b & c) | (~b & d); g = k; }
        else if (k < 32) { f = (d & b) | (~d & c); g = (5 * k + 1) % 16; }
        else if (k < 48) { f = b ^ c ^ d; g = (3 * k + 5) % 16; }
        else { f = c ^ (b | ~d); g = (7 * k) % 16; }
        var tmp = (f + a + MD5_K[k] + M[g]) >>> 0;
        tmp = rl(tmp, MD5_S[k]);
        tmp = (tmp + b) >>> 0;
        a = d; d = c; c = b; b = tmp;
      }
      a0 = (a0 + a) >>> 0; b0 = (b0 + b) >>> 0; c0 = (c0 + c) >>> 0; d0 = (d0 + d) >>> 0;
    }
    function hexLE(x) {
      var s = '';
      for (var i = 0; i < 4; i++) { var v = (x >>> (i * 8)) & 0xff; s += (v < 16 ? '0' : '') + v.toString(16); }
      return s;
    }
    return hexLE(a0) + hexLE(b0) + hexLE(c0) + hexLE(d0);
  }
  function md5(str) { return md5Bytes(str); }

  /* ---------------- AES-128 ---------------- */
  function gfMul(a, b) {
    var p = 0;
    for (var i = 0; i < 8; i++) {
      if (b & 1) p ^= a;
      var hi = a & 0x80;
      a = (a << 1) & 0xff;
      if (hi) a ^= 0x1b;
      b >>= 1;
    }
    return p;
  }
  function gfPow(a, e) {
    var r = 1;
    while (e) { if (e & 1) r = gfMul(r, a); a = gfMul(a, a); e >>= 1; }
    return r;
  }
  function rotl8(x, n) { return ((x << n) | (x >> (8 - n))) & 0xff; }
  var SBOX = [], INV_SBOX = [];
  for (var si = 0; si < 256; si++) {
    var inv = si === 0 ? 0 : gfPow(si, 254);
    var s = inv ^ rotl8(inv, 1) ^ rotl8(inv, 2) ^ rotl8(inv, 3) ^ rotl8(inv, 4) ^ 0x63;
    SBOX[si] = s; INV_SBOX[s] = si;
  }
  function expandKey(keyBytes) {
    var Nk = 4, Nr = 10, w = [];
    for (var i = 0; i < 4; i++) w[i] = (keyBytes[4 * i] << 24) | (keyBytes[4 * i + 1] << 16) | (keyBytes[4 * i + 2] << 8) | keyBytes[4 * i + 3];
    var rcon = 1;
    for (i = 4; i < 4 * (Nr + 1); i++) {
      var t = w[i - 1];
      if (i % 4 === 0) {
        t = ((SBOX[(t >> 16) & 0xff] << 24) | (SBOX[(t >> 8) & 0xff] << 16) | (SBOX[t & 0xff] << 8) | SBOX[(t >> 24) & 0xff]) ^ (rcon << 24);
        rcon = gfMul(rcon, 2);
      }
      w[i] = (w[i - 4] ^ t) >>> 0;
    }
    return w;
  }
  function addRoundKey(state, w, round) {
    for (var c = 0; c < 4; c++) {
      var word = w[round * 4 + c];
      for (var r = 0; r < 4; r++) state[4 * c + r] ^= (word >>> (24 - r * 8)) & 0xff;
    }
  }
  function subBytes(state, inv) {
    var box = inv ? INV_SBOX : SBOX;
    for (var i = 0; i < 16; i++) state[i] = box[state[i]];
  }
  function shiftRows(state, inv) {
    var t = state.slice();
    for (var r = 0; r < 4; r++) for (var c = 0; c < 4; c++) {
      var src = inv ? (c - r + 4) % 4 : (c + r) % 4;
      state[4 * c + r] = t[4 * src + r];
    }
  }
  function mixColumns(state, inv) {
    for (var c = 0; c < 4; c++) {
      var a0 = state[4 * c], a1 = state[4 * c + 1], a2 = state[4 * c + 2], a3 = state[4 * c + 3];
      if (!inv) {
        state[4 * c] = gfMul(a0, 2) ^ gfMul(a1, 3) ^ a2 ^ a3;
        state[4 * c + 1] = a0 ^ gfMul(a1, 2) ^ gfMul(a2, 3) ^ a3;
        state[4 * c + 2] = a0 ^ a1 ^ gfMul(a2, 2) ^ gfMul(a3, 3);
        state[4 * c + 3] = gfMul(a0, 3) ^ a1 ^ a2 ^ gfMul(a3, 2);
      } else {
        state[4 * c] = gfMul(a0, 14) ^ gfMul(a1, 11) ^ gfMul(a2, 13) ^ gfMul(a3, 9);
        state[4 * c + 1] = gfMul(a0, 9) ^ gfMul(a1, 14) ^ gfMul(a2, 11) ^ gfMul(a3, 13);
        state[4 * c + 2] = gfMul(a0, 13) ^ gfMul(a1, 9) ^ gfMul(a2, 14) ^ gfMul(a3, 11);
        state[4 * c + 3] = gfMul(a0, 11) ^ gfMul(a1, 13) ^ gfMul(a2, 9) ^ gfMul(a3, 14);
      }
    }
  }
  function encryptBlock(block, w) {
    var state = block.slice();
    addRoundKey(state, w, 0);
    for (var round = 1; round < 10; round++) { subBytes(state, false); shiftRows(state, false); mixColumns(state, false); addRoundKey(state, w, round); }
    subBytes(state, false); shiftRows(state, false); addRoundKey(state, w, 10);
    return state;
  }
  function decryptBlock(block, w) {
    var state = block.slice();
    addRoundKey(state, w, 10);
    for (var round = 9; round >= 1; round--) { shiftRows(state, true); subBytes(state, true); addRoundKey(state, w, round); mixColumns(state, true); }
    shiftRows(state, true); subBytes(state, true); addRoundKey(state, w, 0);
    return state;
  }
  function aesCbcEncrypt(keyBytes, ivBytes, dataBytes) {
    var w = expandKey(keyBytes);
    var padded = dataBytes.slice();
    var pad = 16 - (padded.length % 16);
    for (var i = 0; i < pad; i++) padded.push(pad);
    var out = [], prev = ivBytes.slice();
    for (var off = 0; off < padded.length; off += 16) {
      var block = [];
      for (var j = 0; j < 16; j++) block.push(padded[off + j] ^ prev[j]);
      var enc = encryptBlock(block, w);
      out = out.concat(enc);
      prev = enc;
    }
    return out;
  }
  function aesCbcDecrypt(keyBytes, ivBytes, dataBytes) {
    if (dataBytes.length % 16 !== 0) return null;
    var w = expandKey(keyBytes);
    var out = [], prev = ivBytes.slice();
    for (var off = 0; off < dataBytes.length; off += 16) {
      var block = dataBytes.slice(off, off + 16);
      var dec = decryptBlock(block, w);
      for (var j = 0; j < 16; j++) out.push(dec[j] ^ prev[j]);
      prev = block;
    }
    var pad = out[out.length - 1];
    if (pad < 1 || pad > 16) return null;
    for (var k = 0; k < pad; k++) if (out[out.length - 1 - k] !== pad) return null;
    return out.slice(0, out.length - pad);
  }

  /* ---------------- 中国移动签名 ---------------- */
  var SALT = 'Leadeon/SecurityOrganization';
  var REQ_KEY = utf8Encode('tVkdaRWRY0ZkV1Vr'), REQ_IV = utf8Encode('VjFSQ1ZtVkQxRTlQ');
  var RESP_KEY = utf8Encode('RYV0hCV1lV25KYVJ');
  var TOK_KEY = utf8Encode('bAIgvwAuA4tbDr9d'), TOK_IV = utf8Encode('9791027341711819');

  function encryptBodyB64(plainStr) {
    return b64Encode(aesCbcEncrypt(REQ_KEY, REQ_IV, utf8Encode(plainStr)));
  }
  function decryptBodyB64(b64) {
    var dec = aesCbcDecrypt(REQ_KEY, REQ_IV, b64Decode(b64));
    return dec === null ? null : utf8Decode(dec);
  }
  function decryptResponseB64(b64) {
    var text = b64;
    for (var i = 0; i < 2; i++) {
      var dec = aesCbcDecrypt(RESP_KEY, REQ_IV, b64Decode(text));
      if (dec === null) return null;
      var s = utf8Decode(dec);
      if (s.charAt(0) === '{') return s;
      text = s;
    }
    return null;
  }
  function buildMintHeaders(url, plainStr, cookieStr, xk) {
    var m = /JSESSIONID=([^;]+)/.exec(cookieStr || '');
    var jsid = m ? m[1] : '';
    var ts = String(Date.now());
    var nonce = String(10000000 + Math.floor(Math.random() * 90000000));
    var path = url.replace(/^https?:\/\/[^/]+/, '');
    var token = b64Encode(aesCbcEncrypt(TOK_KEY, TOK_IV, utf8Encode(xk + '_' + path + '_' + ts + '_' + nonce)));
    return {
      'x-qen': '14',
      'Accept': '*/*',
      'xs': md5(url + '_' + plainStr + '_' + SALT),
      'x-sign': md5(token + '_' + ts + '_' + nonce + '_' + jsid),
      'x-nonce': nonce,
      'x-token': token,
      'Accept-Encoding': 'deflate',
      'Content-Type': 'application/Json',
      'x-time': ts,
      'Cookie': cookieStr
    };
  }

  var api = {
    utf8Encode: utf8Encode, utf8Decode: utf8Decode,
    b64Encode: b64Encode, b64Decode: b64Decode,
    md5: md5, md5Bytes: md5Bytes,
    aesCbcEncrypt: aesCbcEncrypt, aesCbcDecrypt: aesCbcDecrypt,
    encryptBodyB64: encryptBodyB64, decryptBodyB64: decryptBodyB64,
    decryptResponseB64: decryptResponseB64, buildMintHeaders: buildMintHeaders,
    SBOX0: SBOX[0], SBOX255: SBOX[255]
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CMCC_CRYPTO = api;
})(typeof self !== 'undefined' ? self : this);

/* ================= 以下为脚本本体 ================= */
/* 中国移动 App 每日自动签到（Surge 定时脚本）
 * 链路（与 mli84/cmcc-auto-checkin 的 Python 实现一致）：
 *   1. GET  wx.10086.cn/qwhdsso/login?dlwmh=true&actUrl=活动页  取一次性 sid
 *   2. POST wx.10086.cn/qwhdsso/appTokenLogin?sid=...  用 jwt / app_token / 现签会话换活动会话
 *   3. GET  活动页（带 token） 拿 QWHD_SESSION_TOKEN
 *   4. POST wx.10086.cn/qwhdhub/api/mark/mark31/markstatus  查签到状态
 *   5. POST wx.10086.cn/qwhdhub/api/mark/mark31/domark {"date":"YYYYMMDD"}  签到
 *   6. POST wx.10086.cn/qwhdhub/api/mark/mark31/taskAward/<id>  领累计/连签奖励
 * 凭证由 JS/cmcc-token-capture.js 在 App 内自动抓取，存在本机 $persistentStore，不进仓库。
 * app_token 会话闲置 1~3.5 小时即被回收：失败时用抓到的会话模板现签一张新会话（autoLogin）
 * 重试。autoLogin 就是一次 App 一键登录，命中 233031/214100/214103/213245 会静默，不再重试。
 */
var CR = CMCC_CRYPTO;

var BASE = 'https://wx.10086.cn';
var SSO_LOGIN = BASE + '/qwhdsso/login';
var API_MARK = BASE + '/qwhdhub/api/mark';
var ACTIVITY_ID = '1021122301';
var CHANNEL_ID = 'P00000109876';
var MINT_URL = 'https://client.app.coc.10086.cn/biz-orange/LN/uamonekeylogin/autoLogin';
var MINT_TTL = 8 * 3600 * 1000;
var MINT_MIN_INTERVAL = 10 * 60 * 1000;
var RISK_SILENCE = { '233031': 10 * 60 * 1000, '214100': 2 * 3600 * 1000, '214103': 24 * 3600 * 1000, '213245': 2 * 3600 * 1000 };
var WEB_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148/wkwebview leadeon/12.5.2/CMCCIT';

var K = {
  appToken: 'cmcc_app_token', jwt: 'cmcc_jwt', meta: 'cmcc_login_meta',
  tpl: 'cmcc_session_template', tplUa: 'cmcc_template_ua', webUa: 'cmcc_web_ua',
  mintCookie: 'cmcc_minted_cookie', mintTs: 'cmcc_minted_ts',
  blockedUntil: 'cmcc_blocked_until', blockedCode: 'cmcc_blocked_code'
};

// ---- 平台判断（QxScript / Sub-Store 社区标准写法） ----
var isLoon = typeof $loon !== "undefined";
var isQX = typeof $task !== "undefined";
var isSurge = typeof $httpClient !== "undefined" && !isLoon;
var TIMEOUT_SEC = 30; // 移动接口一般 1~3 秒，给 30 秒留足余量（Loon 下自动换算为毫秒）

// ---- 存储：Surge/Loon 用 $persistentStore，QX 用 $prefs ----
var _store = {
  read: function (k) {
    try {
      if (isQX) return $prefs.valueForKey(k);
      if (typeof $persistentStore !== "undefined" && $persistentStore) return $persistentStore.read(k);
    } catch (e) {}
    return null;
  },
  write: function (v, k) {
    try {
      if (isQX) return $prefs.setValueForKey(v, k);
      if (typeof $persistentStore !== "undefined" && $persistentStore) return $persistentStore.write(v, k);
    } catch (e) {}
  }
};
function store(k) { return _store.read(k); }
function save(k, v) { _store.write(v, k); }

// ---- 通知：Surge/Loon 用 $notification.post，QX 用 $notify ----
function notify(title, body) {
  try {
    if (isQX && typeof $notify !== "undefined") { $notify(title, "", body || ""); return; }
    if (typeof $notification !== "undefined" && $notification) $notification.post(title, "", body || "");
  } catch (e) {}
}
function pad2(n) { return (n < 10 ? '0' : '') + n; }
function beijingToday() {
  var d = new Date(Date.now() + 8 * 3600 * 1000);
  return d.getUTCFullYear() + pad2(d.getUTCMonth() + 1) + pad2(d.getUTCDate());
}
function uuid() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
    var r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}

/* ---------- HTTP（手动跟随重定向 + Cookie 积累） ---------- */
function getHeader(headers, name) {
  if (!headers) return null;
  var want = name.toLowerCase();
  for (var k in headers) if (k.toLowerCase() === want) return headers[k];
  return null;
}
var jar = {};
function jarString() {
  var parts = [];
  for (var n in jar) parts.push(n + '=' + jar[n]);
  return parts.join('; ');
}
function collectCookies(headers) {
  var sc = getHeader(headers, 'set-cookie');
  if (!sc) return;
  var list = (typeof sc === 'string') ? [sc] : sc;
  for (var i = 0; i < list.length; i++) {
    var first = list[i].split(';')[0];
    var eq = first.indexOf('=');
    if (eq > 0) jar[first.slice(0, eq).trim()] = first.slice(eq + 1).trim();
  }
}
function httpRaw(opts) {
  return new Promise(function (resolve, reject) {
    // QX：$task.fetch 是 Promise，timeout 单位是秒
    if (isQX) {
      var fo = { url: opts.url, method: opts.method || 'GET', headers: opts.headers || {}, timeout: TIMEOUT_SEC };
      if (opts.method === 'POST') fo.body = opts.body;
      $task.fetch(fo).then(function (resp) {
        resolve({ status: resp.statusCode, headers: resp.headers || {}, body: resp.body || '' });
      }, function (err) {
        reject(new Error(String(err)));
      });
      return;
    }
    // Surge / Loon：$httpClient 回调式，timeout 单位不同（Surge 秒，Loon 毫秒），必须换算
    var timeout = isLoon ? TIMEOUT_SEC * 1000 : TIMEOUT_SEC;
    var fn = (opts.method === 'POST') ? $httpClient.post : $httpClient.get;
    var o = { url: opts.url, headers: opts.headers || {}, body: opts.body, timeout: timeout };
    if (opts.method !== 'POST') delete o.body;
    fn(o, function (error, resp, data) {
      if (error) reject(new Error(String(error)));
      else resolve({ status: resp.status, headers: resp.headers || {}, body: data || '' });
    });
  });
}
function fetchFollow(url, opts, depth) {
  opts = opts || {};
  depth = depth || 0;
  var headers = {};
  for (var k in (opts.headers || {})) headers[k] = opts.headers[k];
  var ck = jarString();
  if (ck) headers['Cookie'] = ck;
  return httpRaw({ method: opts.method || 'GET', url: url, headers: headers, body: opts.body }).then(function (r) {
    collectCookies(r.headers);
    if (r.status >= 300 && r.status < 400 && depth < 5) {
      var loc = getHeader(r.headers, 'location');
      if (loc) {
        var next = loc;
        if (next.charAt(0) === '/') next = 'https://wx.10086.cn' + next;
        else if (next.indexOf('http') !== 0) next = url.split('?')[0].replace(/\/[^/]*$/, '/') + next;
        return fetchFollow(next, { method: 'GET', headers: opts.headers }, depth + 1);
      }
    }
    return r;
  });
}
function postJson(url, bodyObj, extraHeaders) {
  var headers = { 'Content-Type': 'application/json;charset=UTF-8', 'Accept': '*/*' };
  for (var k in (extraHeaders || {})) headers[k] = extraHeaders[k];
  return fetchFollow(url, { method: 'POST', headers: headers, body: JSON.stringify(bodyObj) });
}
function parseJson(text) {
  try { return JSON.parse(text); } catch (e) { return null; }
}

/* ---------- 会话建立 ---------- */
function actUrl(meta) {
  return BASE + '/qwhdhub/qwhdmark/' + (meta.activityId || ACTIVITY_ID) + '?channelId=' + (meta.channelId || CHANNEL_ID);
}
function apiHeaders(referer, ua) {
  return {
    'origin': BASE,
    'referer': referer,
    'login-check': '1',
    'x-requested-with': 'XMLHttpRequest',
    'User-Agent': ua || WEB_UA
  };
}
function appTokenLogin(loginUrl, baseBody, jwtToken, token) {
  var body = {};
  for (var k in baseBody) body[k] = baseBody[k];
  body.jwtToken = jwtToken === undefined ? null : jwtToken;
  body.token = token || '';
  return postJson(loginUrl, body, { 'User-Agent': store(K.webUa) || WEB_UA }).then(function (r) {
    return parseJson(r.body) || {};
  });
}
function mintFreshSession(tplStr, tplObj) {
  var now = Date.now();
  var blockedUntil = parseInt(store(K.blockedUntil) || '0', 10);
  if (blockedUntil > now) {
    var code = store(K.blockedCode) || '';
    throw new Error('风控静默中(' + code + ')，' + Math.ceil((blockedUntil - now) / 3600000) + '小时后解禁');
  }
  var lastMint = parseInt(store(K.mintTs) || '0', 10);
  if (now - lastMint < MINT_MIN_INTERVAL) throw new Error('距上次现签不足10分钟');
  var placeholder = 'JSESSIONID=' + uuid() + '; UID=placeholder';
  var headers = CR.buildMintHeaders(MINT_URL, tplStr, placeholder, tplObj.xk);
  headers['User-Agent'] = store(K.tplUa) || 'ChinaMobile/12.5.5 (iPhone; iOS 26.7.1; Scale/3.00)';
  save(K.mintTs, String(now));
  return httpRaw({ method: 'POST', url: MINT_URL, headers: headers, body: CR.encryptBodyB64(tplStr) }).then(function (r) {
    if (r.status === 403) throw new Error('网关403：签名校验失败');
    var plain = CR.decryptResponseB64((r.body || '').trim());
    var resp = plain ? parseJson(plain) : null;
    if (!resp || String(resp.retCode) !== '000000') {
      var code = resp ? String(resp.retCode || '') : '';
      var desc = resp ? (resp.retDesc || '') : '响应无法解密';
      if (RISK_SILENCE[code]) {
        save(K.blockedUntil, String(now + RISK_SILENCE[code]));
        save(K.blockedCode, code);
        throw new Error('触发风控 ' + code + ' ' + desc + '，已暂停自动登录');
      }
      throw new Error('现签会话失败：' + code + ' ' + desc);
    }
    var sc = getHeader(r.headers, 'set-cookie');
    var cookie = '';
    if (sc) {
      var list = (typeof sc === 'string') ? [sc] : sc;
      cookie = list.map(function (s) { return s.split(';')[0]; }).join('; ');
    }
    if (!cookie) throw new Error('现签成功但未拿到会话Cookie');
    save(K.mintCookie, cookie);
    save(K.mintTs, String(Date.now()));
    return cookie;
  });
}
function exchangeSession() {
  var meta = {};
  try { meta = JSON.parse(store(K.meta) || '{}'); } catch (e) { meta = {}; }
  var ua = store(K.webUa) || WEB_UA;
  var url = actUrl(meta);
  return fetchFollow(SSO_LOGIN + '?dlwmh=true&actUrl=' + encodeURIComponent(url), { headers: { 'User-Agent': ua } }).then(function (r) {
    var m = /loginPath\s*=\s*'([^']+)'/.exec(r.body || '');
    if (!m) throw new Error('登录页未返回sid，SSO入口可能已变更');
    var loginUrl = BASE + '/qwhdsso' + m[1];
    var baseBody = {
      provinceCode: meta.provinceCode || '771',
      cityCode: meta.cityCode || '0775',
      userCheckId: meta.userCheckId || '',
      carrierOperator: meta.carrierOperator || '002',
      appVersionCode: meta.appVersionCode || '12.5.9',
      took: 120 + Math.floor(Math.random() * 780)
    };
    var jwt = store(K.jwt);
    var appToken = store(K.appToken);
    var chain = Promise.resolve(null);
    if (jwt) {
      chain = chain.then(function () { return appTokenLogin(loginUrl, baseBody, jwt, ''); });
    }
    chain = chain.then(function (resp) {
      if (resp && resp.code === 'SUCCESS') return resp;
      if (!appToken) throw new Error('没有app_token凭证');
      return appTokenLogin(loginUrl, baseBody, null, appToken);
    });
    return chain.then(function (resp) {
      if (!resp || resp.code !== 'SUCCESS') {
        var tplStr = store(K.tpl);
        if (!tplStr) throw new Error('appTokenLogin失败：' + (resp ? (resp.code + ' ' + (resp.msg || '')) : '无响应') + '，请打开App签到页重新抓凭证');
        var tplObj = parseJson(tplStr) || {};
        if (!tplObj.xk) throw new Error('会话模板缺xk，请打开App一次重新抓取');
        var minted = store(K.mintCookie);
        var mintedTs = parseInt(store(K.mintTs) || '0', 10);
        var useMinted = (minted && Date.now() - mintedTs < MINT_TTL) ? Promise.resolve(minted) : mintFreshSession(tplStr, tplObj);
        return useMinted.then(function (freshCookie) {
          return appTokenLogin(loginUrl, baseBody, null, freshCookie).then(function (resp2) {
            if (!resp2 || resp2.code !== 'SUCCESS') throw new Error('现签后登录仍失败：' + (resp2 ? (resp2.code + ' ' + (resp2.msg || '')) : '无响应'));
            save(K.appToken, freshCookie);
            return resp2;
          });
        });
      }
      return resp;
    }).then(function (resp) {
      var data = resp.data || {};
      if (data.jwt) save(K.jwt, data.jwt);
      var pageUrl = data.url || '';
      if (!pageUrl || pageUrl.indexOf('https://wx.10086.cn') !== 0) throw new Error('登录响应未返回活动页地址');
      return fetchFollow(pageUrl, { headers: { 'User-Agent': ua } }).then(function () {
        var tokenName = null;
        for (var n in jar) if (n.slice(-13) === 'SESSION_TOKEN') tokenName = n;
        if (!tokenName) throw new Error('未取得活动会话令牌');
        return pageUrl;
      });
    });
  });
}

/* ---------- 签到业务 ---------- */
function queryMarkstatus(referer) {
  return postJson(API_MARK + '/mark31/markstatus', {}, apiHeaders(referer)).then(function (r) {
    var resp = parseJson(r.body);
    if (!resp || resp.code !== 'SUCCESS') throw new Error('markstatus失败：' + (resp ? (resp.code + ' ' + (resp.msg || '')) : '无响应'));
    return resp.data || {};
  });
}
function doMark(referer, date) {
  return postJson(API_MARK + '/mark31/domark', { date: date }, apiHeaders(referer)).then(function (r) {
    return parseJson(r.body) || {};
  });
}
function claimAwards(referer, statusData) {
  var tasks = statusData.taskAwardChance || [];
  if (!tasks.length) return Promise.resolve([]);
  var results = [];
  var chain = Promise.resolve();
  tasks.forEach(function (task) {
    chain = chain.then(function () {
      return postJson(API_MARK + '/mark31/taskAward/' + task.id, {}, apiHeaders(referer)).then(function (r) {
        var resp = parseJson(r.body) || {};
        var data = resp.data || {};
        if (data.prizeName) {
          var amount = data.prizeValue ? (data.prizeValue + (data.prizeCategory === 'FLOW' ? 'MB' : data.prizeCategory === 'FEE' ? '元' : '')) : '';
          results.push(data.prizeName + (amount ? '（' + amount + '）' : ''));
        }
      });
    });
  });
  return chain.then(function () { return results; });
}

/* ---------- 主流程 ---------- */
function run() {
  var appToken = store(K.appToken);
  var tplStr = store(K.tpl);
  if (!appToken && !tplStr) {
    notify('移动签到未设置', '打开移动 App 进一次签到页，抓到凭证后每天自动签到');
    $done();
    return;
  }
  var today = beijingToday();
  var attempt = 0;
  function tryOnce() {
    attempt++;
    return exchangeSession().then(function (referer) {
      return queryMarkstatus(referer).then(function (statusData) {
        var userinfo = statusData.userinfo || {};
        var acc = userinfo.accumulateTimes || '?';
        var signed = (statusData.markstatus || []).some(function (d) { return d.date === today && d.status === '1'; });
        if (signed) {
          notify('移动签到', '今日已签到，累计 ' + acc + ' 天');
          $done();
          return;
        }
        return doMark(referer, today).then(function (result) {
          var code = result.code, msg = result.msg || '', status = result.status || '';
          if (code === 'SUCCESS' || msg.indexOf('已签') >= 0 || status === 'HAVE_MARKED') {
            var prize = '';
            var mp = (result.data || {}).markPrize;
            if (mp) prize = (mp.name || '') + (mp.prizeValue ? ' ' + mp.prizeValue + (mp.prizeCategory === 'FLOW' ? 'MB' : '元') : '');
            return queryMarkstatus(referer).then(function (latest) {
              var acc2 = (latest.userinfo || {}).accumulateTimes || acc;
              return claimAwards(referer, latest).then(function (claimed) {
                var body = '签到成功，累计 ' + acc2 + ' 天' + (prize ? '\n获得：' + prize : '') + (claimed.length ? '\n领奖：' + claimed.join('、') : '');
                notify('移动签到成功', body);
                $done();
              });
            }).catch(function () {
              notify('移动签到成功', '签到成功，累计 ' + acc + ' 天' + (prize ? '\n获得：' + prize : ''));
              $done();
            });
          }
          throw new Error('签到失败：' + code + ' / ' + status + ' / ' + msg);
        });
      });
    }).catch(function (e) {
      var msg = (e && e.message) || String(e);
      if (attempt < 2 && msg.indexOf('markstatus失败') >= 0) return tryOnce();
      notify('移动签到失败', msg.slice(0, 120));
      $done();
    });
  }
  tryOnce();
}

try { run(); } catch (e) { notify('移动签到失败', String(e && e.message || e).slice(0, 120)); $done(); }
