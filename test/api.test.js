import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server.js";

// Starts the real server on a free port with its own saved file, runs the
// checks, then closes it. Nothing here touches the real saved.json.
async function withServer(run) {
  const dir = await mkdtemp(join(tmpdir(), "job-board-api-"));
  const savedFile = join(dir, "saved.json");
  const server = createApp({ savedFile });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  const call = async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };

  try {
    await run({ base, savedFile, call });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  }
}

test("the saved list starts empty", async () => {
  await withServer(async ({ call }) => {
    const res = await call("GET", "/api/saved");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.saved, []);
  });
});

test("saving a job puts it on the saved list", async () => {
  await withServer(async ({ call }) => {
    const saved = await call("POST", "/api/saved", { jobId: "j1" });
    assert.equal(saved.status, 201);
    assert.equal(saved.body.added, true);
    assert.deepEqual(saved.body.saved.map((j) => j.id), ["j1"]);
    assert.equal(saved.body.saved[0].title, "Data Analyst Intern");

    const list = await call("GET", "/api/saved");
    assert.deepEqual(list.body.saved.map((j) => j.id), ["j1"]);
  });
});

test("saving the same job twice keeps one copy", async () => {
  await withServer(async ({ call }) => {
    await call("POST", "/api/saved", { jobId: "j2" });
    const again = await call("POST", "/api/saved", { jobId: "j2" });
    assert.equal(again.status, 200);
    assert.equal(again.body.added, false);
    assert.deepEqual(again.body.saved.map((j) => j.id), ["j2"]);

    const list = await call("GET", "/api/saved");
    assert.equal(list.body.saved.length, 1);
  });
});

test("removing a saved job takes it off the list", async () => {
  await withServer(async ({ call }) => {
    await call("POST", "/api/saved", { jobId: "j1" });
    await call("POST", "/api/saved", { jobId: "j3" });

    const removed = await call("DELETE", "/api/saved/j1");
    assert.equal(removed.status, 200);
    assert.equal(removed.body.removed, true);
    assert.deepEqual(removed.body.saved.map((j) => j.id), ["j3"]);

    const list = await call("GET", "/api/saved");
    assert.deepEqual(list.body.saved.map((j) => j.id), ["j3"]);
  });
});

test("removing a job that is not saved is harmless", async () => {
  await withServer(async ({ call }) => {
    const removed = await call("DELETE", "/api/saved/j4");
    assert.equal(removed.status, 200);
    assert.equal(removed.body.removed, false);
    assert.deepEqual(removed.body.saved, []);
  });
});

test("an unknown job id gets a clear 404, not a crash", async () => {
  await withServer(async ({ call }) => {
    const saved = await call("POST", "/api/saved", { jobId: "nope" });
    assert.equal(saved.status, 404);
    assert.match(saved.body.error, /No job with id nope/);

    const removed = await call("DELETE", "/api/saved/nope");
    assert.equal(removed.status, 404);
    assert.match(removed.body.error, /No job with id nope/);

    // The server is still serving after the bad requests.
    const list = await call("GET", "/api/saved");
    assert.equal(list.status, 200);
    assert.deepEqual(list.body.saved, []);
  });
});

test("a save without a usable jobId is a 400", async () => {
  await withServer(async ({ call }) => {
    for (const body of [{}, { jobId: "" }, { jobId: 42 }, { jobId: null }]) {
      const res = await call("POST", "/api/saved", body);
      assert.equal(res.status, 400, `expected 400 for ${JSON.stringify(body)}`);
      assert.equal(res.body.error, "jobId is required");
    }

    const notJson = await call("POST", "/api/saved", "jobId=j1");
    assert.equal(notJson.status, 400);
    assert.match(notJson.body.error, /JSON/);
  });
});

test("saved jobs are still there after a restart", async () => {
  const dir = await mkdtemp(join(tmpdir(), "job-board-restart-"));
  const savedFile = join(dir, "saved.json");
  try {
    const first = createApp({ savedFile });
    await new Promise((resolve) => first.listen(0, "127.0.0.1", resolve));
    const firstBase = `http://127.0.0.1:${first.address().port}`;
    await fetch(`${firstBase}/api/saved`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: "j6" }),
    });
    await new Promise((resolve) => first.close(resolve));

    const second = createApp({ savedFile });
    await new Promise((resolve) => second.listen(0, "127.0.0.1", resolve));
    const secondBase = `http://127.0.0.1:${second.address().port}`;
    const res = await fetch(`${secondBase}/api/saved`);
    const body = await res.json();
    await new Promise((resolve) => second.close(resolve));

    assert.deepEqual(body.saved.map((j) => j.id), ["j6"]);
    assert.deepEqual(JSON.parse(await readFile(savedFile, "utf8")), ["j6"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("the jobs list and its search still work", async () => {
  await withServer(async ({ call }) => {
    const all = await call("GET", "/api/jobs");
    assert.equal(all.status, 200);
    assert.ok(all.body.length >= 8);

    const remote = await call("GET", "/api/jobs?q=remote");
    assert.deepEqual(remote.body.map((j) => j.id), ["j1", "j3", "j6", "j8"]);
  });
});
