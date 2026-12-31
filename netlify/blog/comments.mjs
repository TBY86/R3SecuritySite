// Comments. waiting/ID: not read yet. comment/ENTRY/ID: on the page. mail/ID: the email address, kept apart so that what
// the pages read never holds one.
import { ENTRIES } from "./entries.mjs";
import { clean, isEmail, length, Refused } from "./guard.mjs";
import { names, readAll, stamp, timeOf } from "./store.mjs";

const isId = (text) => /^[0-9a-z]{9}-[0-9a-f]{12}$/.test(text);
const MOST_WAITING = 200;

async function findShown(store, id) {
  if (!isId(id)) throw new Refused(400);
  const key = (await names(store, "comment/")).find((name) => name.endsWith("/" + id));
  return key ? { key, comment: await store.get(key, { type: "json" }) } : null;
}

// What a page may show. The names are written out here, so nothing new can slip through.
const forPage = ({ id, name, text, author }) => ({ id, name, text, author: author === true, at: timeOf(id) });

export async function shown(store, entry) {
  const all = (await readAll(store, await names(store, `comment/${entry}/`))).sort((a, b) => (a.id < b.id ? -1 : 1));
  return all.filter((one) => !one.parent).map((one) => ({ ...forPage(one), replies: all.filter((reply) => reply.parent === one.id).map(forPage) }));
}

export async function send(store, { entry, parent, name, email, text }) {
  const comment = { id: stamp(), entry, parent, name: clean(name).replace(/\n/g, " "), text: clean(text) };
  if (!comment.name || length(comment.name) > 60) throw new Refused(400, "name");
  if (!isEmail(email.trim())) throw new Refused(400, "email");
  if (!comment.text || length(comment.text) > 2000) throw new Refused(400, "text");
  if (parent) {
    const above = await findShown(store, parent);
    if (!above || above.comment.entry !== entry) throw new Refused(409, "gone");
    if (above.comment.parent) throw new Refused(400, "deep");
  }
  if ((await names(store, "waiting/")).length >= MOST_WAITING) throw new Refused(503, "full");
  await store.setJSON("mail/" + comment.id, { email: email.trim() });
  await store.setJSON("waiting/" + comment.id, comment);
}

// Tom's desk -----------------------------------------------------------------------------------------------------------

export async function desk(store) {
  const mail = async (list) => Promise.all(list.map(async (one) => ({
    ...one, title: ENTRIES[one.entry]?.title || one.entry, at: timeOf(one.id), email: one.author ? "" : (await store.get("mail/" + one.id, { type: "json" }))?.email || "",
  })));
  const waiting = (await readAll(store, await names(store, "waiting/"))).sort((a, b) => (a.id < b.id ? -1 : 1));
  const onPages = (await readAll(store, await names(store, "comment/"))).sort((a, b) => (a.id < b.id ? 1 : -1));
  for (const one of waiting) if (one.parent) one.to = onPages.find((other) => other.id === one.parent)?.name || "";
  return { waiting: await mail(waiting), shown: await mail(onPages) };
}

export async function approve(store, id) {
  if (!isId(id)) throw new Refused(400);
  const comment = await store.get("waiting/" + id, { type: "json" });
  if (!comment) {
    if (await findShown(store, id)) return;   // pressed twice
    throw new Refused(404, "gone");
  }
  if (comment.parent && !(await findShown(store, comment.parent))) throw new Refused(409, "parent");
  await store.setJSON(`comment/${comment.entry}/${id}`, comment);
  await store.delete("waiting/" + id);
}

export async function reply(store, id, words) {
  const text = clean(words);
  if (!text || length(text) > 2000) throw new Refused(400, "text");
  const above = await findShown(store, id);
  if (!above) throw new Refused(404, "gone");
  const own = { id: stamp(), entry: above.comment.entry, parent: above.comment.parent || id, name: "Tom Griffin", text, author: true };
  await store.setJSON(`comment/${own.entry}/${own.id}`, own);
}

export async function remove(store, id) {
  if (!isId(id)) throw new Refused(400);
  const found = await findShown(store, id), keys = ["waiting/" + id, "mail/" + id];
  if (found) {
    for (const one of await readAll(store, await names(store, `comment/${found.comment.entry}/`)))
      if (one.id === id || one.parent === id) keys.push(`comment/${one.entry}/${one.id}`, "mail/" + one.id);
  }
  for (const one of await readAll(store, await names(store, "waiting/"))) if (one.parent === id) keys.push("waiting/" + one.id, "mail/" + one.id);
  for (const key of keys) await store.delete(key);
}
