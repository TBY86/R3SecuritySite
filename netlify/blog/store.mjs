// Where votes and comments are kept: one Netlify Blobs store, with nothing in it that two people write to the same place.
import { createHmac, randomBytes } from "node:crypto";
import { getStore } from "@netlify/blobs";

// Strong: what was just written is there for the next reader. It has to be set here, because list() takes no such choice.
// A deploy that is only a preview has a store of its own.
export function open(context) {
  const real = context?.deploy?.context === "production";
  return getStore({ name: real ? "blog" : "blog-preview", consistency: "strong" });
}

// Two long secrets, set at Netlify. Without them the blog has no votes and no comments, and its pages simply don't show them.
export function secrets() {
  const secret = process.env.BLOG_SECRET || "", key = process.env.BLOG_DESK_KEY || "";
  return secret.length >= 32 && key.length >= 32 && secret !== key ? { secret, key } : null;
}

export const hash = (secret, ...words) => createHmac("sha256", secret).update(words.join("|")).digest("hex").slice(0, 40);

// Names that sort by time.
export const stamp = () => Date.now().toString(36).padStart(9, "0") + "-" + randomBytes(6).toString("hex");
export const timeOf = (name) => parseInt(name.slice(0, 9), 36);

export async function names(store, prefix) {
  return (await store.list({ prefix })).blobs.map((blob) => blob.key);
}

export async function readAll(store, keys) {
  const found = [];
  for (let at = 0; at < keys.length; at += 20) found.push(...(await Promise.all(keys.slice(at, at + 20).map((key) => store.get(key, { type: "json" })))));
  return found.filter(Boolean);
}

// So many of one kind of request from one internet address in so many minutes. The address itself is never kept: only a
// keyed hash that is different in every window. blog-tidy.mjs clears the old ones each day.
const LIMITS = { vote: [40, 10], reader: [12, 60], comment: [5, 30], desk: [10, 15] };

export async function allowed(store, secret, kind, ip) {
  const [most, minutes] = LIMITS[kind], length = minutes * 60000, start = Math.floor(Date.now() / length) * length;
  const place = `limit/${start + length}/${hash(secret, "limit", kind, start, ip)}/`;
  if ((await names(store, place)).length >= most) return false;
  await store.set(place + stamp(), "1");
  return true;
}

export async function tidyLimits(store) {
  const old = (await names(store, "limit/")).filter((name) => Number(name.split("/")[1]) < Date.now());
  for (const name of old) await store.delete(name);
  return old.length;
}
