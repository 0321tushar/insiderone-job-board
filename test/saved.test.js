import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addSaved, readSaved, removeSaved } from "../lib/saved.js";

// Every test gets its own empty file, so nothing here touches the real saved.json.
async function tempFile() {
  const dir = await mkdtemp(join(tmpdir(), "job-board-saved-"));
  return { file: join(dir, "saved.json"), cleanup: () => rm(dir, { recursive: true, force: true }) };
}

test("nothing is saved before the first save", async (t) => {
  const { file, cleanup } = await tempFile();
  t.after(cleanup);
  assert.deepEqual(await readSaved(file), []);
});

test("a saved job is written to the file", async (t) => {
  const { file, cleanup } = await tempFile();
  t.after(cleanup);

  const result = await addSaved("j1", file);
  assert.deepEqual(result, { saved: ["j1"], added: true });
  assert.deepEqual(await readSaved(file), ["j1"]);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), ["j1"]);
});

test("saving the same job twice keeps one copy", async (t) => {
  const { file, cleanup } = await tempFile();
  t.after(cleanup);

  await addSaved("j2", file);
  const again = await addSaved("j2", file);
  assert.deepEqual(again, { saved: ["j2"], added: false });
  assert.deepEqual(await readSaved(file), ["j2"]);
});

test("saved jobs stay in the order they were saved", async (t) => {
  const { file, cleanup } = await tempFile();
  t.after(cleanup);

  await addSaved("j3", file);
  await addSaved("j1", file);
  await addSaved("j2", file);
  assert.deepEqual(await readSaved(file), ["j3", "j1", "j2"]);
});

test("a removed job is gone from the file", async (t) => {
  const { file, cleanup } = await tempFile();
  t.after(cleanup);

  await addSaved("j1", file);
  await addSaved("j4", file);
  const result = await removeSaved("j1", file);
  assert.deepEqual(result, { saved: ["j4"], removed: true });
  assert.deepEqual(await readSaved(file), ["j4"]);
});

test("removing a job that was never saved changes nothing", async (t) => {
  const { file, cleanup } = await tempFile();
  t.after(cleanup);

  await addSaved("j1", file);
  const result = await removeSaved("j9", file);
  assert.deepEqual(result, { saved: ["j1"], removed: false });
  assert.deepEqual(await readSaved(file), ["j1"]);
});

test("saves arriving together are all kept", async (t) => {
  const { file, cleanup } = await tempFile();
  t.after(cleanup);

  await Promise.all(["j1", "j2", "j3", "j4", "j5"].map((id) => addSaved(id, file)));
  assert.deepEqual(await readSaved(file), ["j1", "j2", "j3", "j4", "j5"]);
});
