// Is the shop ready, for real cards or for a try with test cards?
import { CLOSED, DAYS, REPORTS, SELLING } from "./settings.mjs";

export const isReport = (value) => typeof value === "string" && Object.hasOwn(REPORTS, value);

// The price in cents, or 0 when it is not decided.
export function centsOf(id) {
  const { dollars, placeholder } = REPORTS[id], cents = Math.round(dollars * 100);
  return !placeholder && typeof dollars === "number" && cents >= 50 && cents < 1e6 ? cents : 0;   // Stripe's least is 50 cents
}

// The two keys, and which kind they are. Both must be the same kind.
export function keys(env = process.env) {
  const secret = (env.STRIPE_SECRET_KEY || "").trim(), open = (env.STRIPE_PUBLISHABLE_KEY || "").trim();
  const kind = /^(?:sk|rk)_(live|test)_/.exec(secret)?.[1];
  return kind && open.startsWith(`pk_${kind}_`) ? { secret, open, real: kind === "live" } : null;
}

// The public website takes only real cards: with a test card, anyone could have a report for nothing.
export function ready(context) {
  const now = keys();
  return now && (now.real || context?.deploy?.context !== "production") ? now : null;
}

export const onSale = (id, now) => Boolean(now && REPORTS[id].sell === true && centsOf(id) && (SELLING === true || !now.real));

// The last day on which a report's price comes off a test, in words: "January 29, 2027". paid: the moment of the payment, in seconds.
export function lastDay(paid) {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: CLOSED.zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(paid * 1000);
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "long" }).format(Date.parse(day + "T00:00:00Z") + DAYS * 86400000);
}
