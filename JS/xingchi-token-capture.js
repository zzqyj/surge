// 星驰 token 自动保存 · Loon/Surge 响应脚本 v2.1
// 改动：不再只盯登录接口，星驰的任何 API 响应/请求都会过一遍，
// 只要里面出现 rt_ 开头的 refresh_token 或请求头里的 access_token，就存进 Loon/Surge。
// 适用场景：你本来就已经登录了星驰，登录接口不会再被调用，旧版就抓不到 token。
// 需要对 xingchiapi.com 和 api.xingchiapi.com 开 MITM（模块/插件里已写好）。
// v2.1 修复：Loon 下 $done() 不带 body 会丢响应体导致登录失败，必须显式 $done({body}) 把原 body 传回去。

(function () {
  const RT_KEY = "xingchi_refresh_token";
  const AT_KEY = "xingchi_access_token";
  const body = ($response && $response.body) || "";

  // 递归找 JSON 里所有 rt_ 开头的字符串
  function findRt(obj) {
    if (typeof obj === "string") return obj.indexOf("rt_") === 0 ? obj : null;
    if (obj && typeof obj === "object") {
      for (const k in obj) {
        const v = findRt(obj[k]);
        if (v) return v;
      }
    }
    return null;
  }

  // 1. 响应体里找 refresh_token（登录、刷新接口的返回里有）
  try {
    const j = JSON.parse(body);
    const rt = findRt(j);
    if (rt) {
      const old = $persistentStore.read(RT_KEY);
      if (old !== rt) {
        $persistentStore.write(rt, RT_KEY);
        $notification.post("星驰 token 已保存", "", "以后每天 0 点自动签到，不用再手动取 token 了");
      }
    }
  } catch (e) {}

  // 2. 请求头里找 access_token（打开仪表盘、签到等任何 API 请求都带它）
  try {
    const headers = ($request && $request.headers) || {};
    const auth = headers["Authorization"] || headers["authorization"] || "";
    if (auth.indexOf("Bearer ") === 0) {
      const at = auth.slice(7);
      if (at && $persistentStore.read(AT_KEY) !== at) {
        $persistentStore.write(at, AT_KEY);
        // 只抓到临时 access_token、还没拿到长期 refresh_token 时也通知一声，
        // 这样你能确认脚本在工作；重新登录一次就能拿到长期 token
        if (!$persistentStore.read(RT_KEY)) {
          $notification.post("星驰 token 已保存", "已抓到临时 access_token", "可先签到一次；重新登录一次星驰可拿到长期 refresh_token");
        }
      }
    }
  } catch (e) {}

  // 必须显式把原 body 传回去，否则 Loon 会丢响应体，登录拿不到返回就失败
  $done({body: body});
})();
