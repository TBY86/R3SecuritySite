// Add-ons: a link such as /get-started.html?add-on=Just-in-Time%20access picks that add-on in the form's list, on the page and in a window.
// The name in the link is the name in the list. Without this file the visitor picks it.
(function () {
  "use strict";
  var list = document.getElementById("add-ons");
  if (!list) return;
  function pick(search) {
    var wanted = new URLSearchParams(search).get("add-on");
    var option = Array.prototype.find.call(list.options, function (item) { return item.value && item.value === wanted; });
    if (!option) return;
    option.selected = true;
    list.dispatchEvent(new Event("change", { bubbles: true }));   // the quote form keeps it with the other answers
  }
  pick(location.search);
  // The address lets go of it, so that after a reload the visitor's own choice counts.
  var address = new URL(location.href);
  if (address.searchParams.has("add-on")) {
    address.searchParams.delete("add-on");
    history.replaceState(history.state, "", address);
  }
  document.addEventListener("windows", function (event) {
    if (event.detail.link && (event.detail.target.closest("dialog") || event.detail.target).contains(list)) pick(event.detail.link.search);
  });
})();
