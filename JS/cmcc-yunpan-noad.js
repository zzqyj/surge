// 中国移动云盘 GMP 弹窗拦截
// 把弹窗规则接口的返回改为空列表，应用内活动弹窗不再弹出
// Env 跨平台标准 (Surge / Loon / QX)
const isLoon = typeof $loon !== "undefined";
const isQX = typeof $task !== "undefined";

let body = {};
try {
  body = JSON.parse($response.body || "{}");
} catch (e) {
  body = {};
}
body.code = 0;
body.data = { rule_context: [], rule_list: [] };
$done({ body: JSON.stringify(body) });
