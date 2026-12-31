// Home: the drawing at the top plays once, when it is in sight.
(function () {
  "use strict";
  var floors = document.querySelector("[data-floors]");
  if (!floors) return;
  if (!window.IntersectionObserver) { floors.classList.add("seen"); return; }
  var watch = new IntersectionObserver(function (seen) {
    if (!seen[0].isIntersecting) return;
    watch.disconnect();
    floors.classList.add("seen");
  }, { threshold: 0.4 });
  watch.observe(floors);
})();

// "You and I sign": Start does nothing until both names are there. An example on this page only; nothing is kept or sent.
(function () {
  "use strict";
  var box = document.querySelector("[data-sign]"), steps = document.querySelector("[data-steps]");
  if (!box || !steps) return;
  var names = Array.prototype.slice.call(box.querySelectorAll(".sign-names button")), start = box.querySelector("[data-start]"), says = box.querySelector("[role=status]");
  function open() { return names.filter(function (name) { return name.getAttribute("aria-pressed") !== "true"; }).length; }
  box.hidden = false;
  steps.classList.add("waiting");
  names.forEach(function (name) {
    name.addEventListener("click", function () {
      name.setAttribute("aria-pressed", String(name.getAttribute("aria-pressed") !== "true"));
      if (!open()) box.classList.remove("asked");
      start.setAttribute("aria-disabled", String(open() > 0));
      steps.classList.add("waiting");
      says.textContent = "";
    });
  });
  start.addEventListener("click", function () {
    if (open()) {
      box.classList.add("asked");
      says.textContent = open() === 2 ? "Two names are missing." : "One name is missing.";
      return;
    }
    steps.classList.remove("waiting");
    says.textContent = "Now I can start.";
  });
})();

// Three gaps to close. A press opens a terminal for a moment: a tool finds the gap, a command closes it, a check mark. Then the gap is closed.
// The first closed one from the top decides how far the line gets.
(function () {
  "use strict";
  var box = document.querySelector("[data-gaps]");
  if (!box) return;
  var gaps = Array.prototype.slice.call(box.querySelectorAll(".gap")), source = box.querySelector("source"), picture = box.querySelector("img"), says = box.querySelector("[role=status]");
  var turn = 0, running = null, calm = window.matchMedia("(prefers-reduced-motion: reduce)");

  function el(name, cls, text) {
    var x = document.createElement(name);
    if (cls) x.className = cls;
    if (text) x.textContent = text;
    return x;
  }
  function now() {   // as nmap writes it: 2026-12-30 09:24 EST
    var d = new Date(), two = function (n) { return (n < 10 ? "0" : "") + n; }, zone = /[^ ]*$/.exec(d.toLocaleTimeString("en-US", { timeZoneName: "short" }))[0];
    return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()) + " " + two(d.getHours()) + ":" + two(d.getMinutes()) + " " + zone;
  }

  // What each terminal shows. shop.example and 192.0.2.x are addresses kept for examples: nobody has them.
  // A line: [when it starts in ms, its kind, what it says, what stands in front of it]. "type": typed after the prompt. "way": what the tool found. "fix": closed now.
  var MSF = "msf6 auxiliary(scanner/ftp/anonymous) > ", PEER = "192.0.2.20:21         - ";
  var RUNS = [
    [   // The website: a page for the owner that opens for anyone. Burp Suite has a window of its own, so it gets one here.
      [0, "type", "burpsuite &", "r3% "],
      [220, "", "[1] 48213"],
      [300, "burp"],
      [1080, "type", "patch -p1 < require-sign-in.patch", "shop% "],
      [1330, "", "patching file app/admin.py"],
      [1400, "type", "sudo systemctl reload shop", "shop% "]
    ],
    [   // The server: files that open for anyone
      [0, "type", "msfconsole -q", "r3% "],
      [220, "type", "use auxiliary/scanner/ftp/anonymous", "msf6 > "],
      [520, "type", "set RHOSTS 192.0.2.20", MSF],
      [720, "", "RHOSTS => 192.0.2.20"],
      [780, "type", "run", MSF],
      [920, "good way", PEER + "192.0.2.20:21 - Anonymous READ (220 (vsFTPd 3.0.5))"],
      [1000, "star", PEER + "Scanned 1 of 1 hosts (100% complete)"],
      [1060, "star", "Auxiliary module execution completed"],
      [1160, "type", "sudo sed -i 's/anonymous_enable=YES/anonymous_enable=NO/' /etc/vsftpd.conf", "shop% "],
      [1620, "type", "sudo systemctl restart vsftpd", "shop% "]
    ],
    [   // The shop's door: a database the whole internet can knock on
      [0, "type", "nmap shop.example", "r3% "],
      [260, "", "Starting Nmap 7.95 ( https://nmap.org ) at "],
      [420, "", "Nmap scan report for shop.example (192.0.2.10)"],
      [480, "", "Host is up (0.021s latency)."],
      [540, "", "Not shown: 997 filtered tcp ports (no-response)"],
      [600, "", "PORT     STATE SERVICE"],
      [660, "", "80/tcp   open  http"],
      [720, "", "443/tcp  open  https"],
      [780, "way", "3306/tcp open  mysql"],
      [960, "type", "sudo ufw deny 3306/tcp", "shop% "],
      [1240, "", "Rule added"],
      [1290, "", "Rule added (v6)"],
      [1380, "type", "nmap -p 3306 shop.example", "r3% "],
      [1680, "", "PORT     STATE    SERVICE"],
      [1720, "fix", "3306/tcp filtered mysql"]
    ]
  ];
  var CHECK = 1950, CLOSE = 2700;   // ms

  // Shows x from a moment on. A typed line comes letter by letter.
  function appear(x, at, letters) {
    if (calm.matches) return;
    if (letters) x.animate([{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0 0 0)" }], { delay: at, duration: Math.min(letters * 9, 260), easing: "steps(" + letters + ", end)", fill: "backwards" });
    else x.animate([{ opacity: 0 }, { opacity: 1 }], { delay: at, duration: 1, fill: "backwards" });
  }
  function pane(title, lines) {
    var x = el("div", "burp-pane");
    x.append(el("b", "", title));
    lines.forEach(function (line) { x.append(el("p", line[1], line[0])); });
    return x;
  }
  function burp(at) {
    var x = el("div", "burp"), tabs = el("p", "burp-tabs"), views = el("div", "burp-views"), answers = el("div", "burp-answers");
    ["Proxy", "Intruder", "Repeater"].forEach(function (name) { tabs.append(el("span", "", name)); });
    tabs.append(el("i", "", "Send"));
    var before = pane("Response", [["HTTP/1.1 200 OK", "way"], ["Server: nginx"], ["\u00a0"], ["<h1>All orders</h1>"]]);
    var after = pane("Response", [["HTTP/1.1 302 Found", "fix"], ["Location: /sign-in"]]);
    answers.append(before, after);
    views.append(pane("Request", [["GET /admin HTTP/1.1"], ["Host: shop.example"]]), answers);
    x.append(tabs, views);
    appear(x, at);
    if (calm.matches) before.remove();
    else {
      appear(before, at + 380);
      appear(after, 1700);
      before.animate([{ opacity: 1 }, { opacity: 0 }], { delay: 1700, duration: 1, fill: "forwards" });
    }
    return x;
  }
  function terminal(which) {
    var x = el("div", "terminal"), text = el("div", "terminal-text"), done = el("div", "terminal-done");
    x.setAttribute("aria-hidden", "true");   // a screen reader gets one plain sentence at the end
    x.append(el("p", "terminal-bar", "zsh"), text, done);
    RUNS[which].forEach(function (line) {
      if (line[1] === "burp") { text.append(burp(line[0])); return; }
      var typed = line[1] === "type", row = el("p", typed ? "" : line[1]), words = el("span", "", line[2] + (/ at $/.test(line[2]) ? now() : ""));
      if (typed) row.append(el("b", "", line[3]));
      else if (/good|star/.test(line[1])) row.append(el("b", "", /good/.test(line[1]) ? "[+] " : "[*] "));
      row.append(words);
      text.append(row);
      appear(row, line[0]);
      if (typed) appear(words, line[0] + 20, line[2].length);
    });
    done.innerHTML = '<svg viewBox="0 0 120 96"><path pathLength="1" d="M10 50 44 84 110 12"/></svg>';
    done.append(el("strong", "", "Gap " + (which + 1) + " is closed"));
    if (!calm.matches) {
      appear(done, CHECK);
      done.querySelector("path").animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { delay: CHECK, duration: 320, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "backwards" });
      x.animate([{ opacity: 0, transform: "translateY(0.75rem)" }, { opacity: 1, transform: "none" }], { duration: 140, easing: "ease-out" });
    }
    return x;
  }

  // On a phone a run can be longer than the terminal. The newest line then stays in sight and the oldest leave at the top, as in a real one.
  function scroll(x, lines) {
    var text = x.querySelector(".terminal-text"), extra = text.scrollHeight - text.clientHeight;
    if (extra < 1) return;
    var high = parseFloat(getComputedStyle(text).lineHeight), whole = function (up) { return Math.ceil(up / high) * high; };   // it moves by whole lines
    var rows = Array.prototype.slice.call(text.children), top = text.getBoundingClientRect().top, foot = parseFloat(getComputedStyle(text).paddingBottom), room = text.clientHeight - foot;
    extra = whole(extra);
    var ends = rows.map(function (row) { return row.getBoundingClientRect().bottom - top; });
    rows.forEach(function (row) { row.style.translate = "0 " + -extra + "px"; });
    if (calm.matches) return;
    var frames = [], last = 0;
    frames.push({ offset: 0, translate: "0 0", easing: "step-end" });
    lines.forEach(function (line, i) {
      var up = Math.min(extra, whole(Math.max(0, ends[i] - room)));
      if (up > last) { frames.push({ offset: line[0] / CLOSE, translate: "0 " + -up + "px", easing: "step-end" }); last = up; }
    });
    frames.push({ offset: 1, translate: "0 " + -extra + "px" });
    rows.forEach(function (row) { row.animate(frames, { duration: CLOSE, fill: "backwards" }); });
  }

  function files(shut) {
    var first = shut.indexOf("1") + 1, name = "/img/floors-" + (first || 3) + "-" + shut;
    return name + "-s.avif 600w, " + name + ".avif 980w";
  }
  function shutNow() { return gaps.map(function (gap) { return gap.getAttribute("aria-pressed") === "true" ? "1" : "0"; }).join(""); }
  // The next picture is ready before it takes the place of the old one, so nothing flashes.
  function load(shut) {
    var next = new Image();
    next.sizes = source.sizes;
    next.srcset = files(shut);
    return next.decode();
  }
  function show(closed) {
    var shut = shutNow(), mine = ++turn, first = shut.indexOf("1") + 1;
    says.textContent = shut === "111" ? "All three are closed." : first ? "The line stops at gap " + first + "." : "Three gaps are open.";
    if (closed) says.prepend(el("span", "hidden-text", "Gap " + closed + ": found, patched, closed. "));
    load(shut).then(function () { if (mine === turn) source.srcset = files(shut); }, function () {});
  }
  // Straight to closed: when the time is over, or on Escape, a press on the terminal, or a press on another gap.
  function finish() {
    if (!running) return;
    var it = running;
    running = null;
    clearTimeout(it.timer);
    it.view.remove();
    gaps[it.which].setAttribute("aria-pressed", "true");
    show(it.which + 1);
  }
  function start(which) {
    var view = terminal(which);
    view.addEventListener("pointerdown", function (e) { e.preventDefault(); });   // the keyboard's place stays on the gap
    view.addEventListener("click", finish);
    gaps[0].parentNode.append(view);
    scroll(view, RUNS[which]);
    running = { which: which, view: view, timer: setTimeout(finish, calm.matches ? 1500 : CLOSE) };
  }
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && running) { e.preventDefault(); finish(); }
  });
  gaps.forEach(function (gap, which) {
    gap.hidden = false;
    gap.addEventListener("click", function () {
      var same = running && running.which === which;
      finish();
      if (same) return;
      if (gap.getAttribute("aria-pressed") === "true") { gap.setAttribute("aria-pressed", "false"); show(); }
      else start(which);
    });
  });
  show();
  // The other pictures and the terminal's letters come once the visitor is near.
  if (window.IntersectionObserver) {
    var watch = new IntersectionObserver(function (seen) {
      if (!seen[0].isIntersecting) return;
      watch.disconnect();
      if (document.fonts) document.fonts.load("1em Terminal").catch(function () {});
      ["100", "010", "001", "110", "101", "011", "111"].forEach(function (shut) { load(shut).catch(function () {}); });
    }, { rootMargin: "200px" });
    watch.observe(box);
  }
  picture.alt = "";   // the buttons and the line under the drawing say it now
})();
