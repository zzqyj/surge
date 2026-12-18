// 魔搭 ModelScope 每日登录领魔粒 · Surge 定时脚本（试验版）
// 原理：魔粒每日登录奖励是“登录后自动发放”，没有单独的领取按钮/接口。
// 本脚本每天用已保存的网页登录 Cookie 访问一次 modelscope.cn，模拟一次当日登录，
// 触发 200 魔粒（已绑阿里云再加 50）发放。是否生效取决于魔搭后端是否把这次
// 带 Cookie 的访问算作当日登录，需次日到“我的魔粒”页核对余额。
// Cookie 来源：modelscope-cookie-capture.js（打开魔搭网页时自动保存）。
// 注意：网页登录态会过期，Cookie 失效后脚本会通知，重新打开一次魔搭网页即可续上。

const CK_KEY = "modelscope_cookie";
const AT_KEY = "modelscope_auth_token";

function notify(title, subtitle, body) {
  $notification.post(title, subtitle || "", body || "");
}

(function main() {
  const cookie = $persistentStore.read(CK_KEY);
  const authToken = $persistentStore.read(AT_KEY);
  if (!cookie && !authToken) {
    notify("魔搭每日登录失败", "", "没有保存的登录凭据，请先在 Safari 里打开一次 modelscope.cn（已登录状态），让抓登录态的脚本保存一次。");
    return $done();
  }
  const headers = {
    "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
  };
  if (cookie) headers["Cookie"] = cookie;
  if (authToken) headers["Authorization"] = "Bearer " + authToken;
  $httpClient.get({
    url: "https://www.modelscope.cn/",
    headers: headers,
    timeout: 25
  }, function (error, response, data) {
    if (error) {
      notify("魔搭每日登录失败", "", "访问请求失败：" + error);
      return $done();
    }
    const status = response && response.status;
    if (status === 200) {
      notify("魔搭每日登录已执行", "已用保存的登录态访问魔搭", "是否到账 200 魔粒请明天到“我的魔粒”页核对；若没到账，说明这次访问没被算作登录。");
    } else if (status === 401 || status === 403) {
      notify("魔搭每日登录失败", "", "登录态已过期（HTTP " + status + "），请在 Safari 里重新打开一次 modelscope.cn 登录后，抓 Cookie 的脚本会自动更新。");
    } else {
      notify("魔搭每日登录结果未知", "", "返回 HTTP " + status + "，请明天到“我的魔粒”页核对是否到账。");
    }
    $done();
  });
})();
