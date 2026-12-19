const WARP_POLICY = "WARP-Team";
const API = "https://www.cloudflare.com/cdn-cgi/trace";

const start = Date.now();

function flagEmoji(code) {
    if (!code || code.length !== 2) return "";
    code = code.toUpperCase();
    return String.fromCodePoint(127397 + code.charCodeAt(0), 127397 + code.charCodeAt(1)) + " ";
}

function latencyBar(ms) {
    if (ms < 50) return "█████ 极快";
    if (ms < 100) return "████○ 良好";
    if (ms < 200) return "███○○ 一般";
    if (ms < 500) return "██○○○ 较慢";
    return "█○○○○ 很慢";
}

function warpLabel(w) {
    w = (w || "").toLowerCase();
    if (w === "plus") return "WARP+";
    if (w === "on") return "WARP";
    if (w === "off") return "未启用";
    return w || "未知";
}

$httpClient.get({
    url: API,
    policy: WARP_POLICY,
    timeout: 8
}, function(error, response, data) {

    const latency = Date.now() - start;

    if (error || !response || response.status !== 200 || !data) {
        $done({
            title: "🔴 WARP Team 连接异常",
            content:
                "状态：检测失败\n" +
                "策略：" + WARP_POLICY + "\n" +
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
        title: isWarp ? "🟢 WARP Team 运行正常" : "🟡 WARP Team 未生效",
        content:
            "出口 IP：" + ip + "\n" +
            "团队：salen\n" +
            "出口位置：" + flagEmoji(country) + country + " · " + colo + "\n" +
            "WARP 模式：" + warpLabel(warp) + "\n" +
            "网络延迟：" + latency + " ms  " + latencyBar(latency),
        style: isWarp ? "good" : "alert"
    });
});
