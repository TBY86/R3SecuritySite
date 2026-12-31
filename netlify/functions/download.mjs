// Hands over a report that is paid for. Stripe is asked every time.
import { createHash, timingSafeEqual } from "node:crypto";
import { REPORTS } from "../shop/settings.mjs";
import { answer, HEADERS, isPayment, isSecret, note, read } from "../shop/guard.mjs";
import { isReport, ready } from "../shop/shop.mjs";
import { payment } from "../shop/stripe.mjs";
import { fileOf } from "../shop/files.mjs";

const RULES = { report: isReport, payment: isPayment, secret: isSecret };
const hash = (value) => createHash("sha256").update(value).digest();
const same = (one, other) => timingSafeEqual(hash(one), hash(String(other)));   // takes as long for a near miss as for a far one

export default async (request, context) => {
  try {
    const { sent, refuse } = await read(request, RULES);
    if (refuse) return refuse;
    const now = ready(context);
    if (!now) return answer({ state: "trouble" }, 503);

    const intent = await payment(now.secret, sent.payment), charge = intent.latest_charge;
    const theirs = same(sent.secret, intent.client_secret);
    if (!theirs || intent.livemode !== now.real || intent.metadata?.report !== sent.report || intent.status !== "succeeded" || !charge) return answer({ state: "no" }, 403);
    if (charge.refunded || charge.amount_refunded > 0 || charge.disputed) return answer({ state: "returned" }, 403);

    const file = await fileOf(REPORTS[sent.report].file, now.real);
    if (!file) throw new Error("file");
    return new Response(file, { headers: { ...HEADERS, "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="R3Security-${sent.report}.pdf"` } });
  } catch (problem) {
    if (problem.status === 404) return answer({ state: "no" }, 403);   // no such payment
    note("download", problem.status === undefined ? { code: "file_missing" } : problem);
    return answer({ state: "trouble" }, 503);
  }
};

export const config = { path: "/shop/download", method: "POST", rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ["ip", "domain"] } };
