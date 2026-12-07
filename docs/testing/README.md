# Testing OurBoard

Two kinds of evidence back the report's testing chapter:

1. **Automated backend tests** (unit and integration), in `backend/test/`. They run in about a second and need no database, no Gemini key and no internet.
2. **A manual acceptance checklist**, in [acceptance-checklist.md](acceptance-checklist.md), which walks through the four functional requirements and five use cases from the report (Ch. 3) on the running app.

## Running the automated tests

```bash
cd backend
npm install
npm test
```

They use Node's built-in test runner (`node --test`), so no extra packages are installed. Expected result: `# pass 42`, `# fail 0`.

## What the automated tests cover

| File | Kind | What it checks | Report link |
|---|---|---|---|
| `tokens.test.js` (6 tests) | Unit | Sign-in tickets (JWT): a ticket reads back as the right user, lasts 7 days, and is rejected if edited, signed with another secret, expired, missing or made up. | UC1 Join a Session (Login) |
| `auth.test.js` (11 tests) | Integration | The real `/api/auth/register` and `/api/auth/login` routes over HTTP, with MongoDB replaced by an in-memory stand-in: account creation, lower-case usernames, input rules, taken usernames (including two sign-ups at once), passwords stored only as bcrypt hashes, the same error for a wrong password and an unknown user, the NoSQL-injection guard, and database failures. | UC1 Join a Session (Login) |
| `layoutDiagram.test.js` (14 tests) | Unit | The code that positions AI diagrams: flowcharts run top to bottom with straight arrows between rows, each step type gets its shape and colour, Yes/No branches sit side by side, loops and row-skipping arrows go around the diagram instead of through it, labels size their boxes, no boxes overlap, and use case diagrams put use cases inside a titled boundary with actors outside, plain lines for actors and dashed «include» arrows. | FR2 Text-to-diagram, UC3 Generate |
| `aiOutput.test.js` (11 tests) | Unit | The checks applied to whatever Gemini returns: diagrams of the wrong kind or with no usable steps are refused (the app then shows an error, the report's UC3 alternative path), wrong node types, repeated ids and broken edges are dropped, sizes are capped, and converted sketch shapes are forced into the board's shape format and palette. | FR2, FR3 Sketch convert, UC3 alt. path |

To make the AI-output checks testable, two internal helpers in `backend/services/generateDiagram.js` (`cleanDiagram`, `sanitizeShape`) are now exported. Their behaviour is unchanged.

## What is not automated, and why

- **Real-time sync over Socket.IO, board passwords and save/load** live in `backend/index.js`, which connects to MongoDB and starts the server as soon as it is loaded, so it can't be imported by a test without a database. These are covered by the manual checklist (FR1, UC2, UC5).
- **Calls to Gemini** are not made in tests: answers vary from run to run and each call costs money and time. The tests instead check everything our own code does with the answer.
- **The React frontend** has no automated tests; its behaviour is covered by the manual checklist.
