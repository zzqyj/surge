// QX script-echo-response: Spotify gabo + ads endpoints (Surge Map Local equivalent).
// gabo-receiver-service -> empty 200; ads/vN/ads -> {"pod":{}}.
(function () {
  var url = ($request && $request.url) || "";
  if (/\/gabo-receiver-service/.test(url)) {
    $done({ status: "HTTP/1.1 200 OK", headers: { "Cache-Control": "no-cache", "Content-Length": "0" }, body: "" });
  } else if (/\/ads\/v\d+\/ads/.test(url)) {
    $done({ status: "HTTP/1.1 200 OK", headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }, body: '{"pod":{}}' });
  } else {
    $done({});
  }
})();
