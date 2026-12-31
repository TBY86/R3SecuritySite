// The blog: the two reactions and the comments under an entry, and the two lists on the front page.
// All of it stays hidden until the server has answered. Without this script, or without the server, the pages are complete.
(function () {
  "use strict";

  // Most recent, three at a time. The first three stand in the page; the buttons come with this script.
  var recent = document.querySelector("[data-threes]"), sets = recent ? recent.querySelectorAll("[data-three]") : [];
  if (sets.length > 1) {
    var older = recent.querySelector("[data-older]"), newer = recent.querySelector("[data-newer]"), at = 0;
    var turn = function (step) {
      sets[at].hidden = true;
      at += step;
      sets[at].hidden = false;
      older.hidden = at === sets.length - 1;
      newer.hidden = at === 0;
      if (step) sets[at].querySelector("a").focus();
    };
    older.addEventListener("click", function () { turn(1); });
    newer.addEventListener("click", function () { turn(-1); });
    turn(0);
  }

  var ways = window.r3Reactions;
  if (!ways || !window.fetch) return;
  var calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  var LATE = "That did not go through. Please try again in a moment.", OFTEN = "That was a lot in a short time. Please try again in a while.";

  function make(tag, className, text) {
    var item = document.createElement(tag);
    if (className) item.className = className;
    if (text) item.textContent = text;
    return item;
  }
  function ask(what, sent) {
    var stop = window.AbortController ? new AbortController() : null;
    var late = stop && setTimeout(function () { stop.abort(); }, 15000);
    return fetch("/api/blog/" + what, {
      method: sent ? "POST" : "GET", credentials: "same-origin", cache: "no-store", signal: stop ? stop.signal : undefined,
      headers: sent ? { "Content-Type": "application/json" } : {}, body: sent ? JSON.stringify(sent) : undefined
    }).then(function (reply) {
      return reply.json().then(function (body) {
        if (reply.ok) return body;
        throw { status: reply.status, state: body.state };
      });
    }).finally(function () { clearTimeout(late); });
  }
  function number(count, way) { return count ? count + " " + (count === 1 ? way.one : way.many) : ""; }

  // The two buttons ------------------------------------------------------------------------------------------------------
  function reactions(box, entry, votes) {
    var card = make("div", "react-card"), words = make("div"), row = make("div", "react-row"), said = make("p", "said");
    var picture = make("img"), buttons = {}, busy = false;
    picture.src = "/img/gap.svg";
    picture.alt = "";
    picture.width = 88;
    picture.height = 80;
    words.setAttribute("data-glitch", "");
    words.className = "react-name";
    words.appendChild(picture);
    words.appendChild(make("h2", "", box.getAttribute("data-title")));
    said.setAttribute("role", "status");
    function draw() {
      ["up", "down"].forEach(function (key) {
        var on = votes.mine === key, parts = buttons[key];
        parts.button.setAttribute("aria-pressed", String(on));
        parts.count.textContent = number(votes[key], ways[key]);
      });
    }
    ["up", "down"].forEach(function (key) {
      var way = ways[key], button = make("button", "react"), text = make("span", "react-words"), count = make("small");
      button.type = "button";
      button.innerHTML = way.drawing;   // from js/reactions.js, never from a visitor
      text.appendChild(make("b", "", way.press));
      text.appendChild(count);
      button.appendChild(text);
      buttons[key] = { button: button, count: count };
      button.addEventListener("click", function () {
        if (busy) return;
        busy = true;
        var choice = votes.mine === key ? "none" : key;
        if (choice === key) way.play(button, calm.matches);
        said.textContent = "";
        ask("vote", { entry: entry, choice: choice }).then(function (reply) {
          votes = reply.votes;
          draw();
          said.textContent = choice === "none" ? "Taken back." : way.pressed + "." + (votes[key] ? " " + number(votes[key], way) + "." : " Thank you.");
        }, function (problem) { said.textContent = problem.status === 429 ? OFTEN : LATE; }).then(function () { busy = false; });
      });
      row.appendChild(button);
    });
    draw();
    card.appendChild(words);
    card.appendChild(row);
    card.appendChild(said);
    box.appendChild(card);
    box.setAttribute("aria-label", "What did you think of it?");
    box.hidden = false;
  }

  // Comments -------------------------------------------------------------------------------------------------------------
  function comments(section, entry, list) {
    var form = section.querySelector("[data-comment-form]"), rows = section.querySelector("[data-list]"), said = form.querySelector("[data-said]");
    var answering = form.querySelector("[data-answering]"), send = form.querySelector("button[type=submit]"), text = form.elements.comment;
    var parent = "", busy = false;
    // Everything a visitor wrote goes in as text, so nothing in it can act.
    function one(comment, above) {
      var item = make("li", "comment"), head = make("p", "comment-head"), time = make("time", "small muted");
      var day = new Date(comment.at);
      head.appendChild(make("b", "", comment.name));
      if (comment.author) head.appendChild(make("span", "author", "Author"));
      time.dateTime = day.toISOString();
      time.textContent = day.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "America/Detroit" });
      head.appendChild(time);
      item.appendChild(head);
      item.appendChild(make("p", "comment-text", comment.text));
      if (!above) {
        var reply = make("button", "link", "Reply");
        reply.type = "button";
        reply.setAttribute("aria-label", "Reply to " + comment.name);
        reply.addEventListener("click", function () { answer(comment, reply); });
        item.appendChild(reply);
        if (comment.replies.length) {
          var under = make("ol", "comments");
          comment.replies.forEach(function (other) { under.appendChild(one(other, comment)); });
          item.appendChild(under);
        }
      }
      return item;
    }
    var from = null;
    function answer(comment, button) {
      parent = comment ? comment.id : "";
      answering.hidden = !comment;
      answering.querySelector("span").textContent = comment ? "Your reply to " + comment.name + "." : "";
      if (comment) { from = button; text.focus(); } else if (from) { from.focus(); from = null; }
    }
    answering.querySelector("button").addEventListener("click", function () { answer(null); });
    section.querySelector("[data-none]").hidden = list.length > 0;
    list.forEach(function (comment) { rows.appendChild(one(comment)); });

    form.addEventListener("submit", function (event) {
      if (event.defaultPrevented) return;   // js/site.js found something to correct
      event.preventDefault();
      if (busy) return;
      busy = true;
      send.setAttribute("aria-disabled", "true");
      said.textContent = "Sending.";
      ask("comment", { entry: entry, parent: parent, name: form.elements.name.value, email: form.elements.email.value, text: text.value, trap: form.elements["leave-empty"].value }).then(function () {
        text.value = "";
        parent = "";
        from = null;
        answering.hidden = true;
        said.textContent = "Thank you. I have it, and it shows here once I have read it.";
      }, function (problem) {
        said.textContent = problem.status === 429 ? OFTEN
          : problem.state === "gone" ? "The comment you are replying to is no longer here."
          : problem.state === "email" ? "Enter a full email address, like sam@example.com."
          : problem.state === "text" ? "A comment can have up to 2,000 characters."
          : problem.state === "full" ? "Many comments are waiting for me. Please try again tomorrow." : LATE;
      }).then(function () { busy = false; send.removeAttribute("aria-disabled"); });
    });
    section.hidden = false;
  }

  // The front page -------------------------------------------------------------------------------------------------------
  function ranks(section, lists) {
    var place = section.querySelector(".wrap");
    ["up", "down"].forEach(function (key) {
      if (!lists[key].length) return;
      var part = make("div", "box rank-box rank-" + key), head = make("div", "rank-head"), rows = make("ol", "ranks");
      head.innerHTML = ways[key].drawing;   // from js/reactions.js
      head.appendChild(make("h2", "", ways[key].most));
      part.appendChild(head);
      lists[key].forEach(function (entry, place) {
        var row = make("li"), link = make("a", "", entry.title), mark = make("span", "rank-place", String(place + 1));
        mark.setAttribute("aria-hidden", "true");   // the list itself says the place
        link.href = entry.href;
        var name = "entry-" + entry.href.replace(/^.*\/|\.html$/g, "");
        if (document.getElementById(name)) link.setAttribute("data-window", name);
        else { link.target = "_blank"; link.rel = "noopener"; }   // an older entry: its window is not on this page
        row.appendChild(mark);
        row.appendChild(link);
        row.appendChild(make("span", "ranks-count", number(entry.count, ways[key])));
        rows.appendChild(row);
      });
      part.appendChild(rows);
      place.appendChild(part);
      section.hidden = false;
    });
  }

  var box = document.querySelector("[data-reactions]"), talk = document.querySelector("[data-comments]"), front = document.querySelector("[data-ranks]");
  function quiet() {}   // no server: the page stays as it is
  if (box && talk) {
    var entry = box.getAttribute("data-reactions");
    ask("entry?entry=" + encodeURIComponent(entry)).then(function (reply) {
      reactions(box, entry, reply.votes);
      comments(talk, entry, reply.comments);
      if (location.hash === "#comments") talk.scrollIntoView();
    }).catch(quiet);
  }
  if (front) ask("ranks").then(function (reply) { ranks(front, reply); }).catch(quiet);
})();
