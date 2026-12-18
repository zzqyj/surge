// 咪咕视频开屏广告：把 ggx 广告服务器的请求结果改写成服务器自己的“无广告”失败响应，
// 让广告 SDK 认为本次无广告可投，直接跳过开屏，不再显示 5 秒倒计时空白页。
// 服务器真实返回的无广告响应（rc 70204）见 2026-12-19 抓包：
// {"rc":70204,"info_en":"fail","info_cn":"广告请求失败","adtype":"redirect", ...}
const FAIL = '{"rc":70204,"info_en":"fail","info_cn":"广告请求失败","adtype":"redirect","mat":"content","ma":"","ma_enc":"base64","dur":30,"close_icon":"","sessionid":"","impr_url":[],"click_url":[],"down_url":[],"inst_downstart_url":[],"inst_downsucc_url":[],"inst_installsucc_url":[],"css_url":[],"js_url":[],"platform_id":"","package_name":"","need_send":""}';

$done({body: FAIL});
