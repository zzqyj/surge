// 千问无水印 · Surge http-response 脚本
// 原理：千问接口返回的 display 里同时有 image（原图）和 watermark_image / ai_watermark_image / brand_watermark_image（水印图）。
// 本脚本把水印图地址替换为原图地址，网页显示和下载的就都是无水印原图。
// 核心逻辑改编自油猴脚本 chushijack/qwen-no-watermark（GPL-3.0），仅做网络层重写，不做 DOM 操作。
// 适用：千问网页版（qianwen.com，Safari 里打开），需开启 MITM。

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
    const clean = pickUrl(display.image);
    if (!clean) return;
    const keys = ['watermark_image', 'ai_watermark_image', 'brand_watermark_image'];
    for (const key of keys) {
        if (display[key]) display[key] = clean;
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
        Object.values(node.cardMap).forEach((card) => walk(card && card.content, depth + 1, seen));
    }
    if (Array.isArray(node.multi_load)) {
        node.multi_load.forEach((item) => walk(item && item.content, depth + 1, seen));
    }
    if (Array.isArray(node)) {
        node.forEach((item) => walk(item, depth + 1, seen));
    } else {
        Object.values(node).forEach((value) => walk(value, depth + 1, seen));
    }
}

function cleanJsonText(text) {
    if (!text) return text;
    if (text.indexOf('watermark_image') === -1 && text.indexOf('ai_watermark_image') === -1 && text.indexOf('brand_watermark_image') === -1) {
        return text;
    }
    try {
        const data = JSON.parse(text);
        walk(data, 0, new WeakSet());
        return JSON.stringify(data);
    } catch (e) {
        return text;
    }
}

const url = ($request.url || '');
let body = $response.body || '';

if (url.indexOf('/api/v1/chat/snap') !== -1) {
    // SSE 流：逐行处理 data: 行
    const lines = body.split('\n');
    for (let i = 0; i < lines.length; i++) {
        if (lines[i].indexOf('data:') === 0) {
            const rest = lines[i].slice(5);
            const payload = rest.trim();
            if (payload) {
                const prefix = rest.charAt(0) === ' ' ? 'data: ' : 'data:';
                lines[i] = prefix + cleanJsonText(payload);
            }
        }
    }
    $done({ body: lines.join('\n') });
} else {
    $done({ body: cleanJsonText(body) });
}
