// 千问无水印 · Surge / Loon / QX 三端通用 v2
// 原理：千问接口返回的 display 里同时有 image（原图）和 watermark_image / ai_watermark_image / brand_watermark_image（水印图）。
// 本脚本把水印图地址替换为原图地址，网页显示和下载的就都是无水印原图。
// 核心逻辑改编自油猴脚本 chushijack/qwen-no-watermark（GPL-3.0），仅做网络层重写，不做 DOM 操作。
// 适用：千问网页版（qianwen.com，Safari 里打开），需开启 MITM。
// v2 改动：所有出口都显式 $done({body})，三端都认；加了 $request / $response 为空的保护。

function pickUrl(value) {
    if (!value) return '';
    if (typeof value === 'string') return value;
    if (Array.isArray(value)) return pickUrl(value[0]);
    if (typeof value === 'object' && typeof value.url === 'string') return value.url;
    return '';
}

function cleanDisplay(display) {
    if (!display || typeof display !== 'object') return;
    if (display.type === 'ref_image') return;
    var clean = pickUrl(display.image);
    if (!clean) return;
    var keys = ['watermark_image', 'ai_watermark_image', 'brand_watermark_image'];
    for (var i = 0; i < keys.length; i++) {
        if (display[keys[i]]) display[keys[i]] = clean;
    }
}

function walk(node, depth, seen) {
    if (!node || typeof node !== 'object') return;
    if (seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node.display_list)) {
        node.display_list.forEach(cleanDisplay);
    }
    if (depth >= 12) return;
    if (node.cardMap && typeof node.cardMap === 'object') {
        Object.values(node.cardMap).forEach(function (card) { walk(card && card.content, depth + 1, seen); });
    }
    if (Array.isArray(node.multi_load)) {
        node.multi_load.forEach(function (item) { walk(item && item.content, depth + 1, seen); });
    }
    if (Array.isArray(node)) {
        node.forEach(function (item) { walk(item, depth + 1, seen); });
    } else {
        Object.values(node).forEach(function (value) { walk(value, depth + 1, seen); });
    }
}

function cleanJsonText(text) {
    if (!text) return text;
    if (text.indexOf('watermark_image') === -1 && text.indexOf('ai_watermark_image') === -1 && text.indexOf('brand_watermark_image') === -1) {
        return text;
    }
    try {
        var data = JSON.parse(text);
        walk(data, 0, new WeakSet());
        return JSON.stringify(data);
    } catch (e) {
        return text;
    }
}

var url = (typeof $request !== "undefined" && $request && $request.url) ? $request.url : '';
var body = (typeof $response !== "undefined" && $response && $response.body) ? $response.body : '';

if (url.indexOf('/api/v1/chat/snap') !== -1) {
    // SSE 流：逐行处理 data: 行
    var lines = body.split('\n');
    for (var i = 0; i < lines.length; i++) {
        if (lines[i].indexOf('data:') === 0) {
            var rest = lines[i].slice(5);
            var payload = rest.trim();
            if (payload) {
                var prefix = rest.charAt(0) === ' ' ? 'data: ' : 'data:';
                lines[i] = prefix + cleanJsonText(payload);
            }
        }
    }
    $done({ body: lines.join('\n') });
} else {
    $done({ body: cleanJsonText(body) });
}
