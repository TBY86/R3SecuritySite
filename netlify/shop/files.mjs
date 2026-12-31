// The files that are sold. They are in Netlify Blobs, which has no public address, and never in Git.
// With test keys the real files stay shut: a try gets what is in "reports-test", or in a folder on this computer.
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export async function fileOf(name, real) {
  const folder = process.env.REPORTS_FOLDER;
  if (folder && !real) return readFile(join(folder, name));
  const { getStore } = await import("@netlify/blobs");
  const file = await getStore(real ? "reports" : "reports-test").get(name, { type: "arrayBuffer" });
  return file && Buffer.from(file);
}
