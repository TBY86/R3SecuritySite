// Buying a report's PDF, in a window over the report (js/site.js makes the windows). Reading is free and needs none of this. Without this script the button leads to Contact.
// Stripe's script comes only when a pay window opens. The server sets the price: netlify/shop/settings.mjs.
(function () {
  "use strict";
  var STRIPE = "https://js.stripe.com/endive/stripe.js";   // same release as VERSION in netlify/shop/stripe.mjs
  var SAY = {
    email: "Enter a full email address, like sam@example.com.",
    funds: "The bank says there is not enough money on this card. Nothing was charged. Try another card.",
    expired: "This card has expired. Nothing was charged. Try another card.",
    code: "The security code is not right. Nothing was charged. Check it and try again.",
    zip: "The ZIP code does not match the card. Nothing was charged. Check it and try again.",
    declined: "The bank said no to this card. Nothing was charged. Try another card, or ask your bank.",
    bank: "The bank could not check that it is you. Nothing was charged. Try again, or use another card.",
    country: "For now I sell only to buyers with a billing address in the United States. Nothing was charged.",
    again: "The card form was open too long. Nothing was charged. Press the button again.",
    unsure: "The answer got lost on the way, so I can’t tell yet if you paid. Press the button to ask again. You are not charged twice.",
    trouble: "Something went wrong on my side. Nothing was charged. Try again in a few minutes.",
    many: "Too many tries. Wait a minute, then press the button again.",
    form: "The card form did not open. A blocker in your browser or a weak connection can stop it.",
    shop: "I can’t reach the shop right now. Check your connection.",
    file: "The file did not come. Your payment is safe. Press the button again.",
    returned: "This payment was given back or is in question at the bank, so the file is closed.",
    no: "I can’t find this payment.",
    later: "The PDF is not for sale yet.",
    notYet: "The PDF is not for sale yet. Write to me about it."
  };
  var links = document.querySelectorAll("a[data-window^='buy-']");
  var form = document.getElementById("pay-form"), done = document.getElementById("pay-done");
  if (!links.length || !form || !done || !window.HTMLDialogElement || !window.fetch) return;
  var orders = {};        // report: its pay window and what stands in it
  var shop = null, shopAt = 0;
  var stripe = null, script = null;
  var checking = false;   // the bank is asking the buyer something

  // The order is kept in this browser tab only, so a reload or a lost connection never costs a second payment.
  function kept(id) {
    try { return JSON.parse(sessionStorage.getItem("report " + id)); } catch (none) { return null; }
  }
  function keep(id, order) {
    try {
      if (order) sessionStorage.setItem("report " + id, JSON.stringify(order));
      else sessionStorage.removeItem("report " + id);
    } catch (none) { /* the browser keeps nothing: the order lives as long as the page */ }
    orders[id].order = order;
  }

  function dollars(cents) { return "$" + (cents / 100).toFixed(cents % 100 ? 2 : 0); }
  // "Saturday at 9:21 PM", on the visitor's own clock. The zone is named when that clock is not the shop's.
  function opening(moment) {
    var at = new Date(Math.ceil(moment / 60000) * 60000);   // never a minute too early
    function told(options) { return new Intl.DateTimeFormat("en-US", options).format(at); }
    var clock = { weekday: "long", hour: "numeric", minute: "2-digit" };
    var here = told(clock), shop = told({ weekday: "long", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });
    var zone = here === shop ? "" : new Intl.DateTimeFormat("en-US", { hour: "numeric", timeZoneName: "long" }).formatToParts(at).filter(function (part) { return part.type === "timeZoneName"; }).map(function (part) { return ", " + part.value; }).join("");
    return told({ weekday: "long" }) + " at " + told({ hour: "numeric", minute: "2-digit" }) + zone;
  }
  function wait(time) { return new Promise(function (go) { setTimeout(go, time); }); }
  function post(address, body) {
    return fetch(address, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), credentials: "omit", cache: "no-store" });
  }

  // Prices and hours. Asked again after a minute.
  function askShop() {
    if (!shop || Date.now() - shopAt > 60000) {
      shopAt = Date.now();
      shop = fetch("/shop/info", { cache: "no-store" }).then(function (reply) {
        if (!reply.ok) throw new Error("shop");
        return reply.json();
      });
      shop.catch(function () { shop = null; });
    }
    return shop;
  }

  function getStripe(key) {
    if (stripe) return Promise.resolve(stripe);
    if (!script) {
      script = new Promise(function (good, bad) {
        var tag = document.createElement("script");
        tag.src = STRIPE;
        tag.onload = good;
        tag.onerror = function () { tag.remove(); script = null; bad(new Error("form")); };
        document.head.appendChild(tag);
      });
    }
    return script.then(function () { return (stripe = stripe || window.Stripe(key)); });
  }

  // The card form in the site's own colors and letters. They are read from the page, so css/brand.css stays the one place for them.
  function look(box) {
    var style = getComputedStyle(box), color = function (name) { return style.getPropertyValue(name).trim(); };
    var ink = color("--ink"), field = { border: "2px solid " + color("--field-line"), boxShadow: "none", padding: "11px 13px" };
    return {
      theme: "flat", labels: "above", disableAnimations: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      variables: { fontFamily: "Barlow, system-ui, sans-serif", fontSizeBase: "17px", fontLineHeight: "1.4", borderRadius: "0px", spacingUnit: "4px", colorPrimary: ink, colorText: ink, colorTextSecondary: color("--muted"), colorTextPlaceholder: color("--muted"), colorBackground: color("--white"), colorDanger: color("--error"), fontVariantLigatures: "none" },
      rules: {
        ".Input": field,
        ".Input:focus": { border: "2px solid " + ink, boxShadow: "none", outline: "2px solid " + ink, outlineOffset: "2px" },
        ".Input--invalid": { border: "2px solid " + color("--error"), boxShadow: "none" },
        ".Label": { fontWeight: "600", fontSize: "17px", color: ink },
        ".Error": { fontWeight: "600", fontSize: "17px" }
      }
    };
  }
  function letters() {
    return [["400", "400"], ["500", "500"], ["600", "600"]].map(function (one) {
      return { family: "Barlow", src: "url(" + location.origin + "/fonts/barlow-" + one[0] + ".woff2)", weight: one[1], display: "swap" };
    });
  }

  function prices(place, cents) {   // every price in the words comes from the server
    Array.prototype.forEach.call(place.querySelectorAll("[data-price]"), function (item) { item.textContent = dollars(cents); });
  }
  function clear(item) { while (item.firstChild) item.removeChild(item.firstChild); }
  function say(place, words) {
    var line = place.querySelector(".buy-say");
    line.textContent = words || "";
    if (words) line.scrollIntoView({ block: "nearest", behavior: "instant" });
  }
  function plain(o, words, again) {   // words in place of the form, and a way on
    var line = document.createElement("p"), more = document.createElement("p"), write = document.createElement("a");
    clear(o.place);
    line.textContent = words;
    line.setAttribute("role", "status");
    o.place.appendChild(line);
    write.href = "/contact.html?about=" + encodeURIComponent(o.name + " report");
    write.textContent = "Write to me";
    write.target = "_blank";
    write.rel = "noopener";
    if (again) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "btn btn-ink";
      button.textContent = "Try again";
      button.addEventListener("click", function () { o.body.focus(); start(o); });
      more.appendChild(button);
      more.appendChild(document.createTextNode(" "));
      write.className = "btn btn-line";
    }
    more.className = "actions";
    more.appendChild(write);
    o.place.appendChild(more);
  }

  // PAID: the same window hands over the file.
  function paid(o, order, quiet) {
    keep(o.id, { payment: order.payment, secret: order.secret, until: order.until, price: order.price });
    drop(o);
    clear(o.place);
    o.place.appendChild(done.content.cloneNode(true));
    if (order.until) {
      o.place.querySelector("[data-until]").textContent = order.until;
      prices(o.place, order.price);
    } else o.place.querySelector("[data-offer]").remove();
    var button = o.place.querySelector("button"), busy = false;
    button.addEventListener("click", function () {
      if (busy) return;
      busy = true;
      button.setAttribute("aria-disabled", "true");
      button.textContent = "Getting the file…";
      say(o.place);
      post("/shop/download", { report: o.id, payment: order.payment, secret: order.secret }).then(function (reply) {
        if (reply.ok && reply.headers.get("content-type") === "application/pdf") return reply.blob().then(function (file) { save(file, "R3Security-" + o.id + ".pdf"); });
        if (reply.status === 429) return say(o.place, SAY.many);
        return reply.json().then(function (told) { say(o.place, SAY[told.state === "returned" || told.state === "no" ? told.state : "file"]); });
      }).catch(function () { say(o.place, SAY.file); }).then(function () {
        busy = false;
        button.removeAttribute("aria-disabled");
        button.textContent = "Download the PDF";
      });
    });
    if (!quiet && o.box.open) { o.body.scrollTop = 0; o.place.querySelector("h3").focus({ preventScroll: true }); }
  }
  function save(file, name) {
    var link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = name;
    link.hidden = true;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(link.href); }, 60000);
  }

  // THE FORM
  function busy(o, words) {
    o.busy = Boolean(words);
    var button = o.form.querySelector("button");
    button.textContent = words || (o.order ? "Ask again" : "Pay " + dollars(o.price));
    if (o.busy) button.setAttribute("aria-disabled", "true");
    else button.removeAttribute("aria-disabled");
    o.form.querySelector(".buy-card").hidden = Boolean(o.order) && !o.busy;   // nothing to fill in while the answer to a payment is missing
    o.form.setAttribute("aria-busy", String(o.busy));
    o.email.readOnly = o.busy || Boolean(o.order);
  }
  function wrongEmail(o, words) {
    var note = o.form.querySelector("#buy-email-error-" + o.id);
    if (note) note.remove();
    o.email.removeAttribute("aria-invalid");
    o.email.setAttribute("aria-describedby", o.hint);
    if (!words) return;
    note = document.createElement("span");
    note.className = "error";
    note.id = "buy-email-error-" + o.id;
    note.textContent = words;
    o.email.parentNode.appendChild(note);
    o.email.setAttribute("aria-invalid", "true");
    o.email.setAttribute("aria-describedby", o.hint + " " + note.id);
    o.email.focus();
  }
  function build(o) {
    clear(o.place);
    o.place.appendChild(form.content.cloneNode(true));
    o.form = o.place.querySelector("form");
    o.email = o.form.querySelector("input");
    o.hint = "buy-email-hint-" + o.id;
    o.form.querySelector(".hint").id = o.hint;
    o.email.id = "buy-email-" + o.id;
    o.form.querySelector("label").htmlFor = o.email.id;
    o.email.setAttribute("aria-describedby", o.hint);
    o.email.addEventListener("input", function () { if (o.email.getAttribute("aria-invalid")) wrongEmail(o); });
    o.form.addEventListener("submit", function (event) {
      event.preventDefault();
      if (!o.busy) press(o);
    });
  }
  function price(o, cents) {
    o.price = cents;
    prices(o.place, cents);
    if (o.elements) o.elements.update({ amount: cents });
    if (!o.busy) busy(o);
  }

  // Opens the pay window's inside: paid already, a payment whose answer was lost, or the form.
  function start(o) {
    var order = o.order || kept(o.id);
    if (o.busy || (o.form && o.card && o.order)) return;
    if (order && order.secret && !order.token) { if (!o.place.querySelector(".buy-done")) paid(o, order, true); return; }
    if (!o.form) plain(o, "One moment…");
    askShop().then(function (now) {
      if (o.busy) return;
      if (!order && now.later && now.later.indexOf(o.id) >= 0) { drop(o); return plain(o, SAY.later); }
      if (!order && now.opens) { drop(o); return plain(o, "The checkout opens again " + opening(now.opens) + "."); }
      if (!now.key || !now.reports[o.id]) { drop(o); return plain(o, SAY.notYet); }
      if (!o.form) build(o);
      if (order) { o.order = order; o.email.value = order.email; }
      price(o, order ? order.shown : now.reports[o.id]);
      if (order) say(o.form, SAY.unsure);
      if (o.card) return;
      return getStripe(now.key).then(function (stripe) {
        if (o.card || !o.form) return;
        o.elements = stripe.elements({ mode: "payment", amount: o.price, currency: "usd", allowedPaymentMethodTypes: ["card"], locale: "en", appearance: look(o.box), fonts: letters() });
        o.card = o.elements.create("payment", {
          layout: "tabs",
          fields: { billingDetails: { email: "never" } },   // asked above
          defaultValues: { billingDetails: { address: { country: "US" } } },
          wallets: { applePay: "never", googlePay: "never", link: "never" },
          terms: { card: "never" }
        });
        var card = o.card;
        card.on("loaderror", function () {
          setTimeout(function () { if (!o.order && o.card === card) { drop(o); plain(o, SAY.form, true); } }, 0);   // after Stripe is done with it
        });
        o.card.mount(o.form.querySelector(".buy-card"));
      });
    }).catch(function (problem) {
      if (o.busy) return;
      drop(o);
      plain(o, SAY[problem.message === "form" ? "form" : "shop"], true);
    });
  }
  function drop(o) {
    var card = o.card;
    o.card = o.elements = o.form = null;
    try { if (card) card.destroy(); } catch (gone) { /* Stripe has taken it away already */ }
  }

  // "Pay": the card form's own check, one confirmation token, then the server.
  function press(o) {
    if (o.order) return send(o, o.order);   // the answer was lost: ask about the same payment, never start another
    o.checked = "";
    var email = o.email.value.trim();
    say(o.form);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return wrongEmail(o, SAY.email);
    if (!o.card) return;
    busy(o, "One moment…");
    o.elements.submit().then(function (checked) {
      if (checked.error) return checked.error.type === "validation_error" ? "" : SAY.trouble;   // the card form shows its own mistakes
      return stripe.createConfirmationToken({ elements: o.elements, params: { payment_method_data: { billing_details: { email: email } } } }).then(function (made) {
        if (made.error) return /^(card|validation)_error$/.test(made.error.type) ? made.error.message : SAY.trouble;
        keep(o.id, { token: made.confirmationToken.id, email: email, shown: o.price });
        return null;
      });
    }).catch(function () { return SAY.trouble; }).then(function (words) {
      if (words === null) return send(o, o.order);
      busy(o);
      say(o.form, words);
    });
  }
  function send(o, order) {
    busy(o, "Paying…");
    say(o.form);
    var body = { report: o.id, email: order.email, token: order.token, shown: order.shown };
    function go(left) {
      return post("/shop/pay", body).then(function (reply) {
        if (reply.status === 429) return { state: "many" };
        return reply.json();
      }).catch(function () {
        return left ? wait(1500).then(function () { return go(left - 1); }) : { state: "unsure" };
      });
    }
    return go(2).then(function (told) { return answered(o, told); });
  }
  function answered(o, told) {
    var open = { "not-yet": 1, closed: 1 };
    if (told.state === "paid") return paid(o, told);
    if (told.state === "check") return check(o, told);
    if (told.state === "unsure" || told.state === "many") {   // the order stays, so the next press asks about the same one
      busy(o);
      return say(o.form, SAY[told.state]);
    }
    keep(o.id, null);   // from here on nothing was charged
    if (open[told.state]) { o.busy = false; shop = null; drop(o); return start(o); }
    busy(o);
    if (told.state === "price") {
      shop = null;
      price(o, told.price);
      return say(o.form, "The price is now " + dollars(told.price) + ". Nothing was charged. Press the button if that is fine.");
    }
    say(o.form, told.state === "declined" ? SAY[told.why] || SAY.declined : SAY[told.state] || SAY.trouble);
  }

  // THE BANK'S CHECK. Stripe shows it on the page itself, and an open window lies over everything on the page.
  // So the windows step aside for the check, and come back in the same order.
  function aside() {
    var open = Array.prototype.slice.call(document.querySelectorAll("dialog.window[open]")).sort(function (a, b) { return a.getAttribute("data-number") - b.getAttribute("data-number"); });
    var left = open.length;
    function quiet(event) { if (event.target.matches && event.target.matches("dialog.window")) event.stopImmediatePropagation(); }   // js/site.js need not know
    function hold(event) { if (event.key === "Escape") { event.preventDefault(); event.stopImmediatePropagation(); } }
    function count(event) { left = event.detail.open; }   // the buyer went back with the browser's button
    window.addEventListener("close", quiet, true);
    window.addEventListener("keydown", hold, true);
    document.addEventListener("windows", count);
    open.forEach(function (box) { box.close(); });
    return function () {
      document.removeEventListener("windows", count);
      window.removeEventListener("keydown", hold, true);
      open.slice(0, left).forEach(function (box) { box.showModal(); });
      setTimeout(function () { window.removeEventListener("close", quiet, true); }, 0);
    };
  }
  function check(o, told) {
    if (checking || o.checked === o.order.token) {   // the bank was asked once already
      busy(o);
      return say(o.form, SAY.unsure);
    }
    checking = true;
    busy(o, "Your bank is checking…");
    var back = null, order = o.order;
    return askShop().then(function (now) { return getStripe(now.key); }).then(function () {
      back = aside();
      return stripe.handleCardAction(told.secret);
    }).catch(function () { return {}; }).then(function (result) {
      var intent = result.paymentIntent || (result.error && result.error.payment_intent);
      if (back) back();
      checking = false;
      if (intent && (intent.status === "requires_payment_method" || intent.status === "canceled")) {
        answered(o, { state: "bank" });
        return o.form.querySelector("button").focus();
      }
      o.checked = order.token;   // asked once, whatever came of it
      return send(o, order);   // the bank said yes, or its answer got lost. The server finishes the payment: no money has moved until then
    });
  }

  Array.prototype.forEach.call(links, function (link) {
    var box = document.getElementById(link.getAttribute("data-window"));
    if (!box) return;
    var id = box.id.slice(4), report = link.closest("dialog");
    if (!orders[id]) orders[id] = { id: id, name: box.getAttribute("data-report"), report: report, box: box, body: box.querySelector(".window-body"), place: box.querySelector(".buy-place"), links: [], ask: link.textContent, contact: link.getAttribute("href"), order: null };
    orders[id].links.push(link);
  });
  // The buttons over and under a report: they sell the PDF, say when the checkout opens again, or lead to Contact while nothing is sold.
  function sign(o) {
    askShop().catch(function () { return { reports: {} }; }).then(function (now) {
      var mine = kept(o.id), paid = Boolean(mine && mine.secret), price = now.reports[o.id], sold = Boolean(price || mine), here = document.getElementById("contact");
      var later = !sold && Boolean(now.later && now.later.indexOf(o.id) >= 0);
      o.links.forEach(function (link) {
        var place = link.closest(".buy-go");
        link.textContent = paid ? "Download the PDF" : !sold ? o.ask : now.opens && !mine ? "Opens again " + opening(now.opens) : "Download the PDF" + (price ? ", " + dollars(price) : "");
        link.href = sold ? "/reports/" + o.id + ".html#" + o.box.id : o.contact;   // a new tab goes to the right place too
        if (sold) link.setAttribute("data-window", o.box.id);
        else if (here && here.matches("dialog")) link.setAttribute("data-window", "contact");
        else link.removeAttribute("data-window");
        var away = o.report && (!sold && !link.hasAttribute("data-window") || o.report.getAttribute("data-number") === "2");   // as js/site.js does it
        link.toggleAttribute("data-leaves", Boolean(away));
        if (away) { link.target = "_blank"; link.rel = "noopener"; }
        else { link.removeAttribute("target"); link.removeAttribute("rel"); }
        link.parentNode.hidden = later;
        place.querySelector("[data-later]").hidden = !later;
        place.querySelector("[data-offer]").hidden = !price || paid;
        if (price) prices(place, price);
      });
    });
  }
  function lookAgain() {
    Object.keys(orders).forEach(function (id) {
      var o = orders[id];
      if (o.box.open) start(o);
      if (!o.report || o.report.open) sign(o);   // on the report's own page the buttons are always in sight
    });
  }
  document.addEventListener("windows", function () { if (!checking) lookAgain(); });
  ["pointerover", "focusin"].forEach(function (type) { document.addEventListener(type, function () { askShop().catch(function () {}); }, { once: true }); });   // so the answer is there before the first window opens
  lookAgain();   // a reload, or an address that names the window
})();
