// 魔搭 ModelScope 登录态抓取 · Surge / Loon / QX 三端通用 v2.1
// 在 Safari 里打开 modelscope.cn（已登录状态）时，自动把登录凭据保存下来，
// 供 modelscope-daily-login.js 每天定时访问领魔粒使用。
// 魔搭网页登录后，请求里一般带 Cookie；部分接口请求带 Authorization: Bearer 令牌，
// 两者都抓，哪个有存哪个。只保存凭据，不读取密码；凭据失效时重新打开一次网页即可自动更新。
// v2.0 修复：请求头脚本必须显式 $done({headers}) 把原请求头传回去。
// v2.1 修复：QX 通知用 $notify，不是 $notification.post。平台判断用社区标准：isQX = typeof $task !== "undefined"。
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

(function main() {
  var headers = ($request && $request.headers) || {};
  var saved = false;

  var cookie = headers["Cookie"] || headers["cookie"];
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

  if (saved) {
    _notify("魔搭登录态已保存", "", "");
  }
  // 必须显式把原请求头传回去，否则 Loon / QX 会丢请求头
  $done({ headers: headers });
})();
