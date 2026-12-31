// A report's window: the whole report comes from its own page the first time the window opens. Without this script the window has a link to that page.
(function () {
  "use strict";
  if (!window.fetch || !window.DOMParser) return;
  var asked = {};   // address: the report on its way, or here

  function get(address) {
    if (!asked[address]) {
      asked[address] = fetch(address).then(function (reply) {
        if (!reply.ok) throw new Error("report");
        return reply.text();
      }).then(function (text) {
        var report = new DOMParser().parseFromString(text, "text/html").getElementById("report");
        if (!report) throw new Error("report");
        return report;
      });
      asked[address].catch(function () { delete asked[address]; });   // the next time the window opens it asks again
    }
    return asked[address];
  }
  function line(place, words, address) {
    var text = document.createElement("p");
    text.setAttribute("role", "status");
    text.textContent = words;
    if (address) {
      var link = document.createElement("a");
      link.href = address;
      link.target = "_blank";
      link.rel = "noopener";
      link.textContent = "Read it on its own page";
      text.appendChild(document.createTextNode(" "));
      text.appendChild(link);
    }
    while (place.firstChild) place.removeChild(place.firstChild);
    place.appendChild(text);
  }
  function fill(place) {
    var address = place.getAttribute("data-from");
    if (place.hasAttribute("data-here")) return;
    place.setAttribute("data-here", "");
    line(place, "Getting the report…");
    get(address).then(function (report) {
      while (place.firstChild) place.removeChild(place.firstChild);
      Array.prototype.forEach.call(report.children, function (piece) { place.appendChild(document.importNode(piece, true)); });
      place.closest("dialog").querySelector("[data-end]").hidden = false;
    }).catch(function () {
      place.removeAttribute("data-here");
      line(place, "The report did not come.", address);
    });
  }
  function look() { Array.prototype.forEach.call(document.querySelectorAll("dialog[open] [data-from]"), fill); }
  document.addEventListener("windows", look);
  look();   // a reload, or an address that names the window
})();
