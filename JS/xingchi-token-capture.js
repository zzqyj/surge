// 星驰 token 自动保存 · Surge / Loon / QX 三端通用 v2.9
// 改动：触发范围从 /api/v1/ 扩大到整个 xingchiapi.com（插件/模块里的匹配规则也同步改了），
// 进主页、刷新页面、调任何接口都会过一遍，不用再重新登录才抓得到。
// 只要响应里出现 rt_ 开头的 refresh_token、响应里有 access_token 字段、
// 或请求头里带 access_token，就存下来。
// 适用场景：你本来就已经登录了星驰，登录接口不会再被调用，旧版就抓不到 token。
// 需要对 xingchiapi.com 和 api.xingchiapi.com 开 MITM（模块/插件里已写好）。
// v2.1 修复：Loon 下 $done() 不带 body 会丢响应体导致登录失败，必须显式 $done({body}) 把原 body 传回去。
// v2.2 修复：存储改成三端兼容写法（$persistentStore 优先，$prefs 兜底），QX 下也能存住 token。
// v2.3 修复：QX 通知用 $notify，不是 $notification.post。之前 QX 下抓到 token 也不弹通知，
//   看起来像没抓到。平台判断用社区标准：isQX = typeof $task !== "undefined"。
// v2.4 改动：抓取成功不再弹通知（静默保存），和魔搭抓取保持一致。
// v2.5 改动：第一次抓取成功弹一次通知，之后静默（用 notified 标记控制）。
// v2.6 改动：标记改存时间戳，token 变化且距上次通知超过 24 小时才再弹。
//   这样 token 失效后重新登录会再弹一次确认，平时不刷屏。
// v2.7 改动：失效重抓必须通知。改成按值判断：抓到的 token 跟上次通知过的不一样就弹。
//   这样 token 失效后重新登录（新 token）一定会弹，同一个 token 重复抓不弹。
// v2.8 改动：触发范围扩大到整个域名（进主页/刷新就抓）；响应体里除了找 rt_，
//   也找 access_token 字段（刷新接口的返回里两个 token 都有），两个都存下来。
// v2.9 改动：每次进站（打开主页/仪表盘等非接口页面）主动调一次 /auth/refresh 换新 token
//   覆盖旧的，半小时内只刷一次，静默不弹通知；刷新接口的返回也不弹通知（只登录拿到的
//   新 token 才弹）。注意：存着的 refresh_token 现在是过期的，主动刷新也会失败，
//   必须先重新登录一次拿到新的 refresh_token，之后进站就会自动保持新鲜。

// ---- 三端兼容层 (Surge / Loon / QX) ----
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

(function () {
  var RT_KEY = "xingchi_refresh_token";
  var AT_KEY = "xingchi_access_token";
  var NOTIFIED_KEY = "xingchi_capture_notified"; // 存的是上次通知过的 token 值
  var LAST_REFRESH_KEY = "xingchi_last_proactive_refresh"; // 上次进站主动刷新的时间戳（毫秒）
  var REFRESH_INTERVAL = 30 * 60 * 1000; // 进站主动刷新最多半小时一次
  var isLoon = typeof $loon !== "undefined";
  var url = ($request && $request.url) || "";
  var body = ($response && $response.body) || "";

  // 主动调 /auth/refresh 换 token：成功把新 RT/AT 存下来覆盖旧的；失败清掉时间戳，下次进站再试
  function proactiveRefresh(rt) {
    var refreshUrl = "https://api.xingchiapi.com/api/v1/auth/refresh";
    var payload = JSON.stringify({ refresh_token: rt });
    var headers = {
      "Content-Type": "application/json",
      "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15"
    };
    function onResult(data) {
      try {
        var j = typeof data === "string" ? JSON.parse(data) : data;
        var d = j && j.data;
        if (d && d.access_token) {
          if (d.refresh_token) _store.write(d.refresh_token, RT_KEY);
          _store.write(d.access_token, AT_KEY);
        } else {
          _store.write("", LAST_REFRESH_KEY);
        }
      } catch (e) {
        _store.write("", LAST_REFRESH_KEY);
      }
    }
    if (isQX) {
      $task.fetch({ url: refreshUrl, method: "POST", headers: headers, body: payload }).then(function (resp) {
        onResult(resp.body);
      }, function () {
        _store.write("", LAST_REFRESH_KEY);
      });
    } else if (typeof $httpClient !== "undefined" && $httpClient) {
      // timeout 单位：Surge 是秒，Loon 是毫秒，换 token 慢，给 120
      var timeout = isLoon ? 120000 : 120;
      $httpClient.post({ url: refreshUrl, headers: headers, body: payload, timeout: timeout }, function (err, resp, data) {
        if (err) { _store.write("", LAST_REFRESH_KEY); return; }
        onResult(data);
      });
    }
  }

  // 递归找 JSON 里所有 rt_ 开头的字符串
  function findRt(obj) {
    if (typeof obj === "string") return obj.indexOf("rt_") === 0 ? obj : null;
    if (obj && typeof obj === "object") {
      for (var k in obj) {
        var v = findRt(obj[k]);
        if (v) return v;
      }
    }
    return null;
  }

  // 递归找 JSON 里 key 为 access_token 的字符串值（刷新接口返回里有）
  function findAt(obj) {
    if (obj && typeof obj === "object") {
      for (var k in obj) {
        if (k === "access_token" && typeof obj[k] === "string" && obj[k]) return obj[k];
        var v = findAt(obj[k]);
        if (v) return v;
      }
    }
    return null;
  }

  // 1. 响应体里找 refresh_token（登录、刷新接口的返回里有）和 access_token
  try {
    var j = JSON.parse(body);
    var rt = findRt(j);
    if (rt) {
      var old = _store.read(RT_KEY);
      if (old !== rt) {
        _store.write(rt, RT_KEY);
        // 刷新接口的返回不弹通知（进站主动刷新、签到换 token 都会走这里，弹了就刷屏）；
        // 只有登录拿到的新 token 才弹一次确认
        if (url.indexOf("/auth/refresh") === -1 && _store.read(NOTIFIED_KEY) !== rt) {
          _notify("星驰 token 已保存", "", "以后每天 0 点自动签到，不用再手动取 token 了");
          _store.write(rt, NOTIFIED_KEY);
        }
      }
    }
    // 刷新接口的返回里 access_token 也在 body 里，顺手存下来（静默，不弹通知）
    var atBody = findAt(j);
    if (atBody && _store.read(AT_KEY) !== atBody) {
      _store.write(atBody, AT_KEY);
    }
  } catch (e) {}

  // 2. 请求头里找 access_token（打开仪表盘、签到等任何 API 请求都带它）
  try {
    var headers = ($request && $request.headers) || {};
    var auth = headers["Authorization"] || headers["authorization"] || "";
    if (auth.indexOf("Bearer ") === 0) {
      var at = auth.slice(7);
      if (at && _store.read(AT_KEY) !== at) {
        _store.write(at, AT_KEY);
        if (!_store.read(RT_KEY) && _store.read(NOTIFIED_KEY) !== at) {
          _notify("星驰 token 已保存", "已抓到临时 access_token", "可先签到一次；重新登录一次星驰可拿到长期 refresh_token");
          _store.write(at, NOTIFIED_KEY);
        }
      }
    }
  } catch (e) {}

  // 3. 进站时主动刷新 token（v2.9）：打开主页/仪表盘等非接口页面时，用存着的
  // refresh_token 调一次 /auth/refresh，换到的新 token 覆盖旧的。半小时内只刷一次，
  // 失败静默（不弹通知，下次进站再试）。不等待结果，直接放行本次响应。
  try {
    var isPageLoad = url.indexOf("xingchiapi.com/") !== -1
      && url.indexOf("api.xingchiapi.com") === -1
      && url.indexOf("/api/") === -1;
    var storedRt = _store.read(RT_KEY);
    var lastRefresh = parseInt(_store.read(LAST_REFRESH_KEY) || "0", 10) || 0;
    if (isPageLoad && storedRt && Date.now() - lastRefresh >= REFRESH_INTERVAL) {
      _store.write(String(Date.now()), LAST_REFRESH_KEY);
      proactiveRefresh(storedRt);
    }
  } catch (e) {}

  // 必须显式把原 body 传回去，否则 Loon 会丢响应体，登录拿不到返回就失败
  // QX 下 $done({body}) 同样是显式透传，三端都认
  $done({ body: body });
})();
