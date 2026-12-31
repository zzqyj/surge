// 星驰 API 每日签到 · Surge / Loon / QX 三端通用 v4
// 每天 0:00 运行：先用 refresh_token 换 access_token，再查签到状态，未签就签到领 300 额度
// 签到接口：GET/POST https://api.xingchiapi.com/api/v1/user/checkin
// 注意：sk- 开头的模型 API Key 不能签到，必须用网页登录的 token。
// token 来源：xingchi-token-capture.js 登录/打开仪表盘时自动保存；
// 如果只有 access_token（没抓到 refresh_token），也先用它直接签到一次。
//
// v4 修复（对照三家官方文档 + QxScript 的 Env 写法）：
// 1. Loon 的 $httpClient timeout 单位是毫秒，Surge 是秒。之前写 timeout:120，
//    在 Surge 是 120 秒，在 Loon 只有 0.12 秒，星驰换 token 要 17 秒所以必超时。
//    现在按平台换算：Surge 传 120（秒），Loon 传 120000（毫秒）。
// 2. QX 通知用 $notify，不是 $notification.post。之前 QX 下通知静默失败。
// 3. 平台判断用社区标准：isLoon = typeof $loon !== "undefined"；
//    isQX = typeof $task !== "undefined"；isSurge = 有 $httpClient 且不是 Loon。
// v4.1 修复：refresh_token 失效时不再直接失败，改用抓到的 access_token 先签到一次。
//   场景：旧 refresh_token 已过期，但进主页时抓到了新的 access_token，之前是直接报失败。

// ===== 首次设置：把从浏览器 localStorage 里取到的 refresh_token 填在这里（rt_ 开头） =====
// 第一次运行成功后，脚本会自动把轮换后的新 token 存进去，之后就不用再填了。
// 成功后建议把这里清空，避免 token 留在文件里。
var INITIAL_REFRESH_TOKEN = "";

var RT_KEY = "xingchi_refresh_token";
var AT_KEY = "xingchi_access_token";
var API = "https://api.xingchiapi.com/api/v1";
var TIMEOUT_SEC = 120; // 换 token 接口慢（约 17 秒），给足 120 秒

// ---- 平台判断（QxScript / Sub-Store 社区标准写法） ----
var isLoon = typeof $loon !== "undefined";
var isQX = typeof $task !== "undefined";
var isSurge = typeof $httpClient !== "undefined" && !isLoon;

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
// 注意 timeout 单位：Surge 是秒，Loon 是毫秒。QX 的 $task.fetch 默认超时 10 秒，
// 这里把 timeout 也传进去（QX 若支持则生效）。
function _http(method, url, headers, body, cb) {
  if (isQX) {
    $task.fetch({ url: url, method: method, headers: headers || {}, body: body || undefined, timeout: TIMEOUT_SEC }).then(function (resp) {
      cb(null, { status: resp.statusCode, data: resp.body });
    }, function (err) {
      cb(err, null);
    });
    return;
  }
  // Surge / Loon：timeout 单位不同，必须换算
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

function http(method, path, token, body, cb) {
  var headers = {
    "Content-Type": "application/json",
    "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15"
  };
  if (token) headers["Authorization"] = "Bearer " + token;
  _http(method, API + path, headers, body ? JSON.stringify(body) : null, function (err, res) {
    if (err) return cb(err, null);
    var j = null;
    try {
      j = JSON.parse(res.data);
    } catch (e) {
      return cb(new Error("返回不是 JSON：" + String(res.data).slice(0, 100)), null);
    }
    cb(null, j);
  });
}

function fail(msg) {
  notify("星驰签到失败", "", msg);
  $done();
}

// 用给定的 access_token 查状态、未签就签
function doCheckin(accessToken) {
  http("GET", "/user/checkin", accessToken, null, function (err2, j2) {
    if (err2) return fail("查签到状态失败：" + err2);
    var d2 = j2 && j2.data;
    if (!d2) return fail("查签到状态返回异常：" + JSON.stringify(j2).slice(0, 200));
    if (d2.claimed_today) {
      notify("星驰签到", "今日已领，无需重复签到", "累计签到 " + (d2.total_count != null ? d2.total_count : "?") + " 次，共 " + (d2.total_amount != null ? d2.total_amount : "?") + " 额度");
      return $done();
    }
    http("POST", "/user/checkin", accessToken, {}, function (err3, j3) {
      if (err3) return fail("签到请求失败：" + err3);
      var d3 = j3 && j3.data;
      if (!(j3 && (j3.code === 0 || d3))) {
        return fail("签到返回异常：" + JSON.stringify(j3).slice(0, 200));
      }
      // POST 的返回里没有累计字段，必须再 GET 一次状态，累计次数和总额才拿得到
      http("GET", "/user/checkin", accessToken, null, function (err4, j4) {
        var d4 = (j4 && j4.data) || {};
        var amount = d3.amount != null ? d3.amount : 300;
        notify("星驰签到成功", "今日已领 " + amount + " 额度", "累计签到 " + (d4.total_count != null ? d4.total_count : "?") + " 次，共 " + (d4.total_amount != null ? d4.total_amount : "?") + " 额度");
        $done();
      });
    });
  });
}

(function main() {
  var rt = _store.read(RT_KEY) || INITIAL_REFRESH_TOKEN;
  if (!rt) {
    // 没抓到 refresh_token 时，用抓到的 access_token 先顶一次（有效期短，但当天能用）
    var at = _store.read(AT_KEY);
    if (at) return doCheckin(at);
    return fail("未设置 refresh_token，请在脚本第一行 INITIAL_REFRESH_TOKEN 里填入 rt_ 开头的令牌");
  }

  // 1. 用 refresh_token 换 access_token（token 每次都会轮换，换到新的要存回去）
  // 星驰换 token 接口慢且不稳，失败自动重试 3 次（每次间隔 3 秒）
  // refresh_token 失效时，用进主页/刷新时抓到的 access_token 先顶一次
  function tryAccessTokenFallback(reason) {
    var at = _store.read(AT_KEY);
    if (at) {
      notify("星驰签到", "refresh_token 已失效，改用抓到的 access_token 签到", "");
      return doCheckin(at);
    }
    return fail(reason + "，且没有可用的 access_token，请打开星驰主页重新抓取一次。");
  }

  var attempt = 0;
  function tryRefresh() {
    attempt++;
    http("POST", "/auth/refresh", null, { refresh_token: rt }, function (err, j) {
      if (err) {
        if (attempt < 3) {
          setTimeout(tryRefresh, 3000);
          return;
        }
        return tryAccessTokenFallback("换 token 请求失败（已重试 3 次）：" + err);
      }
      var data = j && j.data;
      if (!data || !data.access_token) {
        return tryAccessTokenFallback("换 token 失败，refresh_token 可能已过期。返回：" + JSON.stringify(j).slice(0, 200));
      }
      if (data.refresh_token) _store.write(data.refresh_token, RT_KEY);
      if (data.access_token) _store.write(data.access_token, AT_KEY);
      doCheckin(data.access_token);
    });
  }
  tryRefresh();
})();
