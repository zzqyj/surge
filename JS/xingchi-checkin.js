// 星驰 API 每日签到 · Surge / Loon / QX 三端通用 v3.1
// 每天 0:00 运行：先用 refresh_token 换 access_token，再查签到状态，未签就签到领 300 额度
// 签到接口：GET/POST https://api.xingchiapi.com/api/v1/user/checkin
// 注意：sk- 开头的模型 API Key 不能签到，必须用网页登录的 token。
// token 来源：xingchi-token-capture.js 登录/打开仪表盘时自动保存；
// 如果只有 access_token（没抓到 refresh_token），也先用它直接签到一次。
// v3 改动：存储、请求、通知全部改成三端兼容写法；换 token 接口本身慢（约 17 秒），
// 请求超时 60 秒、定时任务超时建议 120 秒。

// ===== 首次设置：把从浏览器 localStorage 里取到的 refresh_token 填在这里（rt_ 开头） =====
// 第一次运行成功后，脚本会自动把轮换后的新 token 存进去，之后就不用再填了。
// 成功后建议把这里清空，避免 token 留在文件里。
var INITIAL_REFRESH_TOKEN = "";

var RT_KEY = "xingchi_refresh_token";
var AT_KEY = "xingchi_access_token";
var API = "https://api.xingchiapi.com/api/v1";

// ---- 三端兼容层 (Surge / Loon / QX) ----
var _store = {
  read: function (k) {
    try {
      if (typeof $persistentStore !== "undefined" && $persistentStore) return $persistentStore.read(k);
    } catch (e) {}
    try {
      if (typeof $prefs !== "undefined" && $prefs) return $prefs.valueForKey(k);
    } catch (e) {}
    return null;
  },
  write: function (v, k) {
    try {
      if (typeof $persistentStore !== "undefined" && $persistentStore) return $persistentStore.write(v, k);
    } catch (e) {}
    try {
      if (typeof $prefs !== "undefined" && $prefs) return $prefs.setValueForKey(v, k);
    } catch (e) {}
  }
};
function notify(title, subtitle, body) {
  try {
    if (typeof $notification !== "undefined" && $notification) $notification.post(title, subtitle || "", body || "");
  } catch (e) {}
}
// 优先 $httpClient（Surge / Loon / QX 均支持），QX 下若无 $httpClient 则用 $task.fetch
// v3.1：直接调 $httpClient.post/get（不用中间变量，避免 this 丢失）；超时提到 120 秒。
function _http(method, url, headers, body, timeout, cb) {
  if (typeof $httpClient !== "undefined" && $httpClient) {
    var opt = { url: url, headers: headers || {}, timeout: timeout || 120 };
    if (body) opt.body = body;
    var done = function (error, response, data) {
      if (error) return cb(error, null);
      cb(null, { status: response && response.status, data: data });
    };
    if (method === "POST") { $httpClient.post(opt, done); }
    else { $httpClient.get(opt, done); }
    return;
  }
  if (typeof $task !== "undefined" && $task && $task.fetch) {
    $task.fetch({ url: url, method: method, headers: headers || {}, body: body }).then(function (resp) {
      cb(null, { status: resp.statusCode, data: resp.body });
    }, function (err) {
      cb(err, null);
    });
    return;
  }
  cb(new Error("no http client"), null);
}

function http(method, path, token, body, cb) {
  var headers = {
    "Content-Type": "application/json",
    "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15"
  };
  if (token) headers["Authorization"] = "Bearer " + token;
  _http(method, API + path, headers, body ? JSON.stringify(body) : null, 120, function (err, res) {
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
  // v3.1：星驰换 token 接口慢且不稳，失败自动重试 3 次（每次间隔 3 秒）
  var attempt = 0;
  function tryRefresh() {
    attempt++;
    var t0 = Date.now();
    http("POST", "/auth/refresh", null, { refresh_token: rt }, function (err, j) {
      if (err) {
        if (attempt < 3) {
          setTimeout(tryRefresh, 3000);
          return;
        }
        return fail("换 token 请求失败（已重试 3 次）：" + err);
      }
      var data = j && j.data;
      if (!data || !data.access_token) {
        return fail("换 token 失败，refresh_token 可能已过期，请重新登录星驰一次。返回：" + JSON.stringify(j).slice(0, 200));
      }
      if (data.refresh_token) _store.write(data.refresh_token, RT_KEY);
      if (data.access_token) _store.write(data.access_token, AT_KEY);
      doCheckin(data.access_token);
    });
  }
  tryRefresh();
})();
