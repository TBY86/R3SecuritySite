// Get a quote: one short screen at a time, only the parts that fit what was ticked, a draft in the visitor's own browser, and the answers to check before sending.
// Without this file every question is on the page and the form still sends. quote.html says with data- words what belongs to what:
//   data-topic (a choice names a topic), data-adds (it adds one), data-fits (shown for these topics), data-unless (not with this one),
//   data-opens and data-opened-by (a follow-up question), data-note (a sentence that a choice shows), data-alone (a choice that stands alone)
(function () {
  "use strict";
  var KEY = "r3-quote";
  var all = function (selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); };
  var store = null;
  try {
    window.localStorage.setItem(KEY + "-test", "1");
    window.localStorage.removeItem(KEY + "-test");
    store = window.localStorage;
  } catch (error) { /* storage is off: the page then keeps nothing and does not say it does */ }

  // The thank-you page: the answers have been sent, so the draft goes.
  if (document.querySelector("[data-draft-sent]") && store) store.removeItem(KEY);

  var form = document.querySelector("form[data-quote]");
  if (!form) return;
  var wrap = form.closest(".quote"), where = wrap.querySelector(".where"), said = form.querySelector("[data-said]"), foot = form.querySelector("[data-foot]");
  var summary = form.querySelector(".summary"), answers = form.querySelector("[data-answers]"), keep = wrap.querySelector("[data-keep]");
  var screens = all(".screen", form), start = screens[0], you = document.getElementById("you"), send = document.getElementById("send");
  var now = null, checked = false;   // the screen on show, and whether the last one has been seen

  function fields(root) {
    return all("input, select, textarea", root).filter(function (field) { return field.type !== "hidden" && field.name !== "leave-empty"; });
  }
  function ticks(field) { return field.type === "checkbox" || field.type === "radio"; }
  function kept(field) { return !field.hasAttribute("data-not-kept"); }
  function picked(selector) { return all(selector, form).filter(function (field) { return field.checked && !field.disabled; }); }
  function isOn(screen) { return !screen.hasAttribute("data-off"); }
  function active() { return screens.filter(isOn); }

  // What fits. A part that does not fit keeps its answers in case it comes back, but they are not sent.
  function refresh() {
    var topics = picked("[data-topic]").map(function (field) { return field.getAttribute("data-topic"); });
    if (!topics.length) topics = ["help"];
    function has(names) { return names.split(" ").some(function (name) { return topics.indexOf(name) >= 0; }); }
    function set(box, on) { fields(box).forEach(function (field) { field.disabled = !on; }); }
    screens.forEach(function (screen) {   // in the order of the page: "Sign in" on the website adds the part after it
      var on = !screen.hasAttribute("data-fits") || has(screen.getAttribute("data-fits"));
      screen.toggleAttribute("data-off", !on);
      set(screen, on);
      if (on) picked("#" + screen.id + " [data-adds]").forEach(function (field) { topics.push(field.getAttribute("data-adds")); });
    });
    all(".question[data-fits]", form).forEach(function (box) {
      box.hidden = !has(box.getAttribute("data-fits"));
      if (box.hidden) set(box, false);
    });
    var opened = picked("[data-opens]").map(function (field) { return field.getAttribute("data-opens"); });
    all(".follow", form).forEach(function (box) {
      box.hidden = opened.indexOf(box.getAttribute("data-opened-by")) < 0 || (box.hasAttribute("data-unless") && has(box.getAttribute("data-unless")));
      if (box.hidden) set(box, false);
    });
    var notes = picked("[data-note]").map(function (field) { return field.getAttribute("data-note"); });
    all(".note p", form).forEach(function (note) { note.hidden = notes.indexOf(note.id) < 0; });
    // The parts of the form: behind you, here, still to come. Screens of one part count as one.
    var parts = [];
    active().forEach(function (screen) {
      var name = screen.getAttribute("data-section"), last = parts[parts.length - 1];
      if (!last || last.name !== name) parts.push(last = { name: name, here: false });
      last.here = last.here || screen === now;
    });
    var at = parts.findIndex(function (part) { return part.here; });
    where.textContent = "";
    parts.forEach(function (part, index) {
      var row = document.createElement("li");
      row.textContent = part.name;
      row.className = index < at ? "done" : index === at ? "here" : index === at + 1 ? "soon" : "";
      if (index === at) row.setAttribute("aria-current", "step");
      where.appendChild(row);
    });
  }

  // The draft
  function save() {
    if (!store) return;
    var draft = {};
    fields(form).forEach(function (field) {
      if (!kept(field)) return;
      if (ticks(field)) { if (field.checked) draft[field.id] = true; }
      else if (field.value) draft[field.id] = field.value;
    });
    try {
      if (Object.keys(draft).length) store.setItem(KEY, JSON.stringify({ answers: draft, screen: now.id }));
      else store.removeItem(KEY);
    } catch (error) { /* full: the form still sends */ }
  }
  function read() {
    try {
      var draft = JSON.parse(store.getItem(KEY));
      return draft && typeof draft.answers === "object" && draft.answers ? draft : null;
    } catch (error) { return null; }
  }
  // What is kept is what stands on the page. The browser may have put other things back by itself.
  function fill(draft) {
    fields(form).forEach(function (field) {
      var value = draft && kept(field) && Object.prototype.hasOwnProperty.call(draft.answers, field.id) ? draft.answers[field.id] : null;
      if (ticks(field)) field.checked = value === true;
      else field.value = typeof value === "string" ? value : "";
    });
  }

  // The answers, to check before sending
  function add(parent, tag, text, className) {
    var item = document.createElement(tag);
    if (text) item.textContent = text;
    if (className) item.className = className;
    parent.appendChild(item);
    return item;
  }
  function answerOf(question) {
    return fields(question).filter(function (field) { return !field.disabled && (!ticks(field) || field.checked); })
      .map(function (field) { return field.value.trim(); }).filter(Boolean).join("; ");
  }
  function row(rows, ask, answer, screen, question) {
    var line = add(rows, "div"), cell = (add(line, "dt", ask), add(line, "dd"));
    if (answer) add(cell, "span", answer);
    var change = add(cell, "button", answer ? "Change" : "Answer it", "link");
    change.type = "button";
    add(change, "span", ": " + ask, "hidden-text");
    change.addEventListener("click", function () { go(screen, question); });
  }
  // What was answered, part by part. What was left empty stands folded under it.
  function list() {
    var part = "", rows, empty = [];
    answers.textContent = "";
    active().forEach(function (screen) {
      if (screen === send) return;
      all(".question:not(.follow), .field:not(.question)", screen).forEach(function (question) {
        var answer = answerOf(question), ask = question.querySelector("legend, label").textContent.replace("*", "").trim();
        if (question.hidden) return;
        if (!answer) { empty.push([ask, "", screen, question]); return; }
        if (screen.getAttribute("data-section") !== part) {
          add(answers, "h3", part = screen.getAttribute("data-section"));
          rows = add(answers, "dl", "", "facts");
        }
        row(rows, ask, answer, screen, question);
      });
    });
    if (!empty.length) return;
    var fold = add(answers, "details", "", "extra");
    add(fold, "summary", "Left empty: " + empty.length);
    rows = add(fold, "dl", "", "facts");
    empty.forEach(function (one) { row.apply(null, [rows].concat(one)); });
  }

  // One screen at a time. Each is a step in the browser's history, so its Back button works too.
  function show(screen, at) {
    now = screen;
    if (screen === send) { checked = true; list(); }
    screens.forEach(function (one) { one.hidden = one !== screen; });
    foot.querySelector("[data-go=back]").hidden = screen === start;
    foot.querySelector("[data-go=next]").hidden = screen === send;
    var end = foot.querySelector("[data-go=end]");
    end.hidden = screen === send || (screen === you && !checked) || (screen === start && !checked);
    end.textContent = checked ? "Check my answers" : "Skip to the end";
    summary.hidden = true;
    refresh();
    if (!at) return;
    wrap.scrollIntoView({ block: "start", behavior: "instant" });
    if (at === true) screen.querySelector("h2").focus({ preventScroll: true });
    else {
      var fold = at.closest("details"), field = fields(at).filter(function (one) { return !one.disabled; });
      if (fold) fold.open = true;
      field = field.filter(function (one) { return one.checked; })[0] || field[0];
      field.focus({ preventScroll: true });
      at.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
  }
  function go(screen, at) {
    if (screen === now) return;
    said.textContent = "";
    history.pushState({ screen: screen.id, from: now.id }, "", "#" + screen.id);
    show(screen, at || true);
    save();
  }
  function back() {
    if (history.state && history.state.from) { history.back(); return; }
    var on = active(), before = on[on.indexOf(now) - 1] || start;
    history.replaceState({ screen: before.id }, "", before === start ? location.pathname + location.search : "#" + before.id);
    show(before, true);
    save();
  }
  function named(id) {
    var screen = id && document.getElementById(id);
    return screens.indexOf(screen) >= 0 && isOn(screen) ? screen : null;
  }
  window.addEventListener("popstate", function (event) {
    var state = event.state;
    if (state && state.windows && state.windows.length) return;   // a window over the page
    var screen = named(state && state.screen) || named(location.hash.slice(1)) || (location.hash || (state && !state.screen) ? null : start);
    if (!screen) screen = state && state.screen ? start : now;    // a part that no longer fits
    if (screen !== now) { said.textContent = ""; show(screen, true); save(); }
  });

  // Name and email are the two things needed: say so before the next screen, with the same words as on sending (js/site.js).
  function missing() {
    var bad = fields(you).filter(function (field) {
      var value = field.value.trim(), message = "";
      if (field.required && !value) message = field.getAttribute("data-empty");
      else if (field.type === "email" && value && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) message = "Enter a full email address, like sam@example.com.";
      var id = field.id + "-error", note = document.getElementById(id);
      if (!message) return false;
      if (!note) { note = add(field.closest(".field"), "span", "", "error"); note.id = id; }
      note.textContent = message;
      field.setAttribute("aria-invalid", "true");
      if ((field.getAttribute("aria-describedby") || "").split(" ").indexOf(id) < 0) field.setAttribute("aria-describedby", ((field.getAttribute("aria-describedby") || "") + " " + id).trim());
      return true;
    });
    if (bad.length) bad[0].focus();
    return bad.length > 0;
  }
  function next() {
    if (now === you && missing()) return;
    var on = active();
    go(on[on.indexOf(now) + 1]);
  }
  foot.addEventListener("click", function (event) {
    var button = event.target.closest("[data-go]"), way = button && button.getAttribute("data-go");
    if (way === "back") back();
    if (way === "next") next();
    if (way === "end" && !(checked && now === you && missing())) go(checked ? send : you);
  });

  form.addEventListener("change", function (event) {
    var field = event.target;
    if (field.type === "checkbox" && field.checked && field.name.slice(-2) === "[]") {
      all("input", field.closest(".choices")).forEach(function (other) {
        if (other !== field && (field.hasAttribute("data-alone") || other.hasAttribute("data-alone"))) other.checked = false;
      });
    }
    refresh();
    save();
  });
  form.addEventListener("input", function () { said.textContent = ""; save(); });

  // Enter in a box goes to the next screen. It never sends a half-filled form.
  form.addEventListener("keydown", function (event) {
    if (event.key !== "Enter" || event.isComposing || !event.target.matches("input")) return;
    event.preventDefault();
    if (now !== send) next();
  });

  // Sending: a missing name or email is on another screen, so its link goes there.
  summary.addEventListener("click", function (event) {
    var link = event.target.closest("a"), field = link && document.getElementById(link.hash.slice(1)), screen = field && field.closest(".screen");
    if (screen && screen !== now) go(screen, field.closest(".field"));
  }, true);

  // Empty answers stay out, and what was ticked for one question goes as one line.
  form.addEventListener("formdata", function (event) {
    var data = event.formData, names = [];
    data.forEach(function (value, name) { if (names.indexOf(name) < 0) names.push(name); });
    names.forEach(function (name) {
      if (name === "leave-empty") return;
      var given = data.getAll(name).map(function (value) { return String(value).trim(); }).filter(Boolean);
      if (given.length) data.set(name, given.join("; "));
      else data.delete(name);
    });
  });

  keep.querySelector("[data-erase]").addEventListener("click", function () {
    if (!window.confirm("Erase all your answers on this page?")) return;
    fill(null);
    if (store) store.removeItem(KEY);
    all(".error", form).forEach(function (note) { note.remove(); });
    all("[aria-invalid]", form).forEach(function (field) { field.removeAttribute("aria-invalid"); });
    all(".extra", form).forEach(function (fold) { fold.open = false; });
    checked = false;
    history.replaceState({ screen: start.id }, "", location.pathname + location.search);
    show(start, true);
    said.textContent = "Erased. This browser keeps nothing you typed here.";
  });

  if (!store) keep.querySelector("[data-kept]").textContent = "Your browser does not let this page keep your answers. Please finish in one sitting, or send what you have.";
  function open() {
    var draft = store && read(), state = history.state;
    if (store) fill(draft);
    refresh();
    var screen = draft && (named(location.hash.slice(1)) || (state && state.windows && named(draft.screen))) || start;
    checked = screen === send;
    if (!state && !document.getElementById(location.hash.slice(1) || "none")) history.replaceState({ screen: screen.id }, "");
    if (screen === start && screens.some(function (one) { return "#" + one.id === location.hash; })) history.replaceState({ screen: start.id }, "", location.pathname + location.search);
    show(screen, screen !== start && !(state && state.windows));
    if (draft) said.textContent = "Your answers from last time are back.";
  }
  open();
  where.hidden = foot.hidden = keep.hidden = false;
  window.addEventListener("pageshow", function (event) {
    if (!store) { refresh(); return; }
    if (event.persisted && !read()) {   // sent, or erased in another tab: a fresh form
      fill(null);
      checked = false;
      history.replaceState({ screen: start.id }, "", location.pathname + location.search);
      show(start);
    } else { fill(read()); refresh(); if (now === send) list(); }   // some browsers put old answers back after this script has run
  });
})();
