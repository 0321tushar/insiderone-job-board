// A small job board: a JSON API and one page. Run with `npm start`.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { findJob, loadJobs, searchJobs } from "./lib/jobs.js";
import { addSaved, readSaved, removeSaved } from "./lib/saved.js";

const PORT = Number(process.env.PORT ?? 3000);
const MAX_BODY_BYTES = 10_000;

function sendJson(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

/** Reads a small JSON body. Throws when the body is too big or not JSON. */
async function readJsonBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error("Body too large");
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

/** Saved ids as whole jobs, in saved order. Ids no longer in jobs.json are skipped. */
function toSavedJobs(jobs, ids) {
  return ids.map((id) => findJob(jobs, id)).filter(Boolean);
}

/**
 * The server. `savedFile` is where the saved ids live, so the tests can point
 * it at a temp file and never touch the real saved.json.
 */
export function createApp({ savedFile = process.env.SAVED_FILE } = {}) {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");

      if (req.method === "GET" && url.pathname === "/api/jobs") {
        const jobs = await loadJobs();
        return sendJson(res, 200, searchJobs(jobs, url.searchParams.get("q")));
      }

      if (req.method === "GET" && url.pathname === "/api/saved") {
        const [jobs, ids] = await Promise.all([loadJobs(), readSaved(savedFile)]);
        return sendJson(res, 200, { saved: toSavedJobs(jobs, ids) });
      }

      if (req.method === "POST" && url.pathname === "/api/saved") {
        let body;
        try {
          body = await readJsonBody(req);
        } catch {
          return sendJson(res, 400, { error: 'Send a JSON body like { "jobId": "j1" }' });
        }
        const jobId = typeof body.jobId === "string" ? body.jobId.trim() : "";
        if (!jobId) return sendJson(res, 400, { error: "jobId is required" });

        const jobs = await loadJobs();
        if (!findJob(jobs, jobId)) return sendJson(res, 404, { error: `No job with id ${jobId}` });

        const { saved, added } = await addSaved(jobId, savedFile);
        return sendJson(res, added ? 201 : 200, { saved: toSavedJobs(jobs, saved), added });
      }

      if (req.method === "DELETE" && url.pathname.startsWith("/api/saved/")) {
        const jobId = decodeURIComponent(url.pathname.slice("/api/saved/".length));
        if (!jobId) return sendJson(res, 400, { error: "jobId is required" });

        const jobs = await loadJobs();
        if (!findJob(jobs, jobId)) return sendJson(res, 404, { error: `No job with id ${jobId}` });

        const { saved, removed } = await removeSaved(jobId, savedFile);
        return sendJson(res, 200, { saved: toSavedJobs(jobs, saved), removed });
      }

      if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/app.js")) {
        const file = url.pathname === "/" ? "index.html" : "app.js";
        const type = file.endsWith(".html") ? "text/html" : "text/javascript";
        const body = await readFile(new URL(`./public/${file}`, import.meta.url));
        res.writeHead(200, { "content-type": `${type}; charset=utf-8` });
        return res.end(body);
      }

      sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      console.error(err);
      sendJson(res, 500, { error: "Something went wrong" });
    }
  });
}

// Started directly (npm start), not imported by a test.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createApp().listen(PORT, () => console.log(`Job board on http://localhost:${PORT}`));
}
