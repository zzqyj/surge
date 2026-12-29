// 2bulu: remove 两步路商城 (id 723) from getAppUserModule response.
// The bottom "装备" tab opens the same mall mini-program (gh_7e9665f3dee8).
// Testing whether removing the mall entry also hides the bottom tab.
try {
  var obj = JSON.parse($response.body);
  if (obj && obj.data && Array.isArray(obj.data)) {
    for (var i = 0; i < obj.data.length; i++) {
      var mod = obj.data[i];
      if (mod && Array.isArray(mod.items)) {
        mod.items = mod.items.filter(function(item) {
          return !item || item.id !== 723;
        });
      }
    }
  }
  $done({body: JSON.stringify(obj)});
} catch (e) {
  $done({});
}
