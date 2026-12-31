// What the blog's function does with a request before it reads it, and how it answers.
const HEADERS = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Strict-Transport-Security": "max-age=31536000",
  "X-Robots-Tag": "noindex",
};

export function answer(body, status = 200, cookie = "") {
  const reply = Response.json(body, { status, headers: HEADERS });
  if (cookie) reply.headers.append("Set-Cookie", cookie);
  return reply;
}

export class Refused extends Error {
  constructor(status, why = "refused") {
    super(why);
    this.status = status;
  }
}

function sameSite(request) {
  const kind = request.headers.get("sec-fetch-site");
  if (kind && kind !== "same-origin") return false;
  try {
    return new URL(request.headers.get("origin")).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

async function readUpTo(request, most) {
  if (Number(request.headers.get("content-length")) > most) throw new Refused(413);
  const pieces = [];
  let size = 0;
  for await (const piece of request.body || []) {
    size += piece.length;
    if (size > most) throw new Refused(413);
    pieces.push(piece);
  }
  return Buffer.concat(pieces).toString("utf8");
}

// A small JSON message from a page of this site. Every value in it is text. Names that are not expected are refused.
export async function read(request, names) {
  if (!sameSite(request)) throw new Refused(403);
  if (!/^application\/json(;|$)/i.test(request.headers.get("content-type") || "")) throw new Refused(415);
  let sent;
  try {
    sent = JSON.parse(await readUpTo(request, 12288));   // 2,000 characters can take four bytes each
  } catch (problem) {
    throw problem instanceof Refused ? problem : new Refused(400);
  }
  if (!sent || typeof sent !== "object" || Array.isArray(sent)) throw new Refused(400);
  for (const [name, value] of Object.entries(sent)) if (!names.includes(name) || typeof value !== "string") throw new Refused(400);
  return Object.fromEntries(names.map((name) => [name, sent[name] ?? ""]));
}

export const length = (text) => [...text].length;   // letters as a reader counts them, not as the computer stores them

// Text as it was meant: no control characters, and none of the invisible marks that turn the direction of writing around.
export function clean(text) {
  return text.normalize("NFC").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, (mark) => (mark === "\t" ? " " : "")).replace(/\n{3,}/g, "\n\n").trim();
}

export const isEmail = (text) => text.length <= 254 && /^[^\s@<>",;:\\()[\]]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(text);

export function cookieOf(request, name) {
  for (const piece of (request.headers.get("cookie") || "").split(";")) {
    const at = piece.indexOf("=");
    if (piece.slice(0, at).trim() === name) return piece.slice(at + 1).trim();
  }
  return "";
}

// Only this site's own requests carry it, and no script can read it.
export function cookie(request, name, value, seconds) {
  const secure = new URL(request.url).hostname === "127.0.0.1" ? "" : "; Secure";
  return `${name}=${value}; Path=/api/blog/; Max-Age=${seconds}; HttpOnly; SameSite=Strict${secure}`;
}
