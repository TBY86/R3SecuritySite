// Get my quote: opens follow-up questions, counts answers, makes files small enough to send and keeps a draft in the visitor's own browser.
// Without this file every question is on show and the form still sends.
(function () {
  "use strict";
  var KEY = "serviceapp-quote";
  var all = function (selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); };
  var store = null;
  try {
    window.localStorage.setItem(KEY + "-test", "1");
    window.localStorage.removeItem(KEY + "-test");
    store = window.localStorage;
  } catch (error) { /* storage is off: the page then keeps nothing and does not say it does */ }

  // The thank-you page: the answers have been sent, so the draft goes.
  if (document.querySelector("[data-draft-sent]") && store) store.removeItem(KEY);

  var form = document.querySelector("form[data-draft]");
  if (!form) return;
  var progress = form.querySelector(".progress");
  var status = progress.querySelector("[role=status]");
  var questions = all(".question", form);
  var fileFields = all("input[type=file]", form);
  var ready = new Map(), working = new Map();   // file field: the file to send, and the one being made smaller
  var MB = 1000000, ONE_FILE = MB, ALL_FILES = 2.5 * MB, PICTURE_AIM = 300000;

  function fields(root) {
    return all("input, select, textarea", root).filter(function (field) {
      return field.type !== "hidden" && field.name !== "leave-empty";
    });
  }
  function filled(field) {
    return !field.disabled && (field.type === "checkbox" ? field.checked : field.value.trim() !== "");
  }

  // A follow-up box is on show while a choice that opens it is picked. Closed boxes keep their text but are not sent.
  function refresh() {
    var open = [];
    all("[data-opens]", form).forEach(function (choice) {
      if (choice.checked || choice.selected) open = open.concat(choice.getAttribute("data-opens").split(" "));
    });
    all(".follow", form).forEach(function (box) {
      box.hidden = open.indexOf(box.id) < 0;
      fields(box).forEach(function (field) { field.disabled = box.hidden; });
    });
    var done = questions.filter(function (question) { return fields(question).some(filled); });
    checkTotal();
    all(".group", form).forEach(function (group) {
      var here = questions.filter(function (question) { return group.contains(question); });
      var answered = here.filter(function (question) { return done.indexOf(question) >= 0; });
      group.querySelector(".count span").textContent = ", " + answered.length + " of " + here.length + " answered";
    });
    progress.querySelector("strong").textContent = done.length + " of " + questions.length + " answered";
    progress.querySelector("progress").value = done.length;
  }

  // Files. Netlify takes 8 MB in one send and few megabytes a month, so pictures are drawn again, smaller, in the browser.
  // Drawing a photo again also drops what is hidden in it, such as where it was taken. Nothing leaves the page until Send.
  function sizeOf(bytes) { return bytes < MB ? Math.ceil(bytes / 1000) + " KB" : (bytes / MB).toFixed(1) + " MB"; }

  function draw(picture, longSide, type, quality) {
    var scale = Math.min(1, longSide / Math.max(picture.width, picture.height));
    var canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(picture.width * scale));
    canvas.height = Math.max(1, Math.round(picture.height * scale));
    var pen = canvas.getContext("2d");
    pen.imageSmoothingQuality = "high";
    if (type === "image/jpeg") { pen.fillStyle = "#fff"; pen.fillRect(0, 0, canvas.width, canvas.height); }
    pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
    return new Promise(function (done) { canvas.toBlob(done, type, quality); });
  }

  // Tries each step until the picture is small enough. A browser that cannot write WebP gives a PNG instead.
  async function shrink(picture, steps) {
    var best = null;
    for (var i = 0; i < steps.length && !(best && best.size <= PICTURE_AIM); i++) {
      var blob = await draw(picture, steps[i][0], steps[i][1], steps[i][2]);
      if (blob && (!best || blob.size < best.size)) best = blob;
    }
    return best;
  }
  var JPEG = "image/jpeg", PNG = "image/png", WEBP = "image/webp";
  var PHOTO_STEPS = [[1600, JPEG, 0.82], [1600, JPEG, 0.7], [1600, JPEG, 0.55], [1280, JPEG, 0.6], [1000, JPEG, 0.55]];
  var LOGO_STEPS = [[1600, PNG], [1600, WEBP, 0.9], [1000, PNG], [1000, WEBP, 0.85], [600, PNG]];

  // Gives back the file to send, or throws an Error whose message is for the visitor.
  async function prepare(field, file) {
    var kind = (/\.([a-z0-9]+)$/i.exec(file.name) || ["", ""])[1].toLowerCase();
    var photo = field.name.indexOf("b16-") === 0;
    var allowed = photo ? /^(jpe?g|png|webp|hei[cf])$/ : field.name.indexOf("b13-") === 0 ? /^pdf$/ : /^(jpe?g|png|webp|svg|pdf|hei[cf])$/;
    if (!allowed.test(kind)) throw new Error("That kind of file does not work here. Use " + (photo ? "a JPG, PNG or WebP picture." : allowed.test("svg") ? "a PNG, JPG, WebP, SVG or PDF." : "a PDF."));
    if (kind === "pdf" || kind === "svg") {
      if (file.size > ONE_FILE) throw new Error("That file is " + sizeOf(file.size) + ", and the limit is 1 MB. I can get it from you later.");
      var start = await file.slice(0, 100000).text();
      if (start.indexOf(kind === "pdf" ? "%PDF-" : "<svg") < 0) throw new Error("That does not look like a real " + kind.toUpperCase() + " file.");
      return file;
    }
    if (file.size > 40 * MB) throw new Error("That picture is " + sizeOf(file.size) + ". Choose one under 40 MB.");
    var picture;
    try {
      picture = await window.createImageBitmap(file, { imageOrientation: "from-image" });
    } catch (error) {
      throw new Error(/^hei/.test(kind) ? "Your browser cannot open HEIC photos. Save it as a JPG and add that." : "That picture could not be opened. Try saving it as a JPG.");
    }
    var clear = !photo && /^(png|webp)$/.test(kind);   // a logo may have a see-through background
    if (clear && file.size <= PICTURE_AIM && Math.max(picture.width, picture.height) <= 1600) return file;
    var small = await shrink(picture, clear ? LOGO_STEPS : PHOTO_STEPS);
    picture.close();
    if (!small || small.size > ONE_FILE) throw new Error("That picture could not be made small enough. I can get it from you later.");
    return new File([small], file.name.replace(/\.[^.]+$/, "") + { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" }[small.type], { type: small.type });
  }

  function note(field, text, bad) {
    var box = field.parentNode.querySelector(".file-note"), words = box.querySelector("span");
    words.className = bad ? "error" : "small";
    words.textContent = text;
    box.querySelector("button").hidden = !field.files.length;
  }
  // A message in data-problem holds the form back (see site.js).
  function setProblem(field, message) {
    if (field.getAttribute("data-problem") === message) return;
    field.setAttribute("data-problem", message);
    if (!message && field.getAttribute("aria-invalid")) field.dispatchEvent(new Event("input", { bubbles: true }));
  }
  function forget(field) {
    field.value = "";
    ready.delete(field);
    working.delete(field);
    setProblem(field, "");
    note(field, "");
  }
  function total(except) {
    return fileFields.reduce(function (sum, field) {
      return sum + (field !== except && !field.disabled && ready.has(field) ? ready.get(field).size : 0);
    }, 0);
  }
  // Opening a closed question again can bring files back over the limit.
  function checkTotal() {
    var used = fileFields.filter(function (field) { return !field.disabled && ready.has(field); });
    var over = total() > ALL_FILES;
    fileFields.forEach(function (field) {
      if (!working.has(field)) setProblem(field, over && field === used[used.length - 1] ? "Your files are " + sizeOf(total()) + " together, and the limit is 2.5 MB. Remove one." : "");
    });
  }
  async function take(field) {
    var file = field.files[0], turn = {}, result, wrong = "";
    if (!file) { forget(field); refresh(); return; }
    ready.delete(field);
    working.set(field, turn);
    setProblem(field, "Your file is still being made ready. Press Send again in a moment.");
    note(field, "Getting it ready.");
    try {
      result = await prepare(field, file);
      if (total(field) + result.size > ALL_FILES) wrong = "With this one, your files would be over 2.5 MB together. I can get it from you later.";
    } catch (error) {
      wrong = error.message;
    }
    if (working.get(field) !== turn) return;   // removed or changed meanwhile
    if (wrong) {
      forget(field);
      note(field, file.name + " was not added. " + wrong, true);
    } else {
      var holder = new DataTransfer();
      holder.items.add(result);
      field.files = holder.files;
      ready.set(field, field.files[0]);
      working.delete(field);
      note(field, result.name + ", " + sizeOf(result.size) + (result.size < file.size ? " (it was " + sizeOf(file.size) + ")" : ""));
    }
    refresh();
  }
  fileFields.forEach(function (field) {
    var box = document.createElement("div"), words = document.createElement("span"), remove = document.createElement("button");
    box.className = "file-note";
    words.setAttribute("role", "status");
    remove.type = "button";
    remove.className = "btn btn-line";
    remove.hidden = true;
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", "Remove the file from: " + field.labels[0].textContent);
    remove.addEventListener("click", function () { forget(field); refresh(); field.focus(); });
    box.append(words, remove);
    field.parentNode.appendChild(box);
    field.addEventListener("change", function () { take(field); });
  });

  function save() {
    if (!store) return;
    var draft = {};
    fields(form).forEach(function (field) {
      if (field.type === "file" || field.hasAttribute("data-not-kept")) return;
      if (field.type === "checkbox" ? field.checked : field.value) draft[field.name] = field.type === "checkbox" ? true : field.value;
    });
    try { store.setItem(KEY, JSON.stringify(draft)); } catch (error) { /* full: the form still sends */ }
  }

  function restore() {
    var draft = null;
    try { draft = store && JSON.parse(store.getItem(KEY)); } catch (error) { store.removeItem(KEY); }
    if (!draft || !Object.keys(draft).length) return;
    fields(form).forEach(function (field) {
      if (field.type === "file" || field.hasAttribute("data-not-kept") || !Object.prototype.hasOwnProperty.call(draft, field.name)) return;
      if (field.type === "checkbox") field.checked = draft[field.name] === true;
      else field.value = draft[field.name];
    });
    status.textContent = "Your answers from last time are back.";
  }

  form.addEventListener("input", function () { status.textContent = ""; refresh(); save(); });
  form.addEventListener("change", function () { refresh(); save(); });

  // Enter in a one-line box would send a half-filled form by accident.
  form.addEventListener("keydown", function (event) {
    if (event.key === "Enter" && event.target.matches("input:not([type=file])")) event.preventDefault();
  });

  // Leave out empty answers, so the email holds only what was answered.
  form.addEventListener("formdata", function (event) {
    fields(form).forEach(function (field) {
      if (!filled(field)) event.formData.delete(field.name);
    });
  });

  all("[data-next]", form).forEach(function (button) {
    button.hidden = false;
    button.addEventListener("click", function () {
      var group = button.closest(".group"), next = group.nextElementSibling;
      group.open = false;
      next.open = true;
      next.querySelector("summary").focus({ preventScroll: true });
      next.scrollIntoView();
    });
  });

  progress.querySelector("[data-erase]").addEventListener("click", function () {
    if (!window.confirm("Erase everything you typed on this page?")) return;
    form.reset();
    fileFields.forEach(forget);
    if (store) store.removeItem(KEY);
    refresh();
    status.textContent = "Erased. This browser keeps nothing you typed here.";
  });

  if (!store) progress.querySelector("[data-kept]").textContent = "Your browser does not let this page keep your answers. Please finish in one sitting, or send what you have.";
  restore();
  refresh();
  progress.hidden = false;
  window.addEventListener("pageshow", function () {   // the browser may have put answers and files back by itself
    fileFields.forEach(function (field) { if (field.files[0] && field.files[0] !== ready.get(field)) take(field); });
    refresh();
  });
})();
