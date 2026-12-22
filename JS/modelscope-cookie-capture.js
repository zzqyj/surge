// 魔搭 ModelScope 登录态抓取 · Surge / Loon / QX 三端通用 v2.5
// 在 Safari 里打开 modelscope.cn（已登录状态）时，自动把登录凭据保存下来，
// 供 modelscope-daily-login.js 每天定时访问领魔粒使用。
// 魔搭网页登录后，请求里一般带 Cookie；部分接口请求带 Authorization: Bearer 令牌，
// 两者都抓，哪个有存哪个。只保存凭据，不读取密码；凭据失效时重新打开一次网页即可自动更新。
// v2.0 修复：请求头脚本必须显式 $done({headers}) 把原请求头传回去。
// v2.1 修复：QX 通知用 $notify，不是 $notification.post。平台判断用社区标准：isQX = typeof $task !== "undefined"。
// v2.2 改动：抓取成功不再弹通知（静默保存）。之前 cookie 一变就弹一次，打开网页就刷屏。
// v2.3 改动：第一次抓取成功弹一次通知，之后静默（用 notified 标记控制）。
// v2.4 改动：标记改存时间戳，token 变化且距上次通知超过 24 小时才再弹。
//   这样 token 失效后重新登录会再弹一次确认，平时频繁变化不刷屏。
// v2.5 改动：失效重抓必须通知。改成按值判断：抓到的 token 跟上次通知过的不一样就弹。
//   这样 token 失效后重新登录（新 token）一定会弹，同一个 token 重复抓不弹。
// Surge 下光秃秃的 $done() 能透传，但 Loon / QX 下会丢请求头，导致抓不到还可能断请求。

// ---- 三端兼容层 ----
var isQX = typeof $task !== "undefined";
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

function _notify(title, subtitle, message) {
  try {
    if (isQX && typeof $notify !== "undefined") { $notify(title, subtitle, message); return; }
    if (typeof $notification !== "undefined" && $notification) $notification.post(title, subtitle, message);
  } catch (e) {}
}

var CK_KEY = "modelscope_cookie";
var AT_KEY = "modelscope_auth_token";
var NOTIFIED_KEY = "modelscope_capture_notified"; // 存的是上次通知过的 token 值

(function main() {
  var headers = ($request && $request.headers) || {};

  var cookie = headers["Cookie"] || headers["cookie"];
  var saved = false;
  if (cookie && _store.read(CK_KEY) !== cookie) {
    _store.write(cookie, CK_KEY);
    saved = true;
  }

  var auth = headers["Authorization"] || headers["authorization"] || "";
  if (auth.indexOf("Bearer ") === 0) {
    var at = auth.slice(7);
    if (at && _store.read(AT_KEY) !== at) {
      _store.write(at, AT_KEY);
      saved = true;
    }
  }

  // v2.5：抓到的 token 跟上次通知过的不一样就弹（失效重抓一定会弹）
  if (saved) {
    var cur = _store.read(CK_KEY) || _store.read(AT_KEY) || "";
    if (cur && _store.read(NOTIFIED_KEY) !== cur) {
      _notify("魔搭登录态已保存", "", "");
      _store.write(cur, NOTIFIED_KEY);
    }
  }
  // 必须显式把原请求头传回去，否则 Loon / QX 会丢请求头
  $done({ headers: headers });
})();
