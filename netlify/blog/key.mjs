// The way in to the desk: one long key, then a cookie that ends after twelve hours.
// The cookie holds only the time it ends, signed with the key. A new key ends every open visit.
import { createHash, timingSafeEqual } from "node:crypto";
import { cookie, cookieOf } from "./guard.mjs";
import { hash } from "./store.mjs";

const NAME = "r3_desk", HOURS = 12;
const digest = (text) => createHash("sha256").update(text).digest();
const same = (a, b) => timingSafeEqual(digest(a), digest(b));   // takes as long for a wrong key as for a right one

export const isKey = (sent, key) => same(sent, key);
export const letIn = (request, key) => {
  const end = Date.now() + HOURS * 3600000;
  return cookie(request, NAME, `${end}.${hash(key, "desk", end)}`, HOURS * 3600);
};
export const letOut = (request) => cookie(request, NAME, "", 0);
export function isIn(request, key) {
  const [end, sign] = cookieOf(request, NAME).split(".");
  return /^\d{13}$/.test(end) && Number(end) > Date.now() && same(sign || "", hash(key, "desk", end));
}
