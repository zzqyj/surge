// 咪咕音乐 iOS App · 去开屏广告 · Surge / Loon / QX 三端通用 v3.2
// 拦截咪咕音乐的开屏/营销接口响应，把广告开关关掉、把广告位清空：
//  - /rule/engine/api/no-open-advert/   开屏广告总开关 → data.noAdvert = true
//  - key=launch_ad_pop                 启动广告弹窗 → data = "0"
//  - /bmw/marketing-popup/lists/       营销弹窗 → data = []
//  - /column/marketing/advertising/    营销广告位 → data = []
//  - /MIGUM3.0/strategy/popup/list/   策略弹窗 → data = []
//  - /member/api/rights/user/have/     客户端去广告权益 → no_ads 的 hasRights = true
// 注意：只改客户端本地判断的广告开关，不伪造会员身份；曲库、演唱会等
// 版权内容由服务端按账号真实会员态校验，不受影响。
// 改编自 TomCatXue/MyCookieCenter 的 MiguMusic.plugin v1.0.1（Loon 版）。
// v2 改动：所有出口都显式 $done({body}) 传回原 body 或改后 body。
// Surge 下 $done({}) 能透传，但 Loon 下会丢响应体，QX 下也不稳，统一显式传 body 才三端都认。
// v3 改动：按 Env 标准写法补平台判断（isLoon / isQX / isSurge），
//   响应体读取加了 $response 为空的保护；$done 出口统一走 done()，三端行为一致。
// v3.1 修复：done() 写成了调自己（死循环），改成 $done({body})。
// v3.2 修复：Loon 下 OPTIONS 预检请求会被脚本卡住（实测 35.97s 超时），
//   GET 正常（519ms）。脚本开头直接跳过 OPTIONS 请求，不做任何改写。

// ---- 平台判断（QxScript / Sub-Store 社区标准写法） ----
// 本脚本是纯响应重写，不发请求、不存数据、不弹通知；
// 平台判断用于统一 $done 出口：三端都显式传 {body}，Loon 下不丢响应体。
var isLoon = typeof $loon !== "undefined";
var isQX = typeof $task !== "undefined";
function done(body) { $done({ body: body }); }

(function main() {
  var body = (typeof $response !== "undefined" && $response && $response.body) ? $response.body : "";
  var url = (typeof $request !== "undefined" && $request && $request.url) ? $request.url : "";

  // v3.2：OPTIONS 是 CORS 预检请求，响应体为空。Loon 的脚本引擎在这种
  // 空响应上会卡住（实测 35.97s），直接放行，不做任何处理。
  var method = (typeof $request !== "undefined" && $request && $request.method) ? $request.method : "";
  if (method === "OPTIONS") {
    done(body);
    return;
  }

  var obj;
  try {
    obj = JSON.parse(body);
  } catch (e) {
    done(body);
    return;
  }
  if (!obj || typeof obj !== "object") {
    done(body);
    return;
  }

  var modified = false;

  // 1. 开屏广告总开关
  if (url.indexOf("/rule/engine/api/no-open-advert/") !== -1) {
    if (obj.data && typeof obj.data === "object") {
      obj.data.noAdvert = true;
      modified = true;
    }
  }

  // 2. 启动广告弹窗
  if (url.indexOf("key=launch_ad_pop") !== -1) {
    obj.data = "0";
    modified = true;
  }

  // 3. 营销弹窗 / 4. 营销广告位 / 5. 策略弹窗：全部清空
  if (url.indexOf("/bmw/marketing-popup/lists/") !== -1 ||
      url.indexOf("/column/marketing/advertising/") !== -1 ||
      url.indexOf("/MIGUM3.0/strategy/popup/list/") !== -1) {
    obj.data = [];
    modified = true;
  }

  // 6. 客户端去广告权益 no_ads
  if (url.indexOf("/member/api/rights/user/have/") !== -1) {
    var items = obj.data && obj.data.hasMemberRightsItems;
    if (Array.isArray(items)) {
      for (var i = 0; i < items.length; i++) {
        var item = items[i];
        if (item && typeof item === "object" && item.rightsAlias === "no_ads") {
          item.hasRights = true;
          modified = true;
        }
      }
    }
  }

  if (modified) {
    done(JSON.stringify(obj));
  } else {
    done(body);
  }
})();
