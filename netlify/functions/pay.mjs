// Takes one payment for one report. Stripe keeps the record; nothing is kept here.
import { REPORTS } from "../shop/settings.mjs";
import { answer, isEmail, isPrice, isToken, note, read } from "../shop/guard.mjs";
import { opensAgain } from "../shop/hours.mjs";
import { centsOf, isReport, lastDay, onSale, ready } from "../shop/shop.mjs";
import { cardForm, giveUp, goOn, pay, payment } from "../shop/stripe.mjs";

const RULES = { report: isReport, email: isEmail, token: isToken, shown: isPrice };   // shown: the price the buyer saw. It is compared, never charged.
const WHY = { insufficient_funds: "funds", expired_card: "expired", incorrect_cvc: "code", invalid_cvc: "code", incorrect_zip: "zip" };   // Stripe asks to keep every other reason to ourselves

const declined = (code) => answer({ state: "declined", why: Object.hasOwn(WHY, code) ? WHY[code] : "" });

// What a payment's state means for the buyer. The secret is the buyer's ticket: for the bank's check, then for the file.
function told(intent) {
  const ticket = { payment: intent.id, secret: intent.client_secret };
  if (intent.status === "succeeded") return answer({ state: "paid", ...ticket, until: intent.metadata.until, price: intent.amount });
  if (intent.status === "requires_action") return answer({ state: "check", ...ticket });
  if (intent.status === "requires_payment_method" || intent.status === "canceled") return declined(intent.last_payment_error?.decline_code || intent.last_payment_error?.code);
  return answer({ state: "unsure" }, 502);
}

const open = () => !opensAgain();
const closed = () => answer({ state: "closed" });

// The buyer comes back with a card form that was used: after the bank's check, or after a lost answer.
// The money moves only here or in the first try, never in the browser (confirmation_method: manual). So the hours count for both.
async function comesBack(secret, id, { report, token }, now) {
  const intent = await payment(secret, id);
  if (intent.metadata?.report !== report) return answer({ state: "refused" }, 400);
  if (intent.status !== "requires_confirmation") return told(intent);
  if (open() && onSale(report, now)) return told(await goOn(secret, id, `go-on-${token}`, open));
  await giveUp(secret, id).catch((problem) => note("cancel", problem));
  return onSale(report, now) ? closed() : answer({ state: "not-yet" });
}

export default async (request, context) => {
  try {
    const { sent, refuse } = await read(request, RULES);
    if (refuse) return refuse;
    const { report, email, token, shown } = sent;
    const now = ready(context);
    if (!now) return answer({ state: "not-yet" });

    const form = await cardForm(now.secret, token);
    if (form.payment_intent) return await comesBack(now.secret, form.payment_intent, sent, now);

    const price = centsOf(report), card = form.payment_method_preview;
    if (!onSale(report, now)) return answer({ state: "not-yet" });
    if (shown !== price) return answer({ state: "price", price });
    if (card?.type !== "card") return answer({ state: "refused" }, 400);
    if (card.billing_details?.address?.country !== "US") return answer({ state: "country" });
    if (!open()) return closed();

    const until = lastDay(form.created);   // the same in every try, as the shared key asks
    return told(await pay(now.secret, {
      amount: price,
      currency: "usd",
      confirm: "true",
      confirmation_method: "manual",
      confirmation_token: token,
      "allowed_payment_method_types[0]": "card",
      use_stripe_sdk: "true",
      receipt_email: email,
      description: `R3Security report: ${REPORTS[report].name}. Its price comes off a penetration test agreed by ${until}.`,   // stands on the receipt
      "metadata[report]": report,
      "metadata[until]": until,
    }, `report-${token}`, open));   // one card form, one payment, however often it is sent
  } catch (problem) {
    if (problem.card) return declined(problem.decline || problem.code);
    note("pay", problem);
    if (problem.unsure) return answer({ state: "unsure" }, 502);
    if (problem.status === 404 || /confirmation_token/.test(problem.code)) return answer({ state: "again" });   // the card form is too old, or was used
    return answer({ state: "trouble" }, 500);
  }
};

export const config = { path: "/shop/pay", method: "POST", rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ["ip", "domain"] } };
