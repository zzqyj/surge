// 一个脚本同时给 WARP 和 WARP Team 两个面板用 · Surge / Loon / QX 三端通用 v2
// 在模块里用 argument 传入类型：
//   WARP 面板：argument=warp
//   WARP Team 面板：argument=team
// 不传 argument 时默认检测普通 WARP。
// 同时检测 IPv4 和 IPv6 两个出口，分别显示。
// v2 改动：请求改成三端兼容写法（$httpClient 优先，$task.fetch 兜底），
// 面板输出保持 $done({title, content, style})，Surge / Loon 面板都认。

var KIND = (typeof $argument === "string" && $argument) ? $argument : "warp";
var POLICY = KIND === "team" ? "WARP-Team" : "Cloudflare WARP";
var DISPLAY = KIND === "team" ? "WARP Team" : "WARP";
var TRACE_V4 = "https://162.159.36.1/cdn-cgi/trace";
var TRACE_V6 = "https://[2606:4700:4700::1111]/cdn-cgi/trace";

// ---- 三端兼容的 GET（支持 policy 指定走哪个策略节点） ----
function _get(url, policy, timeout, cb) {
  if (typeof $httpClient !== "undefined" && $httpClient) {
    var opt = { url: url, timeout: timeout || 8 };
    if (policy) opt.policy = policy;
    $httpClient.get(opt, function (error, response, data) {
      if (error) return cb(error, null);
      cb(null, { status: response && response.status, data: data });
    });
    return;
  }
  if (typeof $task !== "undefined" && $task && $task.fetch) {
    $task.fetch({ url: url, method: "GET" }).then(function (resp) {
      cb(null, { status: resp.statusCode, data: resp.body });
    }, function (err) {
      cb(err, null);
    });
    return;
  }
  cb(new Error("no http client"), null);
}

function fetchTrace(url) {
  return new Promise(function (resolve) {
    _get(url, POLICY, 8, function (error, res) {
      if (error || !res || res.status !== 200 || !res.data) {
        resolve(null);
        return;
      }
      var info = {};
      res.data.split("\n").forEach(function (line) {
        var index = line.indexOf("=");
        if (index > 0) {
          info[line.substring(0, index)] = line.substring(index + 1).trim();
        }
      });
      resolve(info);
    });
  });
}

var start = Date.now();

Promise.all([fetchTrace(TRACE_V4), fetchTrace(TRACE_V6)]).then(function (results) {
  var latency = Date.now() - start;
  var v4 = results[0];
  var v6 = results[1];

  if (!v4 && !v6) {
    $done({
      title: DISPLAY + " 连接异常",
      content:
        "状态：检测失败\n" +
        "策略：" + POLICY + "\n" +
        "原因：IPv4 和 IPv6 检测都失败了\n" +
        "延迟：" + latency + " ms",
      style: "error"
    });
    return;
  }

  var info = v4 || v6;
  var warp = info.warp || "unknown";
  var ip4 = v4 ? (v4.ip || "未知") : "获取失败";
  var ip6 = v6 ? (v6.ip || "未知") : "获取失败";
  var country = info.loc || "未知";
  var colo = info.colo || "未知";

  var isWarp =
    warp.toLowerCase() !== "off" &&
    warp.toLowerCase() !== "unknown";

  $done({
    title: isWarp ? DISPLAY + " 运行正常" : DISPLAY + " 未生效",
    content:
      "连接状态：" + (isWarp ? "正常" : "未启用") + "\n" +
      "WARP 模式：" + warp + "\n" +
      "出口 IPv4：" + ip4 + "\n" +
      "出口 IPv6：" + ip6 + "\n" +
      "出口国家：" + country + "\n" +
      "Cloudflare 节点：" + colo + "\n" +
      "网络延迟：" + latency + " ms",
    style: isWarp ? "good" : "alert"
  });
});
