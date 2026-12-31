// What every function of the shop does with a request before it reads it, and how it answers.
export const HEADERS = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Strict-Transport-Security": "max-age=31536000",
};

export function answer(body, status = 200) {
  return Response.json(body, { status, headers: HEADERS });
}

// Goes into the log: which step, and Stripe's own code and request number. Never a person, a card, a secret or what was sent.
export function note(step, about = {}) {
  console.error(JSON.stringify({ shop: step, status: about.status, code: about.code || about.name, request: about.request }));
}

function fromThisSite(request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  try {
    return new URL(request.headers.get("origin")).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

async function readUpTo(request, most) {
  if (Number(request.headers.get("content-length")) > most) return null;
  if (!request.body) return "";
  const pieces = [];
  let size = 0;
  for await (const piece of request.body) {
    size += piece.length;
    if (size > most) return null;
    pieces.push(piece);
  }
  return Buffer.concat(pieces).toString("utf8");
}

// rules: { name: function that says if the value is good }. Exactly these names, and no other.
// Gives { sent } or { refuse: the answer to send back }.
export async function read(request, rules, most = 2048) {
  const refuse = (status) => ({ refuse: answer({ state: "refused" }, status) });
  if (request.method !== "POST") return refuse(405);
  if (!fromThisSite(request)) return refuse(403);
  if (!/^application\/json(;|$)/i.test(request.headers.get("content-type") || "")) return refuse(415);
  const text = await readUpTo(request, most);
  if (text === null) return refuse(413);
  let sent;
  try {
    sent = JSON.parse(text);
  } catch {
    return refuse(400);
  }
  if (!sent || typeof sent !== "object" || Array.isArray(sent)) return refuse(400);
  const names = Object.keys(sent);
  if (names.length !== Object.keys(rules).length || !names.every((name) => Object.hasOwn(rules, name) && rules[name](sent[name]))) return refuse(400);
  return { sent };
}

const text = (pattern, most) => (value) => typeof value === "string" && value.length <= most && pattern.test(value);
export const isEmail = text(/^[^\s@<>",;:\\()[\]\u0000-\u001f\u007f]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i, 254);
export const isToken = text(/^ctoken_[A-Za-z0-9]{8,200}$/, 210);
export const isPayment = text(/^pi_[A-Za-z0-9]{8,200}$/, 210);
export const isSecret = text(/^pi_[A-Za-z0-9]{8,200}_secret_[A-Za-z0-9]{8,200}$/, 420);
export const isPrice = (value) => Number.isInteger(value) && value > 0 && value < 1e7;
