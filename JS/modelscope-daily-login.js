// 魔搭 ModelScope 每日登录领魔粒 · Surge 定时脚本（试验版）
// 每天 00:05 运行：先查一次魔粒余额，再用已保存的网页登录态访问一次 modelscope.cn
// （模拟当日登录，触发 200 魔粒发放，已绑阿里云再加 50），最后再查一次余额，
// 用两次余额的差值判断今天的奖励有没有到账，并在通知里显示剩余魔粒。
// 余额接口：GET https://www.modelscope.cn/openapi/v1/magicubes/balance
// 登录态来源：modelscope-cookie-capture.js（打开魔搭网页时自动保存）。
// 注意：是否到账取决于魔搭后端是否把这次带凭据的访问算作当日登录；
// 若连续几天余额都没变，说明这条路行不通，只能每天自己打开一次网页。

const CK_KEY = "modelscope_cookie";
const AT_KEY = "modelscope_auth_token";
const BAL_URL = "https://www.modelscope.cn/openapi/v1/magicubes/balance";

function notify(title, subtitle, body) {
  $notification.post(title, subtitle || "", body || "");
}

function headers() {
  const h = {
    "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    "Accept": "application/json"
  };
  const cookie = $persistentStore.read(CK_KEY);
  const at = $persistentStore.read(AT_KEY);
  if (cookie) h["Cookie"] = cookie;
  if (at) h["Authorization"] = "Bearer " + at;
  return h;
}

function getJson(url, cb) {
  $httpClient.get({ url: url, headers: headers(), timeout: 25 }, function (error, response, data) {
    if (error) return cb(error, null);
    let j = null;
    try { j = JSON.parse(data); } catch (e) { return cb(new Error("返回不是 JSON"), null); }
    cb(null, { status: response && response.status, json: j });
  });
}

// 读可用余额（available_balance），失败返回 null
function getBalance(cb) {
  getJson(BAL_URL, function (err, res) {
    if (err) return cb(null);
    const d = res && res.json && res.json.data;
    if (d && d.available_balance != null) return cb(Number(d.available_balance));
    cb(null);
  });
}

(function main() {
  const cookie = $persistentStore.read(CK_KEY);
  const at = $persistentStore.read(AT_KEY);
  if (!cookie && !at) {
    notify("魔搭签到失败", "没有登录凭据", "请打开一次魔搭网页");
    return $done();
  }

  getBalance(function (before) {
    // 模拟当日登录：访问一次魔搭首页
    $httpClient.get({ url: "https://www.modelscope.cn/", headers: headers(), timeout: 25 }, function (error, response) {
      if (error) {
        notify("魔搭签到失败", "访问失败", before != null ? "剩余魔粒 " + before : "");
        return $done();
      }
      const status = response && response.status;
      if (status === 401 || status === 403) {
        notify("魔搭签到失败", "登录态已过期", "请重新打开魔搭网页");
        return $done();
      }
      // 再查一次余额，用差值判断奖励到没到账
      getBalance(function (after) {
        if (before != null && after != null) {
          const diff = Math.round((after - before) * 100) / 100;
          if (diff > 0) {
            notify("魔搭签到成功", "+" + diff + " 魔粒", "剩余魔粒 " + after);
          } else {
            notify("魔搭签到", "余额没变", "剩余魔粒 " + after);
          }
        } else if (after != null) {
          notify("魔搭签到", "", "剩余魔粒 " + after);
        } else {
          notify("魔搭签到", "", "余额未读到");
        }
        $done();
      });
    });
  });
})();
