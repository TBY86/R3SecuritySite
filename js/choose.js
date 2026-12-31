// "You choose what runs by itself": each row of <ul data-runs> gets a switch with two sides, and data-look names the window with what waits for an OK.
// In that window a visitor changes one thing, then OKs it. The names and amounts are read from the table there; the words are here.
// A change is always one the office app can do: leave one waiting, skip one, or move a job to another day of its week.
// Without this script both lines of a row are on show, and the tables are read at the end of the page.
(function () {
  "use strict";
  var list = document.querySelector("[data-runs]");
  if (!list || !window.HTMLDialogElement) return;
  var calm = window.matchMedia("(prefers-reduced-motion: reduce)");

  // For each window: the change, and what is said before and after it. Two texts in a list are "nothing changed" and "changed".
  // row: the line of the table that the change is about. from, to: the days a stop moves between. Lines count from 0.
  var jobs = {
    "look-orders": {
      row: 2, mark: "Waiting", change: "Hold Omar\u2019s for a call", ok: ["OK all 3", "OK the other 2"], changed: "Omar\u2019s order waits.",
      said: ["Done. 3 orders are set up: customer, price and visits.", "Done. 2 orders are set up: customer, price and visits. Omar\u2019s is waiting for you."]
    },
    "look-jobs": {
      from: 1, to: 2, change: "Move one stop from Tuesday to Wednesday", ok: ["OK", "OK"], changed: "One stop moved. Tuesday 6, Wednesday 6.",
      said: ["Sent to your crew. 18 stops.", "Sent to your crew. 18 stops, 6 a day."]
    },
    "look-done": {
      row: 1, mark: "Waiting", change: "Hold Nora\u2019s until I\u2019ve seen the pictures", ok: ["OK both", "OK Jamie\u2019s"], changed: "Nora\u2019s deep clean waits.",
      said: ["Added to their invoices: Jamie $90.00, Nora $210.00.", "Added to Jamie\u2019s invoice: $90.00. Nora\u2019s deep clean is waiting for you."]
    },
    "look-invoices": {
      row: 1, mark: "Waiting", change: "Hold Nora\u2019s, I want to talk to her first", ok: ["OK all 3", "OK the other 2"], changed: "Nora\u2019s invoice waits. The other two come to $185.00.",
      total: ["All three", "The other two"],
      said: ["3 invoices are numbered and totaled: $490.00.", "2 invoices are numbered and totaled: $185.00. Nora\u2019s is waiting for you."]
    },
    "look-emails": {
      row: 0, mark: "Skipped", change: "Don\u2019t send Jamie\u2019s, I already called her", ok: ["OK both", "OK Nora\u2019s"], changed: "Jamie\u2019s email is skipped.",
      said: ["2 emails sent.", "1 email sent. Jamie\u2019s was not."]
    }
  };

  function make(tag, className, text) {
    var item = document.createElement(tag);
    if (className) item.className = className;
    if (text) item.textContent = text;
    if (tag === "button") item.type = "button";
    return item;
  }
  function cents(text) { return Math.round(Number(text.replace(/[^0-9.]/g, "")) * 100); }

  // The window of one switch. okayed(text) is called with what happened.
  function simulate(look, job, okayed) {
    var table = look.querySelector("table"), rows = Array.prototype.slice.call(table.tBodies[0].rows);
    var name = look.querySelector("h2"), listName = make("p", "list-name", name.textContent);
    var ask = make("div", "ask"), answer = make("div", "answer"), buttons = make("div", "ask-buttons");
    var change = make("button", "btn btn-line"), ok = make("button", "btn btn-ink"), again = make("button", "btn btn-line", "Try it again");
    var result = make("p", "result"), status = make("p", "hidden-text");
    var first = rows.map(function (row) { return row.lastElementChild.textContent; });   // the last column as it was
    var foot = table.tFoot && table.tFoot.rows[0], changed = false;

    function draw() {
      rows.forEach(function (row, index) {
        var cell = row.lastElementChild;
        if (job.mark) {
          cell.textContent = changed && index === job.row ? job.mark : first[index];
          row.classList.toggle("held", changed && index === job.row);
          return;
        }
        var stops = parseInt(first[index], 10) + (changed ? (index === job.to) - (index === job.from) : 0), marks = row.querySelector(".stops");
        cell.textContent = stops + " stops";
        marks.textContent = "";
        for (var n = 1; n <= stops; n++) marks.appendChild(make("i", changed && index === job.to && n === stops ? "moved" : ""));
      });
      if (job.total) {
        var sum = first.reduce(function (so, text, index) { return so + (changed && index === job.row ? 0 : cents(text)); }, 0);
        foot.firstElementChild.textContent = job.total[+changed];
        foot.lastElementChild.textContent = "$" + (sum / 100).toFixed(2);
      }
      change.textContent = changed ? "Put it back" : job.change;
      ok.textContent = job.ok[+changed];
    }
    function start() {
      changed = false;
      status.textContent = "";
      name.textContent = "Change one thing, then OK it";
      ask.hidden = false;
      answer.hidden = true;
      draw();
    }
    function lastStop() { return rows[changed ? job.to : job.from].querySelector(".stops").lastElementChild; }

    change.addEventListener("click", function () {
      var from = job.mark ? null : lastStop().getBoundingClientRect();
      changed = !changed;
      draw();
      status.textContent = changed ? job.changed : "Put back as it was.";
      if (!from || calm.matches) return;
      var stop = lastStop(), to = stop.getBoundingClientRect();   // the stop slides to its new day
      stop.animate([{ transform: "translate(" + (from.left - to.left) + "px," + (from.top - to.top) + "px)" }, { transform: "none" }], { duration: 450, easing: "ease-in-out" });
    });
    ok.addEventListener("click", function () {
      result.textContent = job.said[+changed];
      name.textContent = "You OK\u2019d it";
      ask.hidden = true;
      answer.hidden = false;
      okayed(job.said[+changed]);
      result.focus();
    });
    again.addEventListener("click", function () { start(); change.focus(); });
    look.addEventListener("close", start);   // ready for the next time

    if (!job.mark) rows.forEach(function (row) {
      var marks = make("span", "stops");
      marks.setAttribute("aria-hidden", "true");
      row.firstElementChild.appendChild(marks);
    });
    result.tabIndex = -1;
    status.setAttribute("role", "status");
    buttons.appendChild(change);
    buttons.appendChild(ok);
    [listName, table, buttons].forEach(function (part) { ask.appendChild(part); });
    [result, make("p", "lead", "That\u2019s the whole job: look, change what you want, OK."), again].forEach(function (part) { answer.appendChild(part); });
    [ask, answer, status].forEach(function (part) { look.querySelector(".window-body").appendChild(part); });
    start();
  }

  Array.prototype.forEach.call(list.children, function (row) {
    var look = document.getElementById(row.getAttribute("data-look")), words = row.querySelector(".run-ask").parentNode;
    var box = make("div", "switch"), auto = make("button", "", "Automatic"), ask = make("button", "", "Ask me first");
    var done = make("p", "run-done"), said = make("span"), again = make("a", "", "Try it again");

    function set(mode) {
      row.setAttribute("data-mode", mode);
      row.classList.remove("okayed");
      auto.setAttribute("aria-pressed", String(mode === "auto"));
      ask.setAttribute("aria-pressed", String(mode === "ask"));
    }
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", row.querySelector("h3").textContent);
    box.appendChild(auto);
    box.appendChild(ask);
    row.appendChild(box);
    again.href = "#" + look.id;   // js/site.js opens the window
    done.appendChild(said);
    done.appendChild(again);
    words.appendChild(done);
    words.setAttribute("role", "status");
    simulate(look, jobs[look.id], function (text) {
      said.textContent = text + " ";
      row.classList.add("okayed");
    });
    // The link that opened the window can be gone after an OK, so the keyboard goes to the switch.
    look.addEventListener("close", function () { if (!row.contains(document.activeElement)) ask.focus(); });

    auto.addEventListener("click", function () { set("auto"); });
    ask.addEventListener("click", function () { set("ask"); });
    set(row.getAttribute("data-mode"));
  });
  list.classList.add("on");
})();
