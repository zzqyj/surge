// 两步路去广告
// 拦截 helper.2bulu.com/adConfig/get，改写广告配置
// 关闭开屏广告、插屏弹窗广告、首页图标广告
// QX script-response-body

let obj = JSON.parse($response.body);
try {
  if (obj && obj.data) {
    const d = obj.data;
    // 关闭开屏广告
    if (d.splashAd) d.splashAd.on = false;
    // 关闭插屏 / 弹窗广告
    if (d.interstitialAd) d.interstitialAd.on = false;
    // 关闭免费用户广告、首页图标广告
    d.freeAdEnabled = false;
    d.homeIconAdEnabled = false;
  }
} catch (e) {}
$done({body: JSON.stringify(obj)});
