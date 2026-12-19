// 一个脚本同时给 WARP 和 WARP Team 两个面板用。
// 在模块里用 argument 传入类型：
//   WARP 面板：argument=warp
//   WARP Team 面板：argument=team
// 不传 argument 时默认检测普通 WARP。
// 同时检测 IPv4 和 IPv6 两个出口，分别显示。

const KIND = (typeof $argument === "string" && $argument) ? $argument : "warp";
const POLICY = KIND === "team" ? "WARP-Team" : "Cloudflare WARP";
const DISPLAY = KIND === "team" ? "WARP Team" : "WARP";
const TRACE_V4 = "https://162.159.36.1/cdn-cgi/trace";
const TRACE_V6 = "https://[2606:4700:4700::1111]/cdn-cgi/trace";

function fetchTrace(url) {
    return new Promise(function(resolve) {
        $httpClient.get({
            url: url,
            policy: POLICY,
            timeout: 8
        }, function(error, response, data) {
            if (error || !response || response.status !== 200 || !data) {
                resolve(null);
                return;
            }
            const info = {};
            data.split("\n").forEach(function(line) {
                const index = line.indexOf("=");
                if (index > 0) {
                    info[line.substring(0, index)] =
                        line.substring(index + 1).trim();
                }
            });
            resolve(info);
        });
    });
}

const start = Date.now();

Promise.all([fetchTrace(TRACE_V4), fetchTrace(TRACE_V6)]).then(function(results) {
    const latency = Date.now() - start;
    const v4 = results[0];
    const v6 = results[1];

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

    const info = v4 || v6;
    const warp = info.warp || "unknown";
    const ip4 = v4 ? (v4.ip || "未知") : "获取失败";
    const ip6 = v6 ? (v6.ip || "未知") : "获取失败";
    const country = info.loc || "未知";
    const colo = info.colo || "未知";

    const isWarp =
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
            "网络延迟：" + latency + " ms\n" +
            "检测接口：Cloudflare",
        style: isWarp ? "good" : "alert"
    });
});
