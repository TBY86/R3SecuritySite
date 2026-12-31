// The home page. The deck: seven sections, sideways on a computer and straight down on a phone (css/home.css).
// This keeps the bar, the navy block and the address in step with the section on show, and adds Back, Next, the keys and the wheel.
(function () {
  "use strict";
  var tour = document.querySelector(".tour"), bar = document.querySelector(".tour-bar");
  if (!tour || !bar) return;
  var deck = tour.querySelector(".deck");
  var sections = Array.prototype.slice.call(deck.children);
  var views = Array.prototype.slice.call(tour.querySelectorAll(".view"));
  var marks = Array.prototype.slice.call(bar.querySelectorAll("li"));
  var back = bar.querySelector("[data-back]"), next = bar.querySelector("[data-next]"), status = bar.querySelector("[role=status]");
  var calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  var last = sections.length - 1;
  var at = 0;         // the section on show
  var width = deck.clientWidth;
  var going = false;  // on the way to a section that was asked for, so the ones passed by don't count

  var styled = false; // until css/home.css is there, where things are on the page means nothing

  function sideways() { return getComputedStyle(deck).display === "flex"; }   // css/home.css decides
  function addressOf(number) { return location.pathname + location.search + (number ? "#" + sections[number].id : ""); }
  function numberIn(hash) { return sections.findIndex(function (section) { return "#" + section.id === hash; }); }

  function show(number) {
    if (number === at) return;
    at = number;
    tour.setAttribute("data-at", at);
    views.forEach(function (view) { view.hidden = view.getAttribute("data-for").split(" ").indexOf(sections[at].id) < 0; });
    marks.forEach(function (mark, index) {
      mark.classList.toggle("on", index <= at);
      if (index === at) mark.firstElementChild.setAttribute("aria-current", "step");
      else mark.firstElementChild.removeAttribute("aria-current");
    });
    var held = document.activeElement;
    back.disabled = at === 0;
    next.disabled = at === last;
    if (held === back && back.disabled) next.focus();
    if (held === next && next.disabled) back.focus();
    status.textContent = marks[at].textContent.trim() + ", " + (at + 1) + " of " + sections.length;
  }
  function place(number, jump) {
    var behavior = jump || calm.matches ? "instant" : "smooth";
    if (sideways()) deck.scrollTo({ left: number * deck.clientWidth, behavior: behavior });
    else if (number === 0) window.scrollTo({ top: 0, behavior: behavior });
    else sections[number].scrollIntoView({ block: "start", behavior: behavior });
  }
  // Go to a section because someone asked. Each one is a step for the browser's Back button.
  function go(number, jump) {
    number = Math.max(0, Math.min(last, number));
    if (number !== at) {
      history.pushState(null, "", addressOf(number));
      sections[number].scrollTop = 0;
    }
    going = true;
    settleSoon();
    show(number);
    place(number, jump);
  }

  function seen() {
    if (sideways()) return Math.round(deck.scrollLeft / deck.clientWidth);
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2 && window.scrollY > 0) return last;
    var line = window.innerHeight * 0.45, number = 0;
    sections.forEach(function (section, index) { if (section.getBoundingClientRect().top <= line) number = index; });
    return number;
  }
  var timer = 0;
  function settleSoon() {
    clearTimeout(timer);
    timer = setTimeout(function () {
      if (!styled) return;
      going = false;
      show(seen());
      if (document.querySelector("dialog[open]") || location.href === new URL(addressOf(at), location.href).href) return;
      // Sideways, a swipe is a step like any other. Down, plain scrolling should not fill the browser's history.
      if (sideways()) history.pushState(null, "", addressOf(at));
      else history.replaceState(null, "", addressOf(at));
    }, 160);
  }
  function scrolled() {
    if (!styled || deck.clientWidth !== width) return;   // the window is changing size: see below
    if (!going) show(seen());
    settleSoon();
  }
  deck.addEventListener("scroll", scrolled, { passive: true });
  window.addEventListener("scroll", scrolled, { passive: true });

  // A window pressed right after a scroll: the address first says which section this is, so closing it comes back here.
  document.addEventListener("windows", function (event) {
    if (event.detail.open !== 1 || !event.detail.link || history.state) return;
    history.replaceState(null, "", addressOf(at));
  });

  back.addEventListener("click", function () { go(at - 1); });
  next.addEventListener("click", function () { go(at + 1); });
  document.addEventListener("click", function (event) {
    var link = event.target.closest("a[href^='#']");
    var number = link ? numberIn(link.getAttribute("href")) : -1;
    if (number < 0 || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    go(number);
  });
  function followAddress(jump) {
    var number = location.hash ? numberIn(location.hash) : 0;
    if (number < 0 || (number === at && !jump)) return;   // a window's address, which js/site.js follows, or already there
    going = true;
    settleSoon();
    show(number);
    place(number, jump);
  }
  window.addEventListener("popstate", function () { followAddress(false); });
  // A window that was opened by its address gives way to the section's address when it closes. One that a link opened is a step back: js/site.js.
  document.addEventListener("close", function () {
    var named = document.getElementById(location.hash.slice(1));
    if (document.querySelector("dialog[open]") || !named || !named.closest("dialog") || (history.state && history.state.pressed)) return;
    history.replaceState(null, "", addressOf(at));
  }, true);

  // What the keyboard reaches is brought into view here, because Safari's engine does not do it for everything:
  // sideways it leaves an empty text box in its section off the screen, and going down it measures a link without its padding.
  // Down, only the Tab key does this: when a window closes and gives the keyboard's place back, the page stays where it was.
  var tabbed = false;
  document.addEventListener("keydown", function (event) { tabbed = event.key === "Tab"; }, true);
  document.addEventListener("pointerdown", function () { tabbed = false; }, true);
  deck.addEventListener("focusin", function (event) {
    var number = sections.findIndex(function (section) { return section.contains(event.target); });
    if (number < 0) return;   // the deck itself
    if (sideways()) {
      if (number !== at) go(number, true);
      return;
    }
    if (!tabbed) return;
    var box = event.target.getBoundingClientRect(), room = 12;   // room for the ring around it
    var top = tour.querySelector(".block").getBoundingClientRect().bottom + room, bottom = bar.getBoundingClientRect().top - room;
    var by = box.top < top || box.height > bottom - top ? box.top - top : Math.max(0, box.bottom - bottom);
    if (by) window.scrollBy({ top: by, behavior: "instant" });
  });

  document.addEventListener("keydown", function (event) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (document.querySelector("dialog[open]") || /^(INPUT|TEXTAREA|SELECT|VIDEO)$/.test(event.target.tagName)) return;
    var number = { ArrowRight: at + 1, ArrowLeft: at - 1 }[event.key];
    if (sideways()) {
      if (event.key === "Home") number = 0;
      if (event.key === "End") number = last;
      var down = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 }[event.key];
      if (down) {
        event.preventDefault();
        if (roomIn(sections[at], down)) {
          sections[at].scrollBy({ top: down * (event.key.indexOf("Page") ? 60 : sections[at].clientHeight * 0.8), behavior: calm.matches ? "instant" : "smooth" });
          return;
        }
        if (event.repeat) return;   // a held key stops at the end of a section
        number = at + down;
      }
    }
    if (number === undefined) return;
    event.preventDefault();
    if (number >= 0 && number <= last) go(number);
  });

  // The wheel: down is onward. A section that is taller than the screen scrolls to its end first.
  // One push of the wheel or the touchpad moves one section, however long the touchpad keeps rolling.
  function roomIn(section, way) {
    return way > 0 ? section.scrollTop + section.clientHeight < section.scrollHeight - 2 : section.scrollTop > 1;
  }
  var lastTurn = 0, lastSize = 0, lastMove = 0, inside = false;
  deck.addEventListener("wheel", function (event) {
    if (!sideways() || event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY) || !event.deltaY) return;
    var now = Date.now(), size = Math.abs(event.deltaY), way = event.deltaY > 0 ? 1 : -1;
    var fresh = now - lastTurn > 150;
    var stronger = size >= lastSize && size > 15;
    lastTurn = now;
    lastSize = size;
    if (fresh) inside = false;
    if (roomIn(sections[at], way)) { inside = true; return; }
    event.preventDefault();
    if (inside || now - lastMove < 600 || !(fresh || stronger)) return;
    lastMove = now;
    if (at + way >= 0 && at + way <= last) go(at + way);
  }, { passive: false });

  // Turning a tablet or resizing the window keeps the section on show. The deck's own size is watched too, for a change that the window doesn't tell.
  function sized() {
    if (!styled || deck.clientWidth === width) return;
    width = deck.clientWidth;
    going = true;
    settleSoon();
    place(at, true);
  }
  window.addEventListener("resize", sized);
  if (window.ResizeObserver) new ResizeObserver(sized).observe(deck);

  marks[0].classList.add("on");
  history.scrollRestoration = "manual";   // the address says where to be, so the browser need not guess
  if (numberIn(location.hash) > 0) followAddress(true);
  function letGo() {
    if (numberIn(location.hash) < 1) return;
    var address = location.href;
    location.replace("#-");
    history.replaceState(history.state, "", address);
    going = true;
    settleSoon();
    place(at, true);
  }
  // On a slow connection this script can run before the styles arrive. Then the section is put in place once they do.
  (function start(waited) {
    styled = getComputedStyle(document.body).getPropertyValue("--bar") !== "";
    if (!styled) { setTimeout(start, 50, true); return; }
    width = deck.clientWidth;
    if (!waited) return;
    // Safari's engine now holds the page at the address until a hand scrolls it. Another address lets go, but only after the page is laid out: any sooner and it takes hold again.
    if (document.readyState === "complete") setTimeout(letGo, 100);
    else window.addEventListener("load", function () { setTimeout(letGo, 100); });
    going = true;
    settleSoon();
    place(at, true);
  })(false);
})();

// "Put your name on it": what is typed shows on the drawn phones and goes nowhere else. It is not sent and not saved.
(function () {
  "use strict";
  var box = document.querySelector("[data-name-box]");
  if (!box) return;
  var field = box.querySelector("input"), names = Array.prototype.slice.call(document.querySelectorAll("[data-your-name]"));
  var empty = names[0].textContent;
  function show() {
    var name = field.value.replace(/\s+/g, " ").trim();
    names.forEach(function (place) {
      place.textContent = name || empty;   // as text, so symbols stay symbols
      place.classList.toggle("long", Array.from(name).length > 22);
    });
  }
  field.addEventListener("input", show);
  field.value = "";   // a browser may bring back what was typed before a reload
  box.hidden = false;
})();
