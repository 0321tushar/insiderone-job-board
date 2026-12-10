# Job board with saved jobs

A small job board for an insiderOne work sample. The jobs and the companies are
made up.

Node 20 or newer, and no packages to install.

## Run it

```
npm start      # then open http://localhost:3000
npm test       # runs the tests in test/
```

## What is here

- `server.js`: the web server. The jobs API, the saved-jobs API and the page.
- `lib/jobs.js`: reading and searching the jobs. Pure functions.
- `lib/saved.js`: the saved-jobs store: one JSON file on disk.
- `jobs.json`: the jobs.
- `public/`: the page and its script.
- `test/`: tests, using Node's built-in test runner.

## What I built

Saved jobs on top of the starter.

- A **Save** button on every job in the list. Once a job is saved its button
  reads **Saved** and is disabled, so the page cannot save the same job twice.
- A **Saved jobs** list on the same page, in the order the jobs were saved, with
  a **Remove** button on each one.
- The API behind it:

  | Method | Path | What it does |
  | --- | --- | --- |
  | `GET` | `/api/saved` | the saved jobs as whole jobs, oldest first |
  | `POST` | `/api/saved` | body `{ "jobId": "j1" }`. 201 for a new save, 200 when it was already saved |
  | `DELETE` | `/api/saved/:jobId` | removes it. 200 whether or not it was in the list |

- Saved jobs live in `saved.json` next to `server.js`, so they are still there
  after a page reload or a restart of the server. The file is created on the
  first save and is listed in `.gitignore`.
- Saving the same job twice keeps one copy. The store checks the id before it
  writes, and a duplicate save answers 200 with `added: false`.
- An unknown job id gets a clear error, not a crash:
  `404 { "error": "No job with id nope" }`, on both save and remove. A missing or
  non-string `jobId`, or a body that is not JSON, is a `400` with a message.
- The page draws whatever saved list the API answers with, so it never has to
  guess what changed on the server.

## How to run the tests

`npm test` runs Node's built-in test runner (`node --test`) over `test/`.
There are 19 tests:

- `test/jobs.test.js` (3, from the starter): the jobs load, search matches title,
  company and place, and an unknown id is `null`.
- `test/saved.test.js` (7): the store on its own. Nothing is saved before the
  first save, a save lands on disk, a duplicate keeps one copy, the save order is
  kept, a remove takes the id off the file, removing an id that was never saved
  changes nothing, and five saves fired at once are all kept.
- `test/api.test.js` (9): the real server on a free port. The list starts empty,
  a save shows up in `GET /api/saved`, a duplicate save keeps one copy, a remove
  takes it off the list, removing an id that was never saved is harmless, an
  unknown id is a 404 on both routes and the server keeps serving afterwards, bad
  bodies are a 400, saved jobs are still there after a restart, and the original
  jobs search still works.

Each test gives the server its own temp file (`createApp({ savedFile })`), so
running the tests never touches the real `saved.json`.

## One decision, and why

**A JSON file with ordered, atomic writes instead of a database.** The brief says
a JSON file on the server is enough, and for one small list it is: no dependency
to install, and the data outlives a restart. A file store has two usual ways to
go wrong, and `lib/saved.js` handles both. Writes go to `saved.json.tmp` and are
then renamed onto `saved.json`, so a crash halfway through cannot leave a
half-written file behind. And reads and writes of the same file are queued one at
a time, so two saves arriving together cannot both read the same old list and
then overwrite each other; `test/saved.test.js` covers that with five parallel
saves.

The other decision worth naming: every save and remove answers with the whole
saved list, not just the row that changed. The page then has one path, draw what
came back, and the list it shows always matches the server.

## What I would do next

- Move the store to SQLite or Postgres, with a unique index on the job id, so the
  one-copy rule is enforced by the database instead of by reading first.
- Saved jobs per person: a session or a signed-in user, with the saved list keyed
  by that user.
- Update a single row after a save instead of redrawing both lists, and show a
  failed request as a message next to that job.
- A browser test for the page itself; the tests now cover the store and the API,
  not the DOM.
- Serve the page from a real static handler if `public/` grows past two files.
