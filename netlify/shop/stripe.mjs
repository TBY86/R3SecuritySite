// Stripe's API, by its web address. No package. docs.stripe.com/api
const ADDRESS = "https://api.stripe.com/v1/";
const VERSION = "2026-12-16.endive";   // js/pay.js loads the browser half of the same release: change both together
const PATIENCE = 12000;

export class StripeProblem extends Error {
  constructor(status, error = {}, request = "") {
    super("Stripe said no");
    Object.assign(this, { status, code: error.code || error.type || "", decline: error.decline_code || "", card: error.type === "card_error", request });
  }
  // True when Stripe may have done the work, or can do it yet: ask again with the same key.
  get unsure() { return this.status === 0 || this.status === 409 || this.status === 429 || this.status >= 500; }
}

async function once(key, method, path, fields, sameKey) {
  const headers = { Authorization: `Bearer ${key}`, "Stripe-Version": VERSION };
  if (fields) headers["Content-Type"] = "application/x-www-form-urlencoded";
  if (sameKey) headers["Idempotency-Key"] = sameKey;
  let response, body;
  try {
    response = await fetch(ADDRESS + path, { method, headers, body: fields && new URLSearchParams(fields), signal: AbortSignal.timeout(PATIENCE), redirect: "error" });
    body = await response.json();
  } catch {
    throw new StripeProblem(0, { code: "no_answer" });
  }
  if (!response.ok) throw new StripeProblem(response.status, body?.error, response.headers.get("request-id") || "");
  if (response.headers.get("idempotent-replayed") === "true" && body.object === "payment_intent") return payment(key, body.id);   // the first answer again: ask how it stands now
  return body;
}

// may: asked before every new try. When it says no, a payment is not sent again.
async function ask(all, may = () => true) {
  for (let left = 2; ; left--) {
    try {
      return await once(...all);
    } catch (problem) {
      if (!left || !problem.unsure || !may()) throw problem;
      await new Promise((go) => setTimeout(go, 400 * (3 - left)));
    }
  }
}

export const cardForm = (key, token) => ask([key, "GET", `confirmation_tokens/${token}`]);
export const payment = (key, id) => ask([key, "GET", `payment_intents/${id}?expand[]=latest_charge`]);
export const pay = (key, fields, sameKey, may) => ask([key, "POST", "payment_intents", fields, sameKey], may);
export const goOn = (key, id, sameKey, may) => ask([key, "POST", `payment_intents/${id}/confirm`, { use_stripe_sdk: "true" }, sameKey], may);
export const giveUp = (key, id) => ask([key, "POST", `payment_intents/${id}/cancel`, {}, `cancel-${id}`]);
