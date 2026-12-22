// 中国移动签到凭证抓取 · Surge / Loon / QX 三端通用 v2（Env 标准：存储/通知按平台切换；http-request 出口统一 $done({headers})）
// v2 改动：store/save/notify 走 Env（QX 用 $prefs/$notify），之前只支持 Surge/Loon；$done({}) 改为 $done({headers})，避免 Loon/QX 下丢请求头。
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
/* 中国移动签到凭证抓取（Surge http-request 脚本）
 * 匹配两个请求，凭证只存本机 $persistentStore，不进仓库：
 *   1. wx.10086.cn/qwhdsso/appTokenLogin：请求体 JSON 里的 token 字段就是 app_token，
 *      连同 provinceCode / cityCode / userCheckId 一起存下，供定时签到脚本登录用。
 *   2. client.app.coc.10086.cn/biz-orange/LN/uamonekeylogin/autoLogin：请求体是 AES 加密的
 *      会话模板，解密后把明文整串存下，供 app_token 过期时现签新会话用（约 30 天有效，
 *      App 冷启动会自动刷新，脚本每次都更新）。
 * 触发时机：进一次 App「我的 → 签到领流量」页（抓 1）；冷启动一次 App（抓 2）。
 * 只在凭证首次抓到或发生变化时通知一次，避免刷屏。
 */
var CR = CMCC_CRYPTO;

// ---- 平台判断（QxScript / Sub-Store 社区标准写法） ----
var isLoon = typeof $loon !== "undefined";
var isQX = typeof $task !== "undefined";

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
function getHeader(headers, name) {
  if (!headers) return null;
  var want = name.toLowerCase();
  for (var k in headers) if (k.toLowerCase() === want) return headers[k];
  return null;
}

var url = ($request.url || '');
var body = ($request.body || '');
var ua = getHeader($request.headers, 'User-Agent') || '';

try {
  if (url.indexOf('/qwhdsso/appTokenLogin') >= 0) {
    var data = null;
    try { data = JSON.parse(body); } catch (e) { data = null; }
    if (data && data.token) {
      var prev = store('cmcc_app_token');
      var meta = {};
      try { meta = JSON.parse(store('cmcc_login_meta') || '{}'); } catch (e) { meta = {}; }
      meta.provinceCode = data.provinceCode || meta.provinceCode;
      meta.cityCode = data.cityCode || meta.cityCode;
      meta.userCheckId = data.userCheckId || meta.userCheckId;
      meta.carrierOperator = data.carrierOperator || meta.carrierOperator;
      meta.appVersionCode = data.appVersionCode || meta.appVersionCode;
      save('cmcc_app_token', data.token);
      save('cmcc_login_meta', JSON.stringify(meta));
      if (ua) save('cmcc_web_ua', ua);
      if (prev !== data.token) notify('移动签到凭证已抓到', '每天 08:00 自动签到已就绪');
    }
  } else if (url.indexOf('/biz-orange/LN/uamonekeylogin/autoLogin') >= 0) {
    var plain = CR.decryptBodyB64((body || '').trim());
    if (plain) {
      var tpl = null;
      try { tpl = JSON.parse(plain); } catch (e) { tpl = null; }
      if (tpl && tpl.xk && tpl.t) {
        var prevTpl = store('cmcc_session_template');
        var prevT = null;
        try { prevT = prevTpl ? JSON.parse(prevTpl).t : null; } catch (e) { prevT = null; }
        save('cmcc_session_template', plain);
        if (ua) save('cmcc_template_ua', ua);
        if (prevT !== tpl.t) notify('移动会话模板已更新', '有效期约 30 天，到期前打开 App 会自动刷新');
      }
    }
  }
} catch (e) {}

$done({ headers: $request.headers });
