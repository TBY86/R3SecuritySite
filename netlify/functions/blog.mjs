// The blog's votes and comments. GET entry, ranks. POST vote, comment, desk.
import { randomBytes } from "node:crypto";
import { ENTRIES } from "../blog/entries.mjs";
import * as comments from "../blog/comments.mjs";
import { answer, cookie, cookieOf, read, Refused } from "../blog/guard.mjs";
import { isIn, isKey, letIn, letOut } from "../blog/key.mjs";
import { allowed, open, secrets } from "../blog/store.mjs";
import { CHOICES, ranks, vote, votes } from "../blog/votes.mjs";

const READER = "r3_reader", YEAR = 365 * 24 * 3600;
const readerOf = (request) => (/^[0-9a-f]{40}$/.test(cookieOf(request, READER)) ? cookieOf(request, READER) : "");
const known = (entry) => {
  if (!Object.hasOwn(ENTRIES, entry)) throw new Refused(404);
  return entry;
};

const DO = {
  async "GET entry"({ request, store, secret }) {
    const entry = known(new URL(request.url).searchParams.get("entry") || "");
    const [votesNow, list] = await Promise.all([votes(store, secret, entry, readerOf(request)), comments.shown(store, entry)]);
    return answer({ votes: votesNow, comments: list });
  },
  async "GET ranks"({ store }) {
    return answer(await ranks(store));
  },
  async "POST vote"({ request, store, secret, ip }) {
    const sent = await read(request, ["entry", "choice"]), entry = known(sent.entry);
    if (!CHOICES.includes(sent.choice)) throw new Refused(400);
    let reader = readerOf(request);
    if (!(await allowed(store, secret, "vote", ip)) || (!reader && !(await allowed(store, secret, "reader", ip)))) throw new Refused(429);
    const first = !reader;   // the cookie is made here, at the first vote, and nowhere else
    if (first) reader = randomBytes(20).toString("hex");
    await vote(store, secret, entry, reader, sent.choice);
    return answer({ votes: await votes(store, secret, entry, reader) }, 200, first ? cookie(request, READER, reader, YEAR) : "");
  },
  async "POST comment"({ request, store, secret, ip }) {
    const { trap, ...sent } = await read(request, ["entry", "parent", "name", "email", "text", "trap"]);
    known(sent.entry);
    if (trap) return answer({ state: "waiting" });   // a robot filled in the hidden box. It is told nothing, and nothing is kept
    if (!(await allowed(store, secret, "comment", ip))) throw new Refused(429);
    await comments.send(store, sent);
    return answer({ state: "waiting" });
  },
  async "POST desk"({ request, store, secret, key, ip }) {
    const sent = await read(request, ["do", "key", "id", "text"]);
    if (sent.do === "in") {
      if (!(await allowed(store, secret, "desk", ip))) throw new Refused(429);
      if (!isKey(sent.key, key)) throw new Refused(401, "key");
      return answer(await comments.desk(store), 200, letIn(request, key));
    }
    if (sent.do === "out") return answer({}, 200, letOut(request));
    if (!isIn(request, key)) {
      if (sent.do === "list") return answer({ state: "in" });   // the page asks this when it opens. It is no mistake
      throw new Refused(401, "in");
    }
    if (sent.do === "approve") await comments.approve(store, sent.id);
    else if (sent.do === "reply") await comments.reply(store, sent.id, sent.text);
    else if (sent.do === "remove") await comments.remove(store, sent.id);
    else if (sent.do !== "list") throw new Refused(400);
    return answer(await comments.desk(store));
  },
};

export default async (request, context) => {
  try {
    const what = `${request.method} ${new URL(request.url).pathname.replace(/^\/api\/blog\//, "")}`;
    if (!Object.hasOwn(DO, what)) throw new Refused(404);
    const ready = secrets();
    if (!ready) throw new Refused(503, "off");
    return await DO[what]({ request, ...ready, store: open(context), ip: context.ip || "" });
  } catch (problem) {
    if (problem instanceof Refused) return answer({ state: problem.message }, problem.status);
    console.error(JSON.stringify({ blog: "failed", kind: problem?.name }));   // never a name, an address, a comment or a key
    return answer({ state: "failed" }, 500);
  }
};

// No rateLimit here: a free Netlify plan allows two such rules for the whole site, and the shop needs both. store.mjs counts by itself.
export const config = { path: "/api/blog/*" };
