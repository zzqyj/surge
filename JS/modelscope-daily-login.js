// 魔搭 ModelScope 每日登录领魔粒 · Surge / Loon / QX 三端通用 v3（试验版）
// 每天 00:05 运行：先查一次魔粒余额，再用已保存的网页登录态访问一次 modelscope.cn
// （模拟当日登录，触发 200 魔粒发放，已绑阿里云再加 50），最后再查一次余额，
// 用两次余额的差值判断今天的奖励有没有到账，并在通知里显示剩余魔粒。
// 余额接口：GET https://www.modelscope.cn/openapi/v1/magicubes/balance
// 登录态来源：modelscope-cookie-capture.js（打开魔搭网页时自动保存）。
// 注意：是否到账取决于魔搭后端是否把这次带凭据的访问算作当日登录；
// 若连续几天余额都没变，说明这条路行不通，只能每天自己打开一次网页。
//
// v3 修复（对照三家官方文档 + QxScript 的 Env 写法）：
// 1. Loon 的 $httpClient timeout 单位是毫秒，Surge 是秒。之前写 timeout:30，
//    在 Loon 只有 0.03 秒，必超时。现在按平台换算：Surge 传 30（秒），Loon 传 30000（毫秒）。
// 2. QX 通知用 $notify，不是 $notification.post。
// 3. $httpClient.post/get 直接调，不用中间变量存（避免 this 丢失）。

var CK_KEY = "modelscope_cookie";
var AT_KEY = "modelscope_auth_token";
var BAL_URL = "https://www.modelscope.cn/openapi/v1/magicubes/balance";
var TIMEOUT_SEC = 30;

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

// ---- 通知：Surge/Loon 用 $notification.post，QX 用 $notify ----
function notify(title, subtitle, body) {
  try {
    if (isQX && typeof $notify !== "undefined") { $notify(title, subtitle || "", body || ""); return; }
    if (typeof $notification !== "undefined" && $notification) $notification.post(title, subtitle || "", body || "");
  } catch (e) {}
}

// ---- HTTP：Surge/Loon 用 $httpClient（回调式），QX 用 $task.fetch（Promise） ----
function _http(method, url, headers, body, cb) {
  if (isQX) {
    $task.fetch({ url: url, method: method, headers: headers || {}, body: body || undefined, timeout: TIMEOUT_SEC }).then(function (resp) {
      cb(null, { status: resp.statusCode, data: resp.body });
    }, function (err) {
      cb(err, null);
    });
    return;
  }
  // Surge / Loon：timeout 单位不同，必须换算（Surge 秒，Loon 毫秒）
  var timeout = isLoon ? TIMEOUT_SEC * 1000 : TIMEOUT_SEC;
  var opt = { url: url, headers: headers || {}, timeout: timeout };
  if (body) opt.body = body;
  var done = function (error, response, data) {
    if (error) return cb(error, null);
    cb(null, { status: response && response.status, data: data });
  };
  if (method === "POST") { $httpClient.post(opt, done); }
  else { $httpClient.get(opt, done); }
}

function headers() {
  var h = {
    "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    "Accept": "application/json"
  };
  var cookie = _store.read(CK_KEY);
  var at = _store.read(AT_KEY);
  if (cookie) h["Cookie"] = cookie;
  if (at) h["Authorization"] = "Bearer " + at;
  return h;
}

function getJson(url, cb) {
  _http("GET", url, headers(), null, function (error, res) {
    if (error) return cb(error, null);
    var j = null;
    try {
      j = JSON.parse(res.data);
    } catch (e) {
      return cb(new Error("返回不是 JSON"), null);
    }
    cb(null, { status: res.status, json: j });
  });
}

// 读可用余额（available_balance），失败返回 null
function getBalance(cb) {
  getJson(BAL_URL, function (err, res) {
    if (err) return cb(null);
    var d = res && res.json && res.json.data;
    if (d && d.available_balance != null) return cb(Number(d.available_balance));
    cb(null);
  });
}

(function main() {
  var cookie = _store.read(CK_KEY);
  var at = _store.read(AT_KEY);
  if (!cookie && !at) {
    notify("魔搭签到失败", "没有登录凭据", "请打开一次魔搭网页");
    return $done();
  }

  getBalance(function (before) {
    // 模拟当日登录：访问一次魔搭首页
    _http("GET", "https://www.modelscope.cn/", headers(), null, function (error, res) {
      if (error) {
        notify("魔搭签到失败", "访问失败", before != null ? "剩余魔粒 " + before : "");
        return $done();
      }
      var status = res && res.status;
      if (status === 401 || status === 403) {
        notify("魔搭签到失败", "登录态已过期", "请重新打开魔搭网页");
        return $done();
      }
      // 再查一次余额，用差值判断奖励到没到账
      getBalance(function (after) {
        if (before != null && after != null) {
          var diff = Math.round((after - before) * 100) / 100;
          if (diff > 0) {
            notify("魔搭签到成功", "+" + diff + " 魔粒", "剩余魔粒 " + after);
          } else {
            notify("魔搭签到", "余额没变", "剩余魔粒 " + after);
          }
        } else if (after != null) {
          notify("魔搭签到", "", "剩余魔粒 " + after);
        } else {
          notify("魔搭签到", "", "余额未读到");
        }
        $done();
      });
    });
  });
})();
