// 中国移动云盘去开屏广告 - 仅处理开屏接口，不动应用内弹窗
// 开屏接口: jzts.cmpassport.com/personalized/getPushContent
// 依据: 上游模块 RuCu6 中国移动云盘去广告 (2025-05-13) 标明开屏由此接口下发
// 注意: 两次抓包 (2026-12-24) 中该接口均未出现, 开屏素材疑似此前已缓存;
// 本脚本在接口被请求时将其返回的推送/广告列表清空, 使 App 认为本次无开屏可展示。
// Env 跨平台标准 (Surge / Loon / Quantumult X)
var isLoon = typeof $loon !== "undefined";
var isQX = typeof $task !== "undefined";

var body = $response.body;

function emptyArrays(obj) {
  var changed = false;
  if (!obj || typeof obj !== "object") return false;
  for (var k in obj) {
    if (Array.isArray(obj[k]) && obj[k].length > 0) {
      obj[k] = [];
      changed = true;
    }
  }
  return changed;
}

try {
  var obj = JSON.parse(body);
  var changed = false;
  changed = emptyArrays(obj) || changed;
  // 常见嵌套容器: data / resultData / result / content / pushList
  var containers = ["data", "resultData", "result", "content", "pushList", "list"];
  for (var i = 0; i < containers.length; i++) {
    var c = obj[containers[i]];
    if (c && typeof c === "object") {
      changed = emptyArrays(c) || changed;
      if (Array.isArray(c)) {
        // data 本身就是数组时, 上面已清空; 这里兜底
        if (c.length > 0) { obj[containers[i]] = []; changed = true; }
      }
    }
  }
  if (changed) {
    body = JSON.stringify(obj);
  }
  // 未识别到可清空的列表时原样返回, 不破坏 App 正常启动
} catch (e) {
  // 非 JSON 响应, 原样返回
}

$done({ body: body });
