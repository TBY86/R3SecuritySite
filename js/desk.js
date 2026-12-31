// Tom's desk for comments. The key goes to the server once; after that a cookie that no script can read keeps the way open for twelve hours.
(function () {
  "use strict";
  var door = document.querySelector("[data-door]"), desk = document.querySelector("[data-desk]"), said = document.querySelector("[data-said]");
  var form = door.querySelector("form"), busy = false, first = true;
  var WHY = {
    key: "That is not the key.", "in": "Your visit has ended. Open the desk again.", off: "The desk is not set up yet: its two secrets are missing at Netlify.",
    gone: "That comment is no longer there.", parent: "The comment it replies to has been removed, so it can only be removed.", text: "Write something, up to 2,000 characters."
  };

  function make(tag, className, text) {
    var item = document.createElement(tag);
    if (className) item.className = className;
    if (text) item.textContent = text;
    return item;
  }
  function say(words) { said.textContent = words; }
  function ask(sent, done) {
    if (busy) return;
    busy = true;
    say("");
    return fetch("/api/blog/desk", { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sent) }).then(function (reply) {
      return reply.json().then(function (body) {
        if (!reply.ok) throw { status: reply.status, state: body.state };
        return body;
      });
    }).then(function (body) {
      if (body.state === "in") {   // no key yet, or the visit has ended
        out();
        if (!first) say(WHY["in"]);
        return;
      }
      if (body.waiting) show(body);
      if (done) done();
    }, function (problem) {
      if (problem.state === "in") out();
      say(problem.status === 429 ? "Too many tries. Wait fifteen minutes." : WHY[problem.state] || "That did not go through. Please try again.");
    }).then(function () { busy = false; first = false; });
  }
  function out() { door.hidden = false; desk.hidden = true; }

  function button(words, className, press) {
    var item = make("button", className, words);
    item.type = "button";
    item.addEventListener("click", press);
    return item;
  }
  function row(comment, waits) {
    var item = make("li", "comment"), head = make("p", "comment-head"), actions = make("p", "actions"), link = make("a", "", comment.title);
    head.appendChild(make("b", "", comment.name));
    if (comment.author) head.appendChild(make("span", "author", "Author"));
    if (comment.email) head.appendChild(make("span", "small muted", comment.email));
    head.appendChild(make("span", "small muted", new Date(comment.at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })));
    item.appendChild(head);
    var on = make("p", "small", "On: ");
    link.href = "/blog/" + comment.entry + ".html#comments";
    on.appendChild(link);
    if (waits && comment.parent) on.appendChild(document.createTextNode(comment.to ? ". A reply to " + comment.to + "." : ". A reply to a comment that was removed."));
    item.appendChild(on);
    item.appendChild(make("p", "comment-text", comment.text));
    if (waits) actions.appendChild(button("Approve", "btn btn-ink", function () { ask({ "do": "approve", id: comment.id }, function () { say("Approved. It is on the page."); }); }));
    else if (!comment.parent) actions.appendChild(button("Answer", "btn btn-line", function () {
      if (item.querySelector("textarea")) return item.querySelector("textarea").focus();
      var box = make("div"), field = make("textarea"), id = "answer-" + comment.id, label = make("label", "", "Your answer to " + comment.name);
      field.id = label.htmlFor = id;
      field.maxLength = 2000;
      box.appendChild(label);
      box.appendChild(field);
      box.appendChild(button("Put it on the page", "btn btn-ink", function () { ask({ "do": "reply", id: comment.id, text: field.value }, function () { say("Your answer is on the page."); }); }));
      item.appendChild(box);
      field.focus();
    }));
    var sure = false, away = button("Remove", "btn btn-line", function () {
      if (!sure) { sure = true; away.textContent = comment.parent || waits ? "Remove for good?" : "Remove it and its replies?"; return; }
      ask({ "do": "remove", id: comment.id }, function () { say("Removed."); });
    });
    actions.appendChild(away);
    item.appendChild(actions);
    return item;
  }
  function show(body) {
    [["waiting", true], ["shown", false]].forEach(function (pair) {
      var list = desk.querySelector('[data-rows="' + pair[0] + '"]'), none = desk.querySelector('[data-none="' + pair[0] + '"]');
      list.textContent = "";
      body[pair[0]].forEach(function (comment) { list.appendChild(row(comment, pair[1])); });
      none.hidden = body[pair[0]].length > 0;
    });
    door.hidden = true;
    desk.hidden = false;
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    ask({ "do": "in", key: form.elements.key.value }, function () { form.reset(); desk.querySelector("h2").focus(); });
  });
  desk.querySelector("[data-again]").addEventListener("click", function () { ask({ "do": "list" }, function () { say("Up to date."); }); });
  desk.querySelector("[data-out]").addEventListener("click", function () { ask({ "do": "out" }, out); });
  ask({ "do": "list" });
})();
