// 魔搭 ModelScope 登录 Cookie 抓取 · Surge 脚本
// 在 Safari 里打开 modelscope.cn（已登录状态）时，自动把请求的 Cookie 保存到 Surge，
// 供 modelscope-daily-login.js 每天定时访问领魔粒使用。
// 只保存 Cookie，不读取密码；Cookie 失效时重新打开一次网页即可自动更新。

const CK_KEY = "modelscope_cookie";

(function main() {
  const cookie = $request.headers["Cookie"] || $request.headers["cookie"];
  if (!cookie) return $done();
  const old = $persistentStore.read(CK_KEY);
  if (old !== cookie) {
    $persistentStore.write(cookie, CK_KEY);
    $notification.post("魔搭登录态已保存", "", "每日领魔粒的脚本可以用这个登录态自动访问了。");
  }
  $done();
})();
