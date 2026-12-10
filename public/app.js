const jobsList = document.getElementById("jobs");
const savedList = document.getElementById("saved");
const savedEmpty = document.getElementById("saved-empty");
const search = document.getElementById("search");
const error = document.getElementById("error");

let currentJobs = [];
let savedIds = new Set();

function jobLine(job) {
  return `${job.title} at ${job.company}, ${job.location}. Rs ${job.stipend.toLocaleString("en-IN")} a month.`;
}

function row(job, label, onClick, disabled = false) {
  const li = document.createElement("li");
  const text = document.createElement("span");
  text.textContent = jobLine(job);
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.disabled = disabled;
  button.addEventListener("click", onClick);
  li.append(text, button);
  return li;
}

function renderJobs() {
  jobsList.replaceChildren(
    ...currentJobs.map((job) => {
      const saved = savedIds.has(job.id);
      return row(job, saved ? "Saved" : "Save", () => saveJob(job.id), saved);
    }),
  );
}

function renderSaved(savedJobs) {
  savedList.replaceChildren(...savedJobs.map((job) => row(job, "Remove", () => removeJob(job.id))));
  savedEmpty.hidden = savedJobs.length > 0;
}

// Every save and remove answers with the whole saved list, so the page just
// draws that instead of guessing what changed.
function applySaved(body) {
  const savedJobs = body.saved ?? [];
  savedIds = new Set(savedJobs.map((job) => job.id));
  renderSaved(savedJobs);
  renderJobs();
}

function showError(message) {
  error.textContent = message;
  error.hidden = !message;
}

async function send(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data;
}

async function saveJob(jobId) {
  try {
    applySaved(await send("POST", "/api/saved", { jobId }));
    showError("");
  } catch (err) {
    showError(err.message);
  }
}

async function removeJob(jobId) {
  try {
    applySaved(await send("DELETE", `/api/saved/${encodeURIComponent(jobId)}`));
    showError("");
  } catch (err) {
    showError(err.message);
  }
}

async function show(query = "") {
  const res = await fetch(`/api/jobs?q=${encodeURIComponent(query)}`);
  currentJobs = await res.json();
  renderJobs();
}

async function loadSaved() {
  try {
    applySaved(await send("GET", "/api/saved"));
  } catch (err) {
    showError(err.message);
  }
}

search.addEventListener("input", () => show(search.value));
show();
loadSaved();
