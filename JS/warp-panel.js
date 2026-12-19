// 一个脚本同时给 WARP 和 WARP Team 两个面板用。
// 在模块里用 argument 传入要检测的策略名：
//   WARP 面板：argument=Cloudflare WARP
//   WARP Team 面板：argument=WARP-Team
// 不传 argument 时默认检测 Cloudflare WARP。

const POLICY = (typeof $argument === "string" && $argument) ? $argument : "Cloudflare WARP";
const DISPLAY = POLICY === "WARP-Team" ? "WARP Team" : (POLICY === "Cloudflare WARP" ? "WARP" : POLICY);
const API = "https://www.cloudflare.com/cdn-cgi/trace";

const start = Date.now();

$httpClient.get({
    url: API,
    policy: POLICY,
    timeout: 8
}, function(error, response, data) {

    const latency = Date.now() - start;

    if (error || !response || response.status !== 200 || !data) {
        $done({
            title: DISPLAY + " 连接异常",
            content:
                "状态：检测失败\n" +
                "策略：" + POLICY + "\n" +
                "原因：" + (error || "HTTP 请求失败") + "\n" +
                "延迟：" + latency + " ms",
            style: "error"
        });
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

    const warp = info.warp || "unknown";
    const ip = info.ip || "未知";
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
            "出口 IP：" + ip + "\n" +
            "出口国家：" + country + "\n" +
            "Cloudflare 节点：" + colo + "\n" +
            "网络延迟：" + latency + " ms\n" +
            "检测接口：Cloudflare",
        style: isWarp ? "good" : "alert"
    });
});
