#!/usr/bin/env python3
"""Makes the blog's pages from entry files. Python 3.11 or newer, nothing to install.

  python3 netlify/blog/build.py FOLDER            writes every page of the blog
  python3 netlify/blog/build.py FOLDER --check    writes nothing, says which pages are out of date, ends with 1 if any is

FOLDER holds one Markdown file for each approved entry. It stays outside this repository, which is public.
  --site FOLDER       another copy of the site to write to (for a preview with drafts)
  --until 2027-01-31  also show entries dated up to this day. Without it: up to today. The rest wait for their day.
  --remove SLUG       the entry is gone on purpose. Without it, a page that has lost its entry file is a mistake.

A mistake in any file stops everything: it is named in plain words, and nothing at all is written.

An entry file:
  ---
  slug: shared-folders             the address: /blog/shared-folders.html. Never changes once published
  title: ...                       for search results, 60 characters or fewer, with the site's name at the end (added if it fits)
  h1: ...                          the heading on the page
  description: ...                 for search results, one or two sentences
  phrase: ...                      what the searcher types. Not shown anywhere
  topic: Networks                  one of the topics in settings.json
  date: 2027-01-04
  noteName: NFS                    the study note behind it, or empty
  noteUrl: https://...             that note's own address, shown only when notionLink in settings.json is true, or empty
  report: shared-folder            one of the reports in settings.json, or empty
  summary: ...                     one sentence, for lists and the feed
  updated: 2027-02-01              only when the entry really changed
  lead: ...                        only if the opening line under the heading is not the summary
  label: ...                       only if the small line above the heading is not "From my notes: NFS"
  kind: term                       only for a glossary term. noteName is then the term, as it stands in the A to Z list
  ---
  ## A heading, ### a smaller one, paragraphs, - lists, 1. lists, ``` code ```, > the takeaway,
  **strong**, *leaning*, `code`, [words](/page.html) or [words](https://...). No HTML.
"""
import datetime
import html
import json
import os
import pathlib
import re
import sys
from email.utils import format_datetime

HERE = pathlib.Path(__file__).resolve().parent
ORIGIN = "https://securedbyr3.com"
NEED = ["slug", "title", "h1", "description", "phrase", "topic", "date", "noteName", "noteUrl", "report", "summary"]
MAY_BE_EMPTY = {"noteName", "noteUrl", "report"}
EXTRA = ["updated", "lead", "label", "kind"]
NOT_ENTRIES = {"index", "all", "glossary", "ten-checks"}   # pages in /blog/ that no entry file may claim
ON_FRONT = 6
NEW_TAB = ' target="_blank" rel="noopener"'
AT_HAND = 36   # how many entries have their window on the front page. Older ones open in a new tab
SETS = 4       # how many sets of three the front page can turn to. The rest are under "All entries"
MONTHS = "January February March April May June July August September October November December".split()


class Mistake(Exception):
    pass


def esc(text):
    return html.escape(text, quote=True)


def day(text, what):
    try:
        return datetime.date.fromisoformat(text)
    except ValueError:
        raise Mistake(f"{what} must be a day like 2027-01-04, not \"{text}\"") from None


def long_day(date):
    return f"{MONTHS[date.month - 1]} {date.day}, {date.year}"


# Words ------------------------------------------------------------------------------------------------------------------

def curl(text):
    """Straight quotation marks become curly ones."""
    text = re.sub(r'(^|[\s(\[\u2014\u201c\u2018*])"', "\\1\u201c", text)
    text = text.replace('"', "\u201d")
    text = re.sub(r"(^|[\s(\[\u201c*])'(?!\d0s)", "\\1\u2018", text)
    return text.replace("'", "\u2019")


INLINE = re.compile(r"`([^`]+)`|\[([^\]]+)\]\(([^()\s]+)\)|\*\*(?=\S)(.+?)(?<=\S)\*\*|\*(?=\S)(.+?)(?<=\S)\*")


def inline(text, inner=False):
    """One paragraph's words, with everything that could be HTML made harmless."""
    if not inner:
        text = "".join(part if part.startswith("`") else curl(part) for part in re.split(r"(`[^`]+`)", text))
    out, at = [], 0

    def plain(piece):
        if re.search(r"</?[a-zA-Z!]", piece):
            raise Mistake(f'no HTML in an entry: "{piece.strip()[:60]}". In a command, put it between ` and `')
        if "`" in piece or "](" in piece or "**" in piece:
            raise Mistake(f'something is not closed near "{piece.strip()[:60]}"')
        out.append(html.escape(piece, quote=False))

    for found in INLINE.finditer(text):
        plain(text[at:found.start()])
        at = found.end()
        code, words, link, strong, lean = found.groups()
        if code:
            out.append(f"<code>{html.escape(code, quote=False)}</code>")
        elif words:
            if re.fullmatch(r"/(?!/)[^\s\"<>]*|#[\w-]+", link):
                out.append(f'<a href="{esc(link)}">{inline(words, True)}</a>')
            elif re.fullmatch(r"https://[\w.-]+(/[^\s\"<>]*)?", link):
                out.append(f'<a href="{esc(link)}" target="_blank" rel="noopener">{inline(words, True)}</a>')
            else:
                raise Mistake(f"a link must start with / or https://, not \"{link}\"")
        elif strong:
            out.append(f"<strong>{inline(strong, True)}</strong>")
        else:
            out.append(f"<em>{inline(lean, True)}</em>")
    plain(text[at:])
    return "".join(out)


def blocks(text):
    """The body as a list of (kind, html)."""
    lines, out, i = text.split("\n"), [], 0
    item = re.compile(r"(-|\*|\d+\.) +(.*)")

    def starts(line):
        return not line.strip() or line.startswith(("```", "#", ">", "|", "<")) or item.match(line)

    while i < len(lines):
        line = lines[i]
        if not line.strip():
            i += 1
        elif line.startswith("```"):
            end = next((n for n in range(i + 1, len(lines)) if lines[n].rstrip() == "```"), None)
            if end is None:
                raise Mistake("a block of code is never closed with ```")
            out.append(("code", "<pre><code>" + html.escape("\n".join(lines[i + 1:end]), quote=False) + "</code></pre>"))
            i = end + 1
        elif line.startswith("#"):
            head = re.fullmatch(r"(##|###) +(\S.*)", line.rstrip())
            if not head:
                raise Mistake(f'a heading starts with "## " or "### ": "{line[:60]}"')
            tag = "h2" if head[1] == "##" else "h3"
            out.append((tag, f"<{tag}>{inline(head[2])}</{tag}>"))
            i += 1
        elif line.startswith(">"):
            quote = []
            while i < len(lines) and lines[i].startswith(">"):
                quote.append(lines[i][1:].strip())
                i += 1
            pieces = [p for p in "\n".join(quote).split("\n\n") if p.strip()]
            out.append(("quote", "<blockquote>" + "".join(f"<p>{inline(p.replace(chr(10), ' '))}</p>" for p in pieces) + "</blockquote>"))
        elif item.match(line):
            tag, rows = ("ol" if line[0].isdigit() else "ul"), []
            while i < len(lines):
                row = item.match(lines[i])
                if row and (row[1][0].isdigit()) == (tag == "ol"):
                    rows.append(row[2])
                elif rows and lines[i].startswith("  ") and lines[i].strip():
                    if item.match(lines[i].strip()):
                        raise Mistake(f'a list inside a list is not possible: "{lines[i].strip()[:60]}"')
                    rows[-1] += " " + lines[i].strip()
                elif not lines[i].strip() and i + 1 < len(lines) and item.match(lines[i + 1]) and lines[i + 1][0].isdigit() == (tag == "ol"):
                    pass   # an empty line between two rows
                else:
                    break
                i += 1
            out.append(("list", f"<{tag}>\n" + "\n".join(f"  <li>{inline(r)}</li>" for r in rows) + f"\n</{tag}>"))
        elif line.startswith(("|", "<", "![")) or re.fullmatch(r"\s*([-*_])(\s*\1){2,}\s*", line):
            raise Mistake(f'tables, pictures, lines and HTML are not possible in an entry: "{line.strip()[:60]}"')
        else:
            words = []
            while i < len(lines) and (not words or not starts(lines[i])):
                words.append(lines[i].strip())
                i += 1
            out.append(("p", f"<p>{inline(' '.join(words))}</p>"))
    return out


# Entry files --------------------------------------------------------------------------------------------------------------

def read_entry(path, settings):
    text = path.read_text(encoding="utf-8").replace("\r\n", "\n")
    parts = re.match(r"---\n(.*?)\n---\n(.*)", text, re.S)
    if not parts:
        raise Mistake("the head must stand between two lines of ---")
    entry = {}
    for line in parts[1].split("\n"):
        if not line.strip():
            continue
        row = re.fullmatch(r"(\w+):(?: +(.*?))?\s*", line)
        if not row:
            raise Mistake(f'in the head, every line is "name: words". This one is not: "{line[:60]}"')
        name, value = row[1], (row[2] or "").strip()
        if name in entry:
            raise Mistake(f"{name} stands in the head twice")
        if name not in NEED + EXTRA:
            raise Mistake(f'the head has a field nobody knows: "{name}"')
        if len(value) > 1 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        entry[name] = value
    for name in NEED:
        if name not in entry:
            raise Mistake(f"{name} is missing in the head")
        if not entry[name] and name not in MAY_BE_EMPTY:
            raise Mistake(f"{name} is empty")
    if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", entry["slug"]) or entry["slug"] in NOT_ENTRIES:
        raise Mistake(f'slug "{entry["slug"]}" must be small letters, numbers and single dashes, and not a page the blog already has')
    if not re.search(r"R3Security$", entry["title"]):
        entry["title"] += ", R3Security"
    if len(entry["title"]) > 60:
        raise Mistake(f'the title is {len(entry["title"])} characters with the site\'s name, and 60 is the most: "{entry["title"]}"')
    if entry["topic"] not in settings["topics"]:
        raise Mistake(f'topic "{entry["topic"]}" is not one of: {", ".join(settings["topics"])}')
    if entry["report"] and entry["report"] not in settings["reports"]:
        raise Mistake(f'report "{entry["report"]}" is not one of: {", ".join(settings["reports"])}')
    if entry["noteUrl"] and not re.fullmatch(r"https://[\w.-]+/[^\s\"<>]*", entry["noteUrl"]):
        raise Mistake("noteUrl must be a whole address that starts with https://")
    entry["date"] = day(entry["date"], "date")
    entry["updated"] = day(entry["updated"], "updated") if entry.get("updated") else entry["date"]
    if entry["updated"] < entry["date"]:
        raise Mistake("updated is before date")
    for name in ("title", "h1", "description", "summary", "lead", "label", "noteName"):
        if entry.get(name):
            entry[name] = curl(entry[name])
            if re.search(r"[<>`]|\*\*", entry[name]):
                raise Mistake(f"{name} must be plain words, without < > ` or **")
    if entry.get("kind", "term") != "term":
        raise Mistake('kind can only be "term", or left out')
    entry["term"] = entry.get("kind") == "term"
    if entry["term"] and not entry["noteName"]:
        raise Mistake("a glossary term needs its noteName")
    if "\u2014" in text:
        raise Mistake("there is a long dash in it. Use a comma or a new sentence")
    entry["lead"] = entry.get("lead") or entry["summary"]
    entry["label"] = entry.get("label") or (f'{"Glossary" if entry["term"] else "From my notes"}: {entry["noteName"]}' if entry["noteName"] else entry["topic"])
    entry["blocks"] = blocks(parts[2])
    if not any(kind == "p" for kind, _ in entry["blocks"]):
        raise Mistake("there are no words under the head")
    entry["url"] = f'/blog/{entry["slug"]}.html'
    return entry


def read_all(folder, settings, until):
    entries, wrong, waiting = [], [], []
    files = sorted(folder.glob("*.md"))
    for path in files:
        if not path.read_text(encoding="utf-8").startswith("---"):
            print(f"  left out  {path.name}: it has no head, so it is not an entry")
            continue
        try:
            entry = read_entry(path, settings)
        except Mistake as mistake:
            wrong.append(f"{path.name}: {mistake}")
            continue
        for name in ("slug", "title", "description", "h1"):
            twin = next((e for e in entries + waiting if e[name] == entry[name]), None)
            if twin:
                wrong.append(f'{path.name}: the same {name} as {twin["file"]}')
        entry["file"] = path.name
        (entries if entry["date"] <= until else waiting).append(entry)
    if wrong:
        raise Mistake("\n  ".join(wrong))
    if not entries:
        raise Mistake(f"no entry in {folder} is ready for {until}")
    for entry in waiting:
        print(f'  waits     {entry["file"]}: until {long_day(entry["date"])}')
    return sorted(entries, key=lambda e: (e["date"], e["slug"]), reverse=True)


# Pages --------------------------------------------------------------------------------------------------------------------

class Site:
    def __init__(self, root):
        self.root = root
        self.parts = {p.stem: p.read_text(encoding="utf-8") for p in (root / "parts").glob("*.html")}

    def part(self, name, url, pad):
        """A part with its marks, as the pages of the whole site have it."""
        if name not in self.parts:
            raise Mistake(f"there is no parts/{name}.html")
        lines = []
        for line in self.parts[name].rstrip("\n").split("\n"):
            off = re.search(r"\s*<!-- not on: ([^>]*?) -->[ \t]*$", line)
            if off:
                if url in [x.strip() for x in off[1].split(",")]:
                    continue
                line = line[:off.start()]
            lines.append(pad + line if line.strip() else "")
        text = "\n".join(lines)
        if name == "top":
            folder = url.rsplit("/", 1)[0] + "/"
            text = text.replace(f'href="{url}"', f'href="{url}" aria-current="page"')
            if folder not in ("/", url):
                text = text.replace(f'href="{folder}"', f'href="{folder}" aria-current="true"')
        return f"{pad}<!-- part: {name} -->\n{text}\n{pad}<!-- /part: {name} -->"

    def fill(self, text, url):
        return re.sub(r"^([ ]*)\{\{([a-z0-9-]+)\}\}$", lambda m: self.part(m[2], url, m[1]), text, flags=re.M)

    def signup(self, name, pad):
        """The one-field form again, with names of its own, so that a page can hold it more than once."""
        text = self.parts["updates-form"].rstrip("\n").replace("list-", name + "-").replace('class="panel"', 'class="signup-form"')
        return "\n".join(pad + line for line in text.split("\n"))


def indent(text, pad):
    """Everything moves in, except what stands inside a block of code."""
    out, code = [], False
    for line in text.split("\n"):
        out.append(line if code or not line else pad + line)
        code = (code or "<pre>" in line) and "</pre>" not in line
    return "\n".join(out)


def page(site, url, *, title, description, body, og_title, kind="website", data=None, name="Blog", scripts=True):
    head = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{esc(title)}</title>
  <meta name="description" content="{esc(description)}">
  <link rel="canonical" href="{ORIGIN}{url}">
  <meta property="og:site_name" content="R3Security">
  <meta property="og:type" content="{kind}">
  <meta property="og:title" content="{esc(og_title)}">
  <meta property="og:description" content="{esc(description)}">
  <meta property="og:url" content="{ORIGIN}{url}">
  <meta property="og:image" content="{ORIGIN}/img/share-the-way-in.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="A drawing: one line finds the gap in each of three floors and reaches the shop at the bottom.">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="alternate" type="application/rss+xml" title="Notes from the workbench, R3Security" href="{ORIGIN}/feed.xml">
  {{{{links}}}}
  <link rel="stylesheet" href="/css/blog.css">
"""
    if scripts:
        head += '  <script src="/js/reactions.js" defer></script>\n  <script src="/js/blog.js" defer></script>\n'
    if data:
        packed = json.dumps({"@context": "https://schema.org", "@graph": [data]}, indent=2, ensure_ascii=False).replace("<", "\\u003c")
        head += f'  <script type="application/ld+json">\n{packed}\n  </script>\n'
    return site.fill(f"""{head}</head>
<body data-name="{name}">
  {{{{top}}}}
  <main id="main">
{body}
  </main>
  {{{{mark}}}}
  {{{{foot}}}}
</body>
</html>
""", url)


def time_tag(date):
    return f'<time datetime="{date}">{long_day(date)}</time>'


def kind_of(entry):
    return "Glossary" if entry["term"] else "From the lab" if entry["report"] else "From my notes"


def row(entry, tag, pad):
    return "\n".join(pad + line for line in [
        '<article class="entry">',
        f'  <{tag}><a {opens(entry)}>{esc(entry["h1"])}</a></{tag}>',
        f'  <p>{esc(entry["summary"])}</p>',
        f'  <p class="small muted">{"Glossary &middot; " if entry["term"] else ""}{time_tag(entry["date"])}</p>',
        "</article>"])


def signup_box(site, name, heading, settings, pad, tag="h2"):
    more = ['  <p>With the first one you get a one-page checklist: ten things to check in your business this month.</p>'] if settings["checklist"] else []
    lines = [f'<aside class="signup" aria-labelledby="{name}-title">', f'  <{tag} id="{name}-title">{heading}</{tag}>', *more]
    box = "\n".join(pad + line for line in lines) + f"\n{pad}  {{{{updates-promise}}}}\n" + site.signup(name, pad + "  ")
    return box + f'\n{pad}  <p class="small"><a href="/privacy.html" data-window="privacy-list">Privacy</a></p>\n{pad}</aside>'


WINDOW_LIST = """        <section class="window slim" id="privacy-list" data-name="privacy">
          <h2>Privacy</h2>
          {{privacy-forms}}
          <p>
            {{privacy-list}}
          </p>
          <p><a href="/privacy.html">The whole privacy page</a></p>
        </section>"""

WINDOWS_ENTRY = """    <div class="band more">
      <div class="wrap">
        <section class="window" id="how-a-test-goes">
          <h2>How a test goes</h2>
          {{steps}}
          {{cost}}
          <p class="actions"><a class="btn btn-primary" href="/request.html" data-window="request">Ask about a test</a></p>
        </section>
        <section class="window" id="request" data-name="the two ways">
          <h2>Ask about a security test</h2>
          <p>Nothing is tested without a signed agreement.</p>
          {{two-ways}}
          <p class="small"><a href="/test.html" data-window="how-a-test-goes">How a test goes</a> &middot; <a href="/privacy.html" data-window="privacy-request">Privacy</a></p>
        </section>
        <section class="window slim" id="contact-me" data-name="your message">
          <h2>Contact me</h2>
          <p>I answer by email, Monday to Friday.</p>
          {{request-form}}
          <p class="small"><a href="/privacy.html" data-window="privacy-request">Privacy</a></p>
        </section>
        <section class="window slim" id="privacy-request" data-name="privacy">
          <h2>Privacy</h2>
          {{privacy-forms}}
          <p>
            {{privacy-request}}
          </p>
          <p><a href="/privacy.html">The whole privacy page</a></p>
        </section>
""" + WINDOW_LIST + """
PEEKS
        <section class="window slim" id="privacy-comments" data-name="privacy">
          <h2>Privacy</h2>
          <p>
            {{privacy-comments}}
          </p>
          <p><a href="/contact.html?about=Remove%20my%20comment">Ask me to remove your comment</a></p>
          <p><a href="/privacy.html">The whole privacy page</a></p>
        </section>
      </div>
    </div>"""

COMMENTS = """    <section class="band deep" id="comments" data-comments="SLUG" hidden>
      <div class="wrap talk">
        <div>
          <h2>Comments</h2>
          <p data-none>No comments yet.</p>
          <ol class="comments" data-list></ol>
        </div>
        <form class="panel" id="comment-form" name="r3-comment" data-check data-comment-form>
          <h3>Leave a comment</h3>
          <p class="small muted">I read each comment before it shows.</p>
          <p class="trap"><label for="comment-leave-empty">Leave this box empty</label><input type="text" id="comment-leave-empty" name="leave-empty" tabindex="-1" autocomplete="off"></p>
          <div class="summary" tabindex="-1" role="alert" hidden><h2>Please check these</h2><ul></ul></div>
          <p class="answering" data-answering hidden><span></span> <button class="link" type="button">Don&rsquo;t reply, write a new comment</button></p>
          <div class="field">
            <label for="comment-name">Name</label>
            <input type="text" id="comment-name" name="name" autocomplete="name" maxlength="60" required data-empty="Write your name.">
          </div>
          <div class="field">
            <label for="comment-email">Email</label>
            <span class="hint" id="comment-email-hint">Never shown.</span>
            <input type="email" id="comment-email" name="email" autocomplete="email" maxlength="254" aria-describedby="comment-email-hint" required data-empty="Write your email address.">
          </div>
          <div class="field">
            <label for="comment-text">Comment</label>
            <textarea id="comment-text" name="comment" rows="5" maxlength="2000" required data-empty="Write your comment."></textarea>
          </div>
          <p class="actions"><button class="btn btn-ink" type="submit">Send comment</button></p>
          <p class="said" role="status" data-said></p>
          <p class="small"><a href="/privacy.html" data-window="privacy-comments">Privacy</a> &middot; <a href="/contact.html?about=Remove%20my%20comment" target="_blank" rel="noopener">Remove a comment of mine</a></p>
        </form>
      </div>
    </section>
"""


def link_up(entry, known):
    """In an entry's words, a link to another entry opens its window, and any other link opens a new tab. Gives the entries it names."""
    named = []

    def one(found):
        path = found[1]
        if path.startswith("#"):
            return found[0]
        slug = re.fullmatch(r"/blog/([a-z0-9-]+)\.html", path)
        if slug and slug[1] not in NOT_ENTRIES:
            if slug[1] not in known:
                raise Mistake(f'{entry["file"]}: links to /blog/{slug[1]}.html, which is not on the site on that day')
            if slug[1] == entry["slug"]:
                raise Mistake(f'{entry["file"]}: links to itself')
            if known[slug[1]] not in named:
                named.append(known[slug[1]])
            return f"<a {opens(known[slug[1]])}>"
        return f'<a href="{path}"{NEW_TAB}>'
    entry["blocks"] = [(kind, re.sub(r'<a href="([/#][^"]*)">', one, words)) for kind, words in entry["blocks"]]
    return named


def entry_page(site, entry, older, newer, settings, named=()):
    near = [e for e in {e["slug"]: e for e in (older, newer, *named) if e}.values()]
    kinds, bodies = [k for k, _ in entry["blocks"]], [b for _, b in entry["blocks"]]
    seconds = [i for i, k in enumerate(kinds) if k == "h2"]
    first = signup_box(site, "first", "Get the week&rsquo;s entries by email", settings, "          ")
    # The first form stands after the first part: before a heading, once a few pieces have been read.
    cut = next((i for i in seconds if sum(k not in ("h2", "h3", "quote") for k in kinds[:i]) >= 3), None)
    text = [indent(b, "          ") for b in bodies]
    body = "\n".join((["", *text] if cut is None else ["", *text[:cut], first, *text[cut:]]))
    body = re.sub(r"\n( +<h[23]>)", r"\n\n\1", body).lstrip("\n")
    if entry["term"]:
        body = '          <p class="muted">One technical term, the way a security person looks at it. <a href="/blog/glossary.html" target="_blank" rel="noopener">See the whole glossary</a></p>\n' + body
    links = []
    if entry["report"]:
        where = settings["reportPage"].replace("{id}", entry["report"])
        links.append(f'<a class="btn btn-line" href="{esc(where)}" target="_blank" rel="noopener">Sample report: {esc(settings["reports"][entry["report"]])}</a>')
    links.append('<a class="btn btn-line" href="/test.html" data-window="how-a-test-goes">How a test goes</a>')
    note = f'\n          <p class="note-link"><a href="{esc(entry["noteUrl"])}" target="_blank" rel="noopener">My study note on {esc(entry["noteName"])}, on Notion</a></p>' if settings["notionLink"] and entry["noteUrl"] and entry["noteName"] else ""
    ways = ""
    for way, other in (("Earlier", older), ("Later", newer)):
        if other:
            ways += f'\n          <li class="{way.lower()}"><a {opens(other)} rel="{"prev" if way == "Earlier" else "next"}"><small>{way}</small><strong>{esc(other["h1"])}</strong></a></li>'
    ways = f"""
        <nav aria-label="More entries">
        <ul class="ways">{ways}
        </ul>
        </nav>""" if ways else ""
    updated = f' &middot; Updated {time_tag(entry["updated"])}' if entry["updated"] != entry["date"] else ""
    main = f"""    <article>
      <header class="open-page">
        <div class="wrap" data-glitch>
          <p class="kicker">{esc(entry["label"])}</p>
          <h1>{esc(entry["h1"])}</h1>
          <p class="lead">{esc(entry["lead"])}</p>
          <p class="small muted">Tom Griffin, {time_tag(entry["date"])}{updated}</p>
        </div>
      </header>

      <div class="band deep">
        <div class="wrap read post">
{body}{note}
          <section class="reactions" data-reactions="{entry["slug"]}" data-title="{esc(entry["h1"])}" hidden></section>
        </div>
      </div>
    </article>

    <section class="band">
      <div class="wrap split split-top">
{signup_box(site, "end", "Get the next ones by email", settings, "        ")}
        <div>
          <h2>How I can help</h2>
          <p>I test your website or app the way a thief would, with your written yes, and tell you what to fix first. The first talk costs nothing.</p>
          <p class="actions">{" ".join(links)}</p>
        </div>
      </div>
    </section>
{COMMENTS.replace("SLUG", entry["slug"])}
    <section class="band-tight">
      <div class="wrap">{ways}
        <p class="actions"><a class="btn btn-line" href="/blog/">All entries</a></p>
      </div>
    </section>
{WINDOWS_ENTRY.replace("PEEKS", peeks(near))}"""
    whole = ORIGIN + entry["url"]
    data = {
        "@type": "BlogPosting",
        "@id": whole + "#post",
        "headline": entry["h1"],
        "description": entry["description"],
        "datePublished": str(entry["date"]),
        "dateModified": str(entry["updated"]),
        "author": {"@type": "Person", "@id": ORIGIN + "/about.html#tom", "name": "Tom Griffin", "url": ORIGIN + "/about.html"},
        "publisher": {"@type": "Organization", "@id": ORIGIN + "/#company", "name": "R3Security", "url": ORIGIN + "/"},
        "mainEntityOfPage": whole,
    }
    if entry["term"]:
        data["about"] = {"@type": "DefinedTerm", "name": entry["noteName"], "description": entry["summary"], "inDefinedTermSet": ORIGIN + "/blog/glossary.html"}
    return page(site, entry["url"], title=entry["title"], description=entry["description"], og_title=entry["h1"], kind="article", data=data, body=main)


def topic_url(topic):
    return f"/blog/topics/{topic.lower().replace(' ', '-')}.html"


def list_page(site, url, title, description, h1, lead, entries, settings):
    rows = "\n".join(row(e, "h2", "          ") for e in entries)
    main = f"""    <section class="open-page">
      <div class="wrap">
        <p class="kicker">Notes from the workbench</p>
        <h1>{esc(curl(h1))}</h1>
        <p class="lead">{esc(curl(lead))}</p>
      </div>
    </section>

    <section class="band deep">
      <div class="wrap split split-wide-left split-top">
        <div>
{rows}
          <p class="actions"><a class="btn btn-line" href="/blog/">Back to the blog</a></p>
        </div>
{signup_box(site, "first", "Get the week&rsquo;s entries by email", settings, "        ")}
      </div>
    </section>
    <div class="band more">
      <div class="wrap">
{peeks(entries)}
{WINDOW_LIST}
      </div>
    </div>"""
    return page(site, url, title=curl(title), description=curl(description), og_title=curl(title), body=main, scripts=False)


# One drawing for each topic: thin walls, and the line that finds its way through. The line comes in and goes out at half height.
WALLS = '<svg viewBox="0 0 160 120" aria-hidden="true" focusable="false"><g fill="var(--art)" stroke="currentColor" stroke-width="2.5">{}</g><path d="{}" fill="none" stroke="var(--way)" stroke-width="4" vector-effect="non-scaling-stroke"/>{}</svg>'
DOT = '<path d="M{} {}h8v8h-8z" fill="var(--way)"/>'
DRAWINGS = {
    "Servers": WALLS.format('<path d="M42 6h76v108H42zM52 16h56v24H52zM52 48h56v24H52zM52 80h56v24H52z"/><path d="M60 28h12M60 92h12"/>', "M0 60H66V28H94V60H160", DOT.format(90, 24)),
    "Websites": WALLS.format('<path d="M24 12h112v96H24zM24 30h112"/><path d="M32 21h5M42 21h5M52 21h5M38 84h52v14H38z"/>', "M0 60H56V46H104V60H160", DOT.format(76, 42)),
    "Networks": WALLS.format('<path d="M80 22V98M36 60 80 22 124 60 80 98z"/><path d="M68 8h24v24H68zM68 88h24v24H68zM24 48h24v24H24zM112 48h24v24h-24z"/>', "M0 60H36L80 20L124 60H160", DOT.format(76, 16)),
    "Sign-ins": WALLS.format('<path d="M58 40V28a22 22 0 0 1 44 0v12M38 40h84v70H38z"/>', "M0 60H160", '<path d="M80 50a10 10 0 0 1 6 18l4 22H70l4-22a10 10 0 0 1 6-18z" fill="var(--way)"/>'),
    "Cloud": WALLS.format('<path d="M44 96a24 24 0 0 1-2-48 38 38 0 0 1 72-8 28 28 0 0 1 4 56z"/>', "M0 60H60V76H100V60H160", DOT.format(76, 72)),
    "Working habits": WALLS.format('<path d="M36 6h88v108H36zM48 20h16v16H48zM48 52h16v16H48zM48 84h16v16H48z"/><path d="M74 28h36M74 92h36"/>', "M0 60H54L60 66 72 48M74 60H160", ""),
}

MAIL = WALLS.format('<path d="M28 22h104v76H28z"/><path d="M28 22l52 42 52-42" fill="none"/>', "M0 60H28M132 60H160", DOT.format(76, 74))
FEED = WALLS.format('<path d="M40 12h80v96H40z"/><path d="M52 30h56M52 90h56M52 44h34"/>', "M0 60H52M108 60H160M52 60H108", DOT.format(76, 56))


def peek(entry):
    """An entry's window: how it opens, what it covers and what to take away. The whole entry is a page of its own."""
    first = re.sub(r"</?a\b[^>]*>", "", next(words for kind, words in entry["blocks"] if kind == "p"))
    heads = [re.sub(r"<[^>]+>", "", words) for kind, words in entry["blocks"] if kind == "h2"]
    last = next((re.sub(r"</?(blockquote|a)\b[^>]*>", "", words) for kind, words in reversed(entry["blocks"]) if kind == "quote"), "")
    covers = "" if not heads else """
          <h3>In this entry</h3>
          <ul>""" + "".join(f"\n            <li>{words}</li>" for words in heads) + "\n          </ul>"
    return f"""        <section class="window slim peek" id="entry-{entry["slug"]}">
          <h2>{esc(entry["h1"])}</h2>
          <div class="art">{DRAWINGS.get(entry["topic"], "")}</div>
          <p class="small muted">{kind_of(entry)} &middot; {time_tag(entry["date"])}</p>
          {first}{covers}{f"""
          <div class="takeaway">{last}</div>""" if last else ""}
          <p class="actions"><a class="btn btn-ink" href="{entry["url"]}"{NEW_TAB}>Read the whole entry</a></p>
        </section>"""


def peeks(entries):
    return "\n".join(peek(e) for e in entries)


def opens(entry):
    """What makes a link open an entry's window. Without the script it leads to the entry's page."""
    return f'href="{entry["url"]}" data-window="entry-{entry["slug"]}"'


def list_window(name, title, words, entries, url, button):
    rows = "".join(f"""
            <li><a {opens(e)}><strong>{esc(e["h1"])}</strong><span>{kind_of(e)}</span></a></li>""" for e in entries)
    return f"""        <section class="window slim peek" id="{name}">
          <h2>{esc(curl(title))}</h2>
          <p>{esc(curl(words))}</p>
          <ul class="report-rows">{rows}
          </ul>
          <p class="actions"><a class="btn btn-line" href="{url}"{NEW_TAB}>{button}</a></p>
        </section>"""


def threes(entries):
    """The entries in sets of three: the newest lab or story, then the two newest terms. When one kind runs out, the other fills in."""
    stories, terms = [e for e in entries if not e["term"]], [e for e in entries if e["term"]]
    sets = []
    while (stories or terms) and len(sets) < SETS:
        three = stories[:1] + terms[:2]
        del stories[:1], terms[:2]
        while len(three) < 3 and (stories or terms):
            three.append((terms or stories).pop(0))
        sets.append(three)
    return sets


def box(entry, first):
    """One box of a set. The first is the large one."""
    art = DRAWINGS.get(entry["topic"], "") if first else f'<b aria-hidden="true">{esc(entry["noteName"][:1].upper() if entry["term"] else entry["topic"][:1])}</b>'
    return f"""
              <li class="box {"box-lead" if first else "box-next"}">
                <div class="art">{art}</div>
                <div class="box-words">
                  <p class="box-kind">{kind_of(entry)}</p>
                  <h3><a {opens(entry)}>{esc(entry["h1"])}</a></h3>
                  <p>{esc(entry["summary"])}</p>
                  <p class="small muted">{time_tag(entry["date"])}</p>
                </div>
              </li>"""


def front_page(site, entries, topics, terms, settings):
    near = entries[:AT_HAND]
    sets = threes(entries)
    recent = "".join(f"""
          <ul class="three{" three-few" if len(three) < 3 else ""}" data-three{" hidden" if n else ""}>{"".join(box(e, not i) for i, e in enumerate(three))}
          </ul>""" for n, three in enumerate(sets))
    rest = f"""
          <p class="actions">
            <button class="btn btn-ink" type="button" data-older hidden>The three before</button>
            <button class="btn btn-line" type="button" data-newer hidden>Newer</button>
            <a class="btn btn-line" href="/blog/all.html"{NEW_TAB}>All entries</a>
          </p>""" if len(entries) > 3 else ""
    words = "" if not terms else f"""
    <section class="band deep">
      <div class="wrap">
        <h2 class="blog-part">Glossary</h2>
        <p>Technical terms, the way a security person looks at them.</p>
        <ul class="cards">{"".join(f"""
          <li class="box card"><b aria-hidden="true">{esc(e["noteName"][:1].upper())}</b><a {opens(e)}>{esc(e["noteName"])}</a></li>""" for e in sorted(terms[:ON_FRONT], key=lambda e: e["noteName"].lower()))}
        </ul>
        <p class="actions"><a class="btn btn-line" href="/blog/glossary.html"{NEW_TAB}>The glossary, A to Z</a></p>
      </div>
    </section>
"""
    listed = "" if not topics else f"""
        <div>
          <h2>Topics</h2>
          <ul class="tiles">{"".join(f"""
            <li class="box tile"><div class="art">{DRAWINGS.get(t, "")}</div><div class="box-words"><a href="{topic_url(t)}" data-window="topic-{t.lower().replace(" ", "-")}">{esc(t)}</a> <span class="small muted">{n} entries</span></div></li>""" for t, n in topics.items())}
          </ul>
        </div>"""
    main = f"""    <section class="open-page">
      <div class="wrap">
        <p class="kicker">Blog</p>
        <h1>Notes from the workbench</h1>
        <p class="lead">What I learn while I test and protect systems. Plain words first, with the technical part for those who want it.</p>
      </div>
    </section>

    <section class="band deep">
      <div class="wrap">
        <div data-threes>
          <h2 class="blog-part" tabindex="-1">Most recent</h2>{recent}{rest}
        </div>
{signup_box(site, "first", "Get the week&rsquo;s entries by email", settings, "        ").replace('class="signup"', 'class="signup signup-wide box"', 1)}
      </div>
    </section>

    <section class="band" data-ranks hidden>
      <div class="wrap split split-top split-even"></div>
    </section>
{words}
    <section class="band">
      <div class="wrap split split-top">{listed}
        <div>
          <h2>Ways to follow</h2>
          <ul class="tiles">
            <li class="box tile"><div class="art">{MAIL}</div><div class="box-words"><a href="/updates.html" data-window="updates">Get updates by email</a></div></li>
            <li class="box tile"><div class="art">{FEED}</div><div class="box-words"><a href="/feed.xml" data-window="feed">The feed, for a reader app</a></div></li>
          </ul>
        </div>
      </div>
    </section>
    <div class="band more">
      <div class="wrap">
        <section class="window slim" id="updates" data-name="the email list">
          <h2>Get updates by email</h2>
          {{{{updates-promise}}}}
          {{{{updates-form}}}}
          <p class="small"><a href="/privacy.html" data-window="privacy-list">Privacy</a></p>
        </section>
        <section class="window slim" id="feed" data-name="the feed">
          <h2>The feed, for a reader app</h2>
          <p>A reader app collects new entries from the sites you choose, without your email address. Give yours this address:</p>
          <p><code>{ORIGIN}/feed.xml</code></p>
          <p><a href="/feed.xml">Open the feed</a></p>
        </section>
{chr(10).join(list_window("topic-" + t.lower().replace(" ", "-"), settings["topics"][t]["h1"], settings["topics"][t]["lead"], [e for e in near if e["topic"] == t][:ON_FRONT], topic_url(t), f"All {n} entries") for t, n in topics.items())}
{peeks(near)}
{WINDOW_LIST}
      </div>
    </div>"""
    return page(site, "/blog/", title="Blog: notes from the workbench, R3Security", og_title="Notes from the workbench",
                description="Plain notes from testing and protecting systems, for owners and for the people who look after their computers.", body=main)


def feed(entries):
    def when(date):
        return format_datetime(datetime.datetime(date.year, date.month, date.day, 12, tzinfo=datetime.timezone.utc))
    items = "".join(f"""
    <item>
      <title>{esc(e["h1"])}</title>
      <link>{ORIGIN}{e["url"]}</link>
      <guid isPermaLink="true">{ORIGIN}{e["url"]}</guid>
      <pubDate>{when(e["date"])}</pubDate>
      <category>{esc(e["topic"])}</category>
      <description>{esc(e["summary"])}</description>
    </item>""" for e in entries[:20])
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Notes from the workbench, R3Security</title>
    <link>{ORIGIN}/blog/</link>
    <atom:link href="{ORIGIN}/feed.xml" rel="self" type="application/rss+xml"/>
    <description>What I learn while I test and protect systems, in plain words first.</description>
    <language>en-us</language>
    <lastBuildDate>{when(max(e["updated"] for e in entries))}</lastBuildDate>{items}
  </channel>
</rss>
"""


def sitemap(text, rows):
    """The blog's rows, in the place where they were. A day in it never goes back, and every other row stays as it is."""
    old = dict(re.findall(r"<loc>" + re.escape(ORIGIN) + r"(/blog/[^<]*)</loc><lastmod>([\d-]+)</lastmod>", text))
    new = "".join(f"  <url><loc>{ORIGIN}{url}</loc><lastmod>{max(str(date), old.get(url, ''))}</lastmod></url>\n" for url, date in rows)
    lines, at = [], None
    for line in text.splitlines(keepends=True):
        if f"<loc>{ORIGIN}/blog/" in line:
            at = len(lines) if at is None else at
        else:
            lines.append(line)
    if at is None:
        at = next(i for i, line in enumerate(lines) if "</urlset>" in line)
    return "".join(lines[:at]) + new + "".join(lines[at:])


def build(root, entries, settings, removed):
    site, files = Site(root), {}
    lost = {p.stem for p in (root / "blog").glob("*.html")} - NOT_ENTRIES - {e["slug"] for e in entries} - removed
    if lost:
        raise Mistake("these entries are on the site, but their files are not in the folder: " + ", ".join(sorted(lost)) + ". If one is gone on purpose, add --remove and its name")
    known = {e["slug"]: e for e in entries}
    named = {e["slug"]: link_up(e, known) for e in entries}
    for n, entry in enumerate(entries):   # the newest first
        files["blog/" + entry["slug"] + ".html"] = entry_page(site, entry, entries[n + 1] if n + 1 < len(entries) else None, entries[n - 1] if n else None, settings, named[entry["slug"]])
    count = {t: [e for e in entries if e["topic"] == t] for t in settings["topics"]}
    count = {t: found for t, found in count.items() if len(found) > 1}
    newest = max(e["updated"] for e in entries)
    rows = [("/blog/", newest)] + [(e["url"], e["updated"]) for e in entries]
    for topic, found in count.items():
        about = settings["topics"][topic]
        if len(about["title"]) > 60:
            raise Mistake(f"settings.json: the title of {topic} is longer than 60 characters")
        files[topic_url(topic)[1:]] = list_page(site, topic_url(topic), about["title"], about["description"], about["h1"], about["lead"], found, settings)
        rows.append((topic_url(topic), max(e["updated"] for e in found)))
    if len(entries) > 3:
        files["blog/all.html"] = list_page(site, "/blog/all.html", "All entries, Notes from the workbench, R3Security", "Every entry of the R3Security blog, the newest first.", "All entries", "Every one, the newest first.", entries, settings)
        rows.append(("/blog/all.html", newest))
    terms = [e for e in entries if e["term"]]
    if terms:
        files["blog/glossary.html"] = list_page(site, "/blog/glossary.html", "Security glossary, A to Z, R3Security", "Technical terms explained the way a security person looks at them: what each one is, how it is attacked and how to protect it.", "Glossary", "Technical terms, the way a security person looks at them.", sorted(terms, key=lambda e: e["noteName"].lower()), settings)
        rows.append(("/blog/glossary.html", max(e["updated"] for e in terms)))
    files["blog/index.html"] = front_page(site, entries, {t: len(f) for t, f in count.items()}, terms, settings)
    files["feed.xml"] = feed(entries)
    files["sitemap.xml"] = sitemap((root / "sitemap.xml").read_text(encoding="utf-8"), rows)
    known = {e["slug"]: {"title": e["h1"], "summary": e["summary"], "date": str(e["date"])} for e in entries}
    files["netlify/blog/entries.mjs"] = "// Written by build.py. The entries that a reader can vote and comment on.\nexport const ENTRIES = " + json.dumps(known, indent=2, ensure_ascii=False) + ";\n"
    gone = [p for p in [*(root / "blog/topics").glob("*.html"), *(root / "blog").glob("*.html")]
            if str(p.relative_to(root)) not in files and p.name != "ten-checks.html"]
    return files, gone


def main(words):
    folder, root, until, check, removed = None, HERE.parent.parent, datetime.date.today(), False, set()
    words = list(words)
    while words:
        word = words.pop(0)
        if word == "--check":
            check = True
        elif word in ("--site", "--until", "--remove") and words:
            value = words.pop(0)
            if word == "--site":
                root = pathlib.Path(value).expanduser().resolve()
            elif word == "--until":
                until = day(value, "--until")
            else:
                removed.add(value)
        elif word.startswith("-") or folder:
            sys.exit(__doc__)
        else:
            folder = pathlib.Path(word).expanduser().resolve()
    if not folder:
        sys.exit(__doc__)
    try:
        if not folder.is_dir():
            raise Mistake(f"there is no folder {folder}")
        settings = json.loads((root / "netlify/blog/settings.json").read_text(encoding="utf-8"))
        files, gone = build(root, read_all(folder, settings, until), settings, removed)
    except (Mistake, OSError, ValueError, KeyError) as wrong:
        print(f"MISTAKE\n  {wrong}\nNothing was written.")
        return 2
    changed = [name for name, text in files.items() if not (root / name).exists() or (root / name).read_text(encoding="utf-8") != text]
    for name in changed:
        print(("  differs   " if check else "  written   ") + name)
    for path in gone:
        print(("  extra     " if check else "  removed   ") + str(path.relative_to(root)))
    if not check:
        for name in changed:
            path = root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            new = path.with_name(path.name + ".new")
            new.write_text(files[name], encoding="utf-8")
            os.replace(new, path)
        for path in gone:
            path.unlink()
    print(f"{len(files)} files, " + ("all current" if not changed and not gone else f"{len(changed) + len(gone)} " + ("to bring up to date" if check else "brought up to date")))
    return 1 if check and (changed or gone) else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
