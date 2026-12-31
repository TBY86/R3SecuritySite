// What the page has to know before someone buys: the prices, which reports are not for sale yet, and whether the checkout is open.
import { REPORTS } from "../shop/settings.mjs";
import { answer } from "../shop/guard.mjs";
import { opensAgain } from "../shop/hours.mjs";
import { centsOf, onSale, ready } from "../shop/shop.mjs";

export default async (request, context) => {
  const now = ready(context), reports = {};
  for (const id of Object.keys(REPORTS)) if (onSale(id, now)) reports[id] = centsOf(id);
  const later = Object.keys(REPORTS).filter((id) => REPORTS[id].sell !== true);   // free to read, no PDF to buy yet
  return answer({ key: Object.keys(reports).length ? now.open : "", reports, later, opens: opensAgain() });
};

export const config = { path: "/shop/info", method: "GET" };
