// Votes. "up" and "down" are only names here: what a reader sees is in js/reactions.js.
// Netlify Blobs says the last write wins, so there is no shared number that two votes could write at once.
// Every vote is a new name, vote/ENTRY/READER/TIME-RANDOM-CHOICE, and the count is a count of readers.
// A reader's newest vote is the one that counts, also when an older one could not be deleted.
import { ENTRIES } from "./entries.mjs";
import { hash, names, stamp } from "./store.mjs";

export const CHOICES = ["up", "down", "none"];
const SHOW_FROM = 3;

const readerOf = (secret, entry, reader) => (reader ? hash(secret, "vote", entry, reader) : "");   // another one for each entry, so votes can't be put together

function newest(keys) {
  const last = new Map();
  for (const key of keys) {
    const [, entry, who, vote] = key.split("/"), place = entry + "/" + who;
    if (vote && (!last.has(place) || last.get(place) < vote)) last.set(place, vote);
  }
  return last;
}

export async function votes(store, secret, entry, reader) {
  const last = newest(await names(store, `vote/${entry}/`)), count = { up: 0, down: 0, none: 0 };
  for (const vote of last.values()) count[vote.split("-")[2]] += 1;
  const mine = last.get(entry + "/" + readerOf(secret, entry, reader))?.split("-")[2];
  const shown = (number) => (number >= SHOW_FROM ? number : null);   // below 3 the number never leaves the server
  return { up: shown(count.up), down: shown(count.down), mine: mine && mine !== "none" ? mine : "" };
}

export async function vote(store, secret, entry, reader, choice) {
  const place = `vote/${entry}/${readerOf(secret, entry, reader)}/`, name = `${stamp()}-${choice}`;
  await store.set(place + name, "1");
  for (const old of await names(store, place)) if (old < place + name) await store.delete(old);
}

export async function ranks(store) {
  const count = { up: {}, down: {} };
  for (const [place, vote] of newest(await names(store, "vote/"))) {
    const entry = place.split("/")[0], choice = vote.split("-")[2];
    if (count[choice] && Object.hasOwn(ENTRIES, entry)) count[choice][entry] = (count[choice][entry] || 0) + 1;
  }
  const top = (list) => Object.entries(list).filter(([, number]) => number >= SHOW_FROM)
    .sort((a, b) => b[1] - a[1] || ENTRIES[b[0]].date.localeCompare(ENTRIES[a[0]].date)).slice(0, 3)
    .map(([entry, number]) => ({ href: `/blog/${entry}.html`, title: ENTRIES[entry].title, summary: ENTRIES[entry].summary, count: number }));
  return { up: top(count.up), down: top(count.down) };
}
