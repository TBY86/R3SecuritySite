// Every page: the phone menu, a play button for clips, windows that open over the page, what "Si" means, and friendlier form errors. The site and its forms work without this file.
(function () {
  "use strict";

  var button = document.querySelector(".menu-btn");
  var nav = document.getElementById("site-nav");
  if (!button || !nav) return;

  function setMenu(open) {
    button.setAttribute("aria-expanded", String(open));
    nav.classList.toggle("open", open);
  }
  button.addEventListener("click", function () {
    setMenu(button.getAttribute("aria-expanded") !== "true");
  });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && nav.classList.contains("open")) {
      setMenu(false);
      button.focus();
    }
  });
})();

// Clips: one clear play button over the poster. Without this script the browser's own controls are there from the start.
(function () {
  "use strict";
  Array.prototype.forEach.call(document.querySelectorAll(".stage video"), function (video) {
    var play = document.createElement("button");
    play.type = "button";
    play.className = "btn play";
    play.textContent = video.getAttribute("data-play") || "Play the clip";
    video.controls = false;
    video.tabIndex = -1;
    video.parentNode.appendChild(play);
    play.addEventListener("click", function () {
      video.controls = true;
      video.tabIndex = 0;
      video.focus();
      play.remove();
      var started = video.play();
      if (started) started.catch(function () {});   // the browser's own controls stay as the way in
    });
  });
})();

// On a phone the film is the tall one, so its picture is too.
(function () {
  "use strict";
  var film = document.querySelector("video[data-phone-poster]");
  if (film && window.matchMedia("(max-width: 39.99rem)").matches) film.poster = film.getAttribute("data-phone-poster");
})();

// A button marked data-back goes to the page before, when that was one of ours. Without this script it stays hidden.
(function () {
  "use strict";
  var button = document.querySelector("button[data-back]");
  if (!button || history.length < 2 || document.referrer.indexOf(location.origin + "/") !== 0) return;
  button.hidden = false;
  button.addEventListener("click", function () { history.back(); });
})();

// A box marked data-not-kept is always empty at first, also when the browser's Back brings the page as it was left.
(function () {
  "use strict";
  window.addEventListener("pageshow", function (event) {
    if (event.persisted) Array.prototype.forEach.call(document.querySelectorAll("input[data-not-kept]"), function (box) { box.checked = false; });
  });
})();

// Contact: a link such as /contact.html?about=Your%20subject fills in what the message is about, on the page and in a window.
(function () {
  "use strict";
  var field = document.getElementById("about"), given = "";
  function fill(search) {
    var about = new URLSearchParams(search).get("about");
    if (about && (!field.value || field.value === given)) field.value = given = about.slice(0, 80);   // what the visitor typed stays
  }
  if (!field) return;
  fill(location.search);
  document.addEventListener("windows", function (event) {
    if (event.detail.link && (event.detail.target.closest("dialog") || event.detail.target).contains(field)) fill(event.detail.link.search);
  });
})();

// Folded groups: details with the same name close each other, which the browser does by itself.
// This keeps the heading that was pressed in the same place on the screen when a long group above it closes.
(function () {
  "use strict";
  Array.prototype.forEach.call(document.querySelectorAll("details[name] > summary"), function (heading) {
    heading.addEventListener("click", function (event) {
      if (heading.parentNode.open) return;
      event.preventDefault();
      var before = heading.getBoundingClientRect().top;
      heading.parentNode.open = true;
      (heading.closest(".window-body") || window).scrollBy({ top: heading.getBoundingClientRect().top - before, behavior: "instant" });   // in a window, the window scrolls
    });
  });
})();

// A link or an address that names a fold, or something inside one, opens it and brings it into view.
(function () {
  "use strict";
  function unfold(target) {
    var fold = target && target.closest("details"), outer = fold;
    if (!fold) return;
    for (; outer; outer = outer.parentNode.closest("details")) outer.open = true;
    target.scrollIntoView({ block: "start", behavior: "instant" });
  }
  function follow() {
    var target = document.getElementById(location.hash.slice(1));
    if (target && !target.closest(".window")) unfold(target);
  }
  follow();
  window.addEventListener("popstate", follow);
  document.addEventListener("click", function (event) {
    var link = event.target.closest("a[href^='#']");
    if (link) setTimeout(function () { if (link.hash === location.hash) follow(); }, 0);   // after the address has changed
  });
  document.addEventListener("windows", function (event) {   // the windows below say what they show
    var target = event.detail.target;
    unfold(target);
    if (target && !target.matches("dialog, .slide") && !target.closest("details")) target.scrollIntoView({ block: "start", behavior: "instant" });
  });
})();

// Windows. How to write one:
//   <section class="window" id="schedule" data-name="the schedule"><h2>...</h2>...</section>   data-name: what the way back to it is called
//   <a href="/schedule.html" data-window="schedule"> or <a href="#schedule">   the name can also be an id inside the window
// More than one .slide in a window is a row of cards.
// In a window, a link to a place on the page itself closes the windows and goes there. Other links open a new tab.
// For drawings: <html data-windows>, data-number on each window, <template data-window-mark>, and the event "windows" (detail: open, target, link).
// Without this script the sections are read on the page.
(function () {
  "use strict";
  var sections = Array.prototype.slice.call(document.querySelectorAll("section.window[id]"));
  if (!sections.length || !window.HTMLDialogElement) return;
  var MOST = 2;
  var stack = [];      // the open windows, the lowest first
  var shows = {};      // window id: its function that shows card number n
  var openers = {};    // window id: the link that opened it last, to go back to
  var leaving = false; // on the way one step back
  var lit = null, lightOut = 0;
  var after = "", from = null;   // what to show in the window underneath once we are back there, and the link that asked for it
  var drawing = document.querySelector("template[data-window-mark]");
  var page = document.body.getAttribute("data-name") || document.title.split(/[:|,]/)[0].trim();

  function make(tag, className, text) {
    var item = document.createElement(tag);
    item.className = className;
    if (text) item.textContent = text;
    if (tag === "button") item.type = "button";
    return item;
  }
  function still(box) {
    Array.prototype.forEach.call(box.querySelectorAll("video"), function (video) { video.pause(); });
  }
  // The window that a name stands for: its own id, or the id of something inside it.
  function boxOf(name) {
    var target = name && document.getElementById(name);
    return target ? target.closest("dialog.window") : null;
  }
  function nameIn(link) {
    var href = link.getAttribute("href") || "";
    return link.getAttribute("data-window") || (href.charAt(0) === "#" ? href.slice(1) : "");
  }

  // The place on this page itself, not in a window, that a link names.
  function placeOf(link) {
    var target = document.getElementById(nameIn(link));
    return target && !target.closest("dialog") ? target : null;
  }

  sections.forEach(function (section) {
    var home = section.parentNode;
    var box = make("dialog", section.className), head = make("div", "window-head"), body = make("div", "window-body");
    var title = section.querySelector("h2"), top = make("div", "window-top"), under = make("span", "window-under"), close = make("button", "window-close", "Close");
    box.id = section.id;
    if (section.hasAttribute("data-name")) box.setAttribute("data-name", section.getAttribute("data-name"));
    title.id = section.id + "-title";
    box.setAttribute("aria-labelledby", title.id);
    box.setAttribute("closedby", "none");   // Escape is handled below. Else some browsers shut two windows with one press after a reload.
    head.appendChild(title);
    under.setAttribute("aria-hidden", "true");
    top.appendChild(under);
    if (drawing) top.appendChild(drawing.content.cloneNode(true));
    top.appendChild(close);
    head.appendChild(top);
    while (section.firstChild) body.appendChild(section.firstChild);
    body.tabIndex = 0;   // so the arrow keys can scroll it when nothing inside takes the keyboard
    box.appendChild(head);
    box.appendChild(body);
    home.removeChild(section);
    document.body.appendChild(box);
    if (home.closest(".more") && !home.querySelector("section.window")) home.closest(".more").hidden = true;

    var slides = Array.prototype.slice.call(body.querySelectorAll(".slide"));
    if (slides.length > 1) {
      var foot = make("div", "window-foot"), back = make("button", "btn btn-line", "Back"), next = make("button", "btn btn-ink", "Next");
      var count = make("p", "window-count"), now = -1;
      count.setAttribute("role", "status");
      foot.appendChild(back);
      foot.appendChild(count);
      foot.appendChild(next);
      box.appendChild(foot);
      box.classList.add("window-show");   // one height for every slide, so Next stays in its place
      var show = shows[box.id] = function (number) {
        number = Math.max(0, Math.min(slides.length - 1, number));
        if (number === now) return;
        box.setAttribute("data-way", number > now ? "on" : "back");
        now = number;
        slides.forEach(function (slide, index) { slide.hidden = index !== now; });
        still(box);
        var held = document.activeElement;
        back.disabled = now === 0;
        next.disabled = now === slides.length - 1;
        if (held === back && back.disabled) next.focus();
        if (held === next && next.disabled) back.focus();
        count.textContent = (now + 1) + " of " + slides.length;
        body.scrollTop = 0;
      };
      var turn = function (by) {
        var before = now;
        show(now + by);
        if (now !== before) rename(slides[now].id || box.id);   // so a reload, and Forward, come back to this card
      };
      back.addEventListener("click", function () { turn(-1); });
      next.addEventListener("click", function () { turn(1); });
      box.addEventListener("keydown", function (event) {
        if (/^(INPUT|TEXTAREA|SELECT|VIDEO)$/.test(event.target.tagName)) return;
        if (event.key === "ArrowRight") turn(1);
        if (event.key === "ArrowLeft") turn(-1);
      });
      // A swipe: a finger that goes mostly sideways. Up and down still scrolls.
      var from = null;
      body.addEventListener("pointerdown", function (event) {
        from = event.pointerType === "mouse" ? null : { x: event.clientX, y: event.clientY };
      });
      body.addEventListener("pointerup", function (event) {
        if (!from) return;
        var x = event.clientX - from.x, y = event.clientY - from.y;
        from = null;
        if (Math.abs(x) > 50 && Math.abs(x) > 2 * Math.abs(y)) turn(x < 0 ? 1 : -1);
      });
      body.addEventListener("pointercancel", function () { from = null; });
      show(0);
    }

    var beside = false;   // the press began on the dark part too, and not on words that were being selected
    box.addEventListener("pointerdown", function (event) { beside = event.target === box; });
    box.addEventListener("click", function (event) { if (event.target === box && beside) leave(); });
    close.addEventListener("click", leave);
    box.addEventListener("cancel", function (event) {
      if (event.target !== box) return;   // a file box inside it says cancel too
      event.preventDefault();
      leave();
    });
    box.addEventListener("close", function () {
      if (stack.indexOf(box) >= 0) {   // shut by the browser itself
        if (pressed()) leave();
        else shut();
      }
      if (!stack.length && !pressed() && boxOf(location.hash.slice(1)) === box) history.replaceState(null, "", location.pathname + location.search);
    });
  });

  // THE ADDRESS names the upper window. The browser's history also keeps the one under it and the links that were pressed, so a reload opens both.
  // pressed: a link on this page opened the window. Then it is a step of its own in the history.
  function pressed() { return Boolean(history.state && history.state.pressed); }
  function named() {
    var name = location.hash.slice(1), state = history.state;
    if (state && state.windows && state.windows[state.windows.length - 1] === name && state.windows.every(boxOf)) return state;
    return boxOf(name) ? { windows: [name], links: [-1] } : { windows: [], links: [] };
  }
  function rename(name) {
    var now = named();
    history.replaceState({ pressed: pressed(), windows: now.windows.slice(0, -1).concat(name), links: now.links }, "", "#" + name);
  }
  // The links that open a window. The history keeps the number of the one that was pressed.
  function waysTo(box) {
    return Array.prototype.filter.call(document.querySelectorAll("a[href]"), function (link) { return boxOf(nameIn(link)) === box; });
  }
  function light(link) {
    if (lit) lit.classList.remove("lit");
    clearTimeout(lightOut);
    lit = link;
    if (!link) return;
    link.classList.add("lit");
    lightOut = setTimeout(light, 1600);
  }

  function tell(name, link) {
    if (stack.length) document.documentElement.setAttribute("data-windows", stack.length);
    else document.documentElement.removeAttribute("data-windows");
    document.dispatchEvent(new CustomEvent("windows", { detail: { open: stack.length, target: name ? document.getElementById(name) : null, link: link || null } }));
  }
  function card(name) {
    var box = boxOf(name), slide = document.getElementById(name).closest(".slide");
    if (shows[box.id] && slide) shows[box.id](Array.prototype.indexOf.call(box.querySelectorAll(".slide"), slide));
  }
  // The upper window leaves the top of the one under it in sight (css/base.css).
  function settle() {
    if (stack.length < 2) return;
    var under = stack[0], style = stack[1].style;
    style.setProperty("--under-wide", under.offsetWidth + "px");
    style.setProperty("--under-top", under.offsetTop + under.querySelector(".window-head").offsetHeight + "px");
  }
  // In a window, a link that opens no window here opens a new tab. css/base.css draws its mark.
  function newTabs(box) {
    Array.prototype.forEach.call(box.querySelectorAll("a[href]"), function (link) {
      if (link.target && !link.hasAttribute("data-leaves")) return;   // the page says so itself
      var to = boxOf(nameIn(link)), away = /^https?:$/.test(link.protocol) && !placeOf(link) && !(to && (stack.length < MOST || stack.indexOf(to) >= 0));
      if (away === link.hasAttribute("data-leaves")) return;
      link.toggleAttribute("data-leaves", away);
      if (away) { link.target = "_blank"; link.rel = "noopener"; }
      else { link.removeAttribute("target"); link.removeAttribute("rel"); }
    });
  }

  function raise(name, link) {
    var box = boxOf(name), under = stack[stack.length - 1];
    openers[box.id] = link || openers[box.id];
    if (under) still(under);
    stack.push(box);
    box.setAttribute("data-number", stack.length);
    box.querySelector(".window-under").textContent = under ? "" : page;
    box.querySelector(".window-close").textContent = under ? "Back to " + (under.getAttribute("data-name") || under.querySelector("h2").textContent) : "Close";
    if (shows[box.id]) shows[box.id](0);
    card(name);
    newTabs(box);
    settle();
    box.showModal();
    box.querySelector(".window-body").scrollTop = 0;
    tell(name, link);
  }
  // Shuts the upper window. The keyboard goes back to the link that opened it, and that link is lit for a moment.
  function shut() {
    var box = stack.pop(), link = openers[box.id];
    still(box);
    if (box.open) box.close();
    tell();
    if (link) setTimeout(function () {   // after every script has followed the address, and Firefox has let go of the keyboard's place
      if ((link.closest("dialog") || undefined) !== stack[stack.length - 1]) return;   // its place is not on top any more
      link.focus({ preventScroll: true });
      light(link);
    }, 0);
  }
  function leave() {
    if (leaving) return;
    if (pressed()) { leaving = true; history.back(); }   // follow() does the rest
    else shut();
  }

  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape" || !stack.length || event.defaultPrevented || event.isComposing) return;
    event.preventDefault();
    if (!event.repeat) leave();
  });
  document.addEventListener("click", function (event) {
    var link = event.target.closest("a[data-window], a[href^='#']"), name = link && nameIn(link), box = boxOf(name), at = stack.indexOf(box), place = link && stack.length ? placeOf(link) : null;
    if (!(box || place) || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || link.target === "_blank") return;   // the browser follows the link
    event.preventDefault();
    if (leaving) return;
    if (place) {   // the windows close and the page goes there; the browser's Back opens them again
      history.pushState({ windows: [], links: [] }, "", "#" + name);
      follow();
      tell(name, link);
      setTimeout(function () {   // after the keyboard has gone back to the link that opened the window
        light();
        if (!place.hasAttribute("tabindex")) place.tabIndex = -1;
        place.focus({ preventScroll: true });
      }, 0);
    } else if (at < 0) {
      var under = named();
      raise(name, link);
      history.pushState({ pressed: true, windows: under.windows.concat(name), links: under.links.concat(waysTo(box).indexOf(link)) }, "", "#" + name);
      var film = box.querySelector("video[data-plays]");   // its link is a play mark, so it starts right away
      if (film) film.play().catch(function () {});
    } else if (at === stack.length - 1) {   // another place in the same window
      card(name);
      rename(name);
      tell(name, link);
    } else {   // the window under this one
      after = name;
      from = link;
      leave();
    }
  });

  // Back, Forward, a reload or a typed address: the windows it names are open, and no other.
  function follow() {
    var now = named(), want = now.windows, same = 0, before = stack.length;
    leaving = false;
    while (same < want.length && stack[same] && boxOf(want[same]) === stack[same]) same++;
    while (stack.length > same) shut();
    if (after && boxOf(after) === stack[stack.length - 1]) { card(after); rename(after); tell(after, from); }
    else if (same && same === want.length && same === before) { card(want[same - 1]); tell(want[same - 1]); }
    after = "";
    from = null;
    want.slice(same).forEach(function (name, index) {
      raise(name, waysTo(boxOf(name))[now.links[same + index]]);   // also after a reload: the link that was pressed
    });
  }
  follow();
  if (stack.length && !pressed()) window.scrollTo({ top: 0, behavior: "instant" });   // Firefox had already gone to the section's old place, at the end of the page
  window.addEventListener("popstate", follow);
  window.addEventListener("resize", settle);
})();

// Every "Super Intelligence (Si)" and "Si" in the page's words says what it means: with the mouse, with a tap, and with the keyboard on the first one.
// Also in windows, and in words that a script adds later. css/base.css draws si-word and si-note.
// They have names of their own so that no rule for a span reaches them. Printing and copying leave the note out.
(function () {
  "use strict";
  var MEANS = "Ai (Artificial Intelligence)";
  var WORDS = /\bSuper\s+Intelligence(?:\s+\(Si\))?|\bSi\b/g;
  var NOT_IN = "si-word, code, pre, option, textarea, script, style, noscript, svg";
  var PRESSED = "a, button, summary";       // a tap on these does their own job, and only that
  var CONTROL = PRESSED + ", label";         // the keyboard has a stop here already. A tap on a label ticks its box and shows the note
  var word = null, going = 0, finger = null;
  var note = document.createElement("si-note");
  note.textContent = MEANS;
  note.setAttribute("aria-hidden", "true");   // a screen reader gets it once, from reach()
  note.setAttribute("popover", "manual");     // above everything, windows too

  function inSight(item) {
    return item.getClientRects().length > 0 && getComputedStyle(item).visibility !== "hidden";   // a card that waits its turn can be hidden either way
  }
  function hide() {
    clearTimeout(going);
    note.remove();
    word = null;
  }
  function show(next) {
    clearTimeout(going);
    if (word === next) return;
    word = next;
    word.appendChild(note);   // inside the word: it has the colors of that place, and the mouse can go onto it
    if (note.showPopover) note.showPopover();
    place();
  }
  // Above the word, or under it when there is no room. The word can stand on two lines.
  function place() {
    if (!word) return;
    if (!word.isConnected || !inSight(word)) return hide();
    var lines = word.getClientRects(), first = lines[0], last = lines[lines.length - 1];
    var above = first.top - note.offsetHeight - 6, on = above >= 4 ? first : last;
    var wide = document.documentElement.clientWidth, middle = on.left + on.width / 2;
    note.style.left = Math.round(Math.max(4, Math.min(wide - note.offsetWidth - 4, middle - note.offsetWidth / 2))) + "px";
    note.style.top = Math.round(on === first && above >= 4 ? above : last.bottom + 6) + "px";
    var there = document.elementFromPoint(middle, on.top + on.height / 2);   // scrolled away, or under the top of a window: no note
    note.style.visibility = there && (word.contains(there) || there.contains(word)) ? "" : "hidden";
  }

  function wrap(text) {
    var parent = text.parentNode, words = text.data, from = 0, found, item, all = document.createDocumentFragment();
    WORDS.lastIndex = 0;
    while ((found = WORDS.exec(words))) {
      all.appendChild(document.createTextNode(words.slice(from, found.index)));
      item = document.createElement("si-word");
      item.textContent = found[0];
      all.appendChild(item);
      from = WORDS.lastIndex;
    }
    if (!from) return;
    all.appendChild(document.createTextNode(words.slice(from)));
    if (/flex|grid/.test(getComputedStyle(parent).display)) {   // there each piece would become a box of its own
      item = document.createElement("si-line");
      item.appendChild(all);
      all = item;
    }
    parent.replaceChild(all, text);
  }
  function read(root) {
    if (root.nodeType === 3) root = root.parentNode;
    if (!root || root.nodeType !== 1 || !/\bSi\b|Super\s+Intelligence/.test(root.textContent) || root.closest(NOT_IN)) return;
    var walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), texts = [];
    while (walk.nextNode()) if (!walk.currentNode.parentNode.closest(NOT_IN)) texts.push(walk.currentNode);
    texts.forEach(wrap);
  }
  // Safari gives a tap to the nearest thing that listens. So each word listens too, or a tap on it could open a link beside it.
  function listens() {}
  function hear(root) {
    if (root.querySelectorAll) Array.prototype.forEach.call(root.querySelectorAll("si-word"), function (item) { item.addEventListener("click", listens); });   // the same one twice counts once
  }
  // The keyboard reaches one word on the page and one in each window: the first in sight that is in no link or button.
  function reach() {
    var done = [];
    Array.prototype.forEach.call(document.querySelectorAll("si-word"), function (item) {
      var place = item.closest("dialog") || document.body, first = done.indexOf(place) < 0 && !item.closest(CONTROL) && inSight(item);
      if (first) {
        done.push(place);
        item.tabIndex = 0;
        item.setAttribute("aria-description", MEANS);
      } else if (item.hasAttribute("tabindex")) {
        item.removeAttribute("tabindex");
        item.removeAttribute("aria-description");
      }
    });
  }

  read(document.body);
  hear(document.body);
  reach();
  new MutationObserver(function (changes) {
    changes.forEach(function (change) { Array.prototype.forEach.call(change.addedNodes, function (node) { if (node.isConnected) { read(node); hear(node.parentNode); } }); });
    place();
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "open"] });

  document.addEventListener("pointerover", function (event) {
    var on = event.pointerType !== "touch" && event.target.closest("si-word");
    if (on) show(on);
  });
  document.addEventListener("pointerout", function (event) {
    if (!word || event.pointerType === "touch" || !word.contains(event.target) || word.contains(event.relatedTarget)) return;
    clearTimeout(going);
    going = setTimeout(hide, 200);   // time to go onto the note
  });
  document.addEventListener("pointerdown", function (event) {
    if (word && !word.contains(event.target)) hide();
    var on = event.pointerType !== "mouse" && event.target.closest("si-word");
    finger = on && !on.closest(PRESSED) ? { on: on, x: event.clientX, y: event.clientY } : null;
  });
  document.addEventListener("pointerup", function (event) {   // a tap, not a swipe. Not "click": iPhones send none from plain words
    if (finger && Math.abs(event.clientX - finger.x) < 10 && Math.abs(event.clientY - finger.y) < 10) show(finger.on);
    finger = null;
  });
  document.addEventListener("pointercancel", function () { finger = null; });   // it scrolled
  document.addEventListener("focusin", function (event) {
    if (event.target.localName !== "si-word") return;
    event.target.scrollIntoView({ block: "nearest", behavior: "instant" });   // Safari can leave it just under the edge
    show(event.target);
  });
  document.addEventListener("focusout", function (event) { if (event.target === word) hide(); });
  window.addEventListener("scroll", place, { capture: true, passive: true });
  window.addEventListener("resize", place);
  window.addEventListener("keydown", function (event) {   // before every other script: Escape shuts the note first, and only the note
    if (event.key === "Tab") reach();
    if (event.key !== "Escape" || !word || !inSight(word) || event.isComposing) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    hide();
  }, true);
})();

// Form errors: <form data-check> holds a hidden .summary box; each field has an id, a label and a .field around it.
// Without this script the browser's own messages do the job.
(function () {
  "use strict";
  var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  function nameOf(field) {
    var label = field.form.querySelector('label[for="' + field.id + '"]');
    return (field.getAttribute("data-name") || (label ? label.textContent : field.name)).replace("*", "").trim();
  }
  function problem(field) {
    if (field.disabled) return "";
    if (field.type === "checkbox") return field.required && !field.checked ? "Tick this box to go on." : "";
    if (field.hasAttribute("data-problem")) return field.getAttribute("data-problem");   // set by get-started.js
    if (field.type === "file") {
      var file = field.files && field.files[0];
      if (!file) return field.required ? "Choose your resume file." : "";
      if (!/\.(pdf|doc|docx)$/i.test(file.name)) return "Use a PDF or Word file (.pdf, .doc or .docx).";
      var limit = Number(field.getAttribute("data-max-mb") || 5);
      return file.size > limit * 1024 * 1024 ? "That file is over " + limit + " MB. Save a smaller copy." : "";
    }
    var value = field.value.trim();
    if (!value) return field.required ? (field.getAttribute("data-empty") || "Fill in " + nameOf(field).toLowerCase() + ".") : "";
    if (field.type === "email" && !EMAIL.test(value)) return "Enter a full email address, like sam@example.com.";
    return "";
  }
  function show(field, message) {
    var id = field.id + "-error";
    var note = document.getElementById(id);
    var described = (field.getAttribute("aria-describedby") || "").split(" ").filter(function (x) { return x && x !== id; });
    if (message) {
      if (!note) {
        note = document.createElement("span");
        note.className = "error";
        note.id = id;
        (field.closest(".field") || field.parentNode).appendChild(note);
      }
      note.textContent = message;
      field.setAttribute("aria-invalid", "true");
      described.push(id);
    } else {
      if (note) note.remove();
      field.removeAttribute("aria-invalid");
    }
    if (described.length) field.setAttribute("aria-describedby", described.join(" "));
    else field.removeAttribute("aria-describedby");
  }
  function reveal(field) {
    var box = field.closest("details");
    if (box) box.open = true;
    field.focus({ preventScroll: true });
    field.scrollIntoView({ block: "center" });
  }
  Array.prototype.forEach.call(document.querySelectorAll("form[data-check]"), function (form) {
    form.noValidate = true;
    var summary = form.querySelector(".summary");
    form.addEventListener("submit", function (event) {
      var bad = [];
      Array.prototype.forEach.call(form.elements, function (field) {
        if (!field.id || !/^(INPUT|SELECT|TEXTAREA)$/.test(field.tagName) || field.type === "hidden") return;
        var message = problem(field);
        show(field, message);
        if (message) bad.push({ field: field, message: message });
      });
      summary.hidden = bad.length === 0;
      if (!bad.length) return;
      event.preventDefault();
      var list = summary.querySelector("ul");
      list.textContent = "";
      bad.forEach(function (item) {
        var row = document.createElement("li");
        var link = document.createElement("a");
        link.href = "#" + item.field.id;
        link.textContent = item.message;
        link.addEventListener("click", function (click) { click.preventDefault(); reveal(item.field); });
        row.appendChild(link);
        list.appendChild(row);
      });
      if (bad[0].field.closest("details")) reveal(bad[0].field);   // in a folded group: open it and go there
      else summary.focus();
    });
    ["input", "change"].forEach(function (type) {
      form.addEventListener(type, function (event) {
        var field = event.target;
        if (field.getAttribute("aria-invalid") === "true" && !problem(field)) show(field, "");
      });
    });
  });
})();
