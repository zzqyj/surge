// 咪咕音乐 iOS App · 去开屏广告 · Surge 响应脚本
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

(function main() {
  if (typeof $response === "undefined" || !$response.body) {
    $done({});
    return;
  }

  const url = (typeof $request !== "undefined" && $request.url) ? $request.url : "";

  let obj;
  try {
    obj = JSON.parse($response.body);
  } catch (e) {
    $done({});
    return;
  }
  if (!obj || typeof obj !== "object") {
    $done({});
    return;
  }

  let modified = false;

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
    const items = obj.data && obj.data.hasMemberRightsItems;
    if (Array.isArray(items)) {
      for (const item of items) {
        if (item && typeof item === "object" && item.rightsAlias === "no_ads") {
          item.hasRights = true;
          modified = true;
        }
      }
    }
  }

  if (modified) {
    $done({ body: JSON.stringify(obj) });
  } else {
    $done({});
  }
})();
