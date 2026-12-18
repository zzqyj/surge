// 魔搭 ModelScope 登录态抓取 · Surge 脚本
// 在 Safari 里打开 modelscope.cn（已登录状态）时，自动把登录凭据保存到 Surge，
// 供 modelscope-daily-login.js 每天定时访问领魔粒使用。
// 魔搭网页登录后，请求里一般带 Cookie；部分接口请求带 Authorization: Bearer 令牌，
// 两者都抓，哪个有存哪个。只保存凭据，不读取密码；凭据失效时重新打开一次网页即可自动更新。

const CK_KEY = "modelscope_cookie";
const AT_KEY = "modelscope_auth_token";

(function main() {
  const headers = ($request && $request.headers) || {};
  let saved = false;

  const cookie = headers["Cookie"] || headers["cookie"];
  if (cookie && $persistentStore.read(CK_KEY) !== cookie) {
    $persistentStore.write(cookie, CK_KEY);
    saved = true;
  }

  const auth = headers["Authorization"] || headers["authorization"] || "";
  if (auth.indexOf("Bearer ") === 0) {
    const at = auth.slice(7);
    if (at && $persistentStore.read(AT_KEY) !== at) {
      $persistentStore.write(at, AT_KEY);
      saved = true;
    }
  }

  if (saved) {
    $notification.post("魔搭登录态已保存", "", "每日领魔粒的脚本可以用这个登录态自动访问了。");
  }
  $done();
})();
