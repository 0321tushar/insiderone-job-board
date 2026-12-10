// The saved jobs, kept in one small JSON file on the server.
// The brief said a JSON file is enough and no database is needed: it is one
// file, nothing to install, and it still survives a restart.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

/** Where saved jobs go unless the caller passes another file (the tests do). */
export const DEFAULT_SAVED_FILE = new URL("../saved.json", import.meta.url);

// Two saves arriving at the same time must not both read the same old list and
// then overwrite each other, so writes to one file run one after another.
const writeQueues = new Map();

function asPath(file) {
  return typeof file === "string" ? file : fileURLToPath(file);
}

function inOrder(file, work) {
  const key = asPath(file);
  const previous = writeQueues.get(key) ?? Promise.resolve();
  const current = previous.then(work, work);
  writeQueues.set(key, current.then(() => {}, () => {}));
  return current;
}

/** The saved job ids, in the order they were saved. No file means none saved yet. */
export async function readSaved(file = DEFAULT_SAVED_FILE) {
  try {
    const parsed = JSON.parse(await readFile(file, "utf8"));
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
  } catch (err) {
    if (err.code === "ENOENT") return [];
    throw err;
  }
}

// Written to a temp file first and then renamed, so a crash halfway through
// cannot leave a half-written saved.json behind.
async function writeSaved(ids, file) {
  const path = asPath(file);
  await mkdir(dirname(path), { recursive: true });
  const temp = `${path}.tmp`;
  await writeFile(temp, `${JSON.stringify(ids, null, 2)}\n`, "utf8");
  await rename(temp, path);
}

/** Saves one job id. Saving a job that is already saved changes nothing. */
export function addSaved(jobId, file = DEFAULT_SAVED_FILE) {
  return inOrder(file, async () => {
    const ids = await readSaved(file);
    if (ids.includes(jobId)) return { saved: ids, added: false };
    const saved = [...ids, jobId];
    await writeSaved(saved, file);
    return { saved, added: true };
  });
}

/** Removes one job id. Removing one that is not saved changes nothing. */
export function removeSaved(jobId, file = DEFAULT_SAVED_FILE) {
  return inOrder(file, async () => {
    const ids = await readSaved(file);
    if (!ids.includes(jobId)) return { saved: ids, removed: false };
    const saved = ids.filter((id) => id !== jobId);
    await writeSaved(saved, file);
    return { saved, removed: true };
  });
}
