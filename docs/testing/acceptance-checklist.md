# OurBoard acceptance checklist

Manual acceptance tests for the functional requirements (FR, report Ch. 3.1), non-functional requirements (NFR, Ch. 3.2) and use cases (UC, Ch. 3.3). Run them on the deployed app, or locally with the backend and frontend both running.

**Setup:** two browsers (or one normal and one private window) signed in as two different accounts, **User A** and **User B**. Fill in Result (Pass / Fail) and keep a screenshot for each row as evidence.

Tested on: ____________ App URL: ____________ Browsers: ____________ Tester: ____________

## Use cases

### UC1 Join a Session (includes Login)

| ID | Steps | Expected result | Result | Evidence |
|---|---|---|---|---|
| UC1-1 | Open the app, create an account with a new username and a 6+ character password. | Signed in and shown the boards screen. | | |
| UC1-2 | Try to create an account with a username already in use (any upper/lower case). | Error "That username is taken"; no account created. | | |
| UC1-3 | Try a 2-letter username, then a 5-character password. | Clear error for each; no account created. | | |
| UC1-4 | Sign out, sign in with the right password. | Signed in; boards screen lists your boards. | | |
| UC1-5 | Sign in with a wrong password, then with an unknown username. | Same "Wrong username or password" message both times. | | |
| UC1-6 | User A creates a board with a name and a 4+ character board password. | Board opens, empty. It shows under A's boards. | | |
| UC1-7 | User B joins A's board by name with a wrong board password. | "Wrong board password"; B stays on the boards screen. | | |
| UC1-8 | User B joins with the right board password, goes back to Boards, then opens it again. | B gets in; the board now appears in B's shared boards and opens without the password. | | |
| UC1-9 | User A tries to create a 5th board. | Refused: at most 4 boards per account. | | |

### UC2 Collaborate on the canvas

| ID | Steps | Expected result | Result | Evidence |
|---|---|---|---|---|
| UC2-1 | A and B open the same board. A draws a pen stroke, a rectangle, a sticky note and a text label. | Each appears on B's screen straight away. | | |
| UC2-2 | B moves, resizes and rotates one of A's shapes. | A sees the change straight away. | | |
| UC2-3 | A deletes a shape, then presses Undo. | The shape disappears and comes back on both screens. | | |
| UC2-4 | Open a third window on a **different** board and draw. | Nothing from it appears on A's or B's board. | | |
| UC2-5 *(alt. path)* | In B's browser, turn off the network (dev tools > Network > Offline) for ~20 s while A keeps drawing. | B's status dot turns yellow ("Reconnecting..."). | | |
| UC2-6 *(alt. path)* | Turn B's network back on. | Dot turns green; A's shapes drawn meanwhile appear on B's board without reloading. | | |

### UC3 Generate from Text / Sketch prompts

| ID | Steps | Expected result | Result | Evidence |
|---|---|---|---|---|
| UC3-1 | Type "flowchart for logging in with a retry if the password is wrong" and press Generate. | A tidy flowchart appears in empty space: Start/End pills, a yellow decision diamond, Yes/No labels, the retry loop drawn around the side. B sees it too. | | |
| UC3-2 | Generate "use case diagram for a library system with students and librarians". | A system boundary with use cases inside and stick-figure actors outside, joined by lines. | | |
| UC3-3 | Press Undo once after a generated diagram. | The whole diagram is removed, on both screens. | | |
| UC3-4 | Draw a rough box, a rough diamond and an arrow between them with the pen, write a word inside the box, select them all and press Convert. | The sketch is replaced by clean shapes in roughly the same place, with the word as the box's label. | | |
| UC3-5 *(alt. path)* | Generate with a meaningless prompt such as "asdfgh", or with the backend's Gemini key removed. | Nothing is drawn; an error message appears so the user can rephrase. The board is unchanged. | | |

### UC4 Request Explanation

| ID | Steps | Expected result | Result | Evidence |
|---|---|---|---|---|
| UC4-1 | Select part of a diagram (drag a selection box) and press Explain. | Button shows "Explaining..."; an "AI Explanation" panel opens on the right with a 2–4 sentence explanation. | | |
| UC4-2 | Check B's screen during UC4-1. | B's board is unchanged; the explanation is only shown to A. | | |
| UC4-3 | Select a random scribble and press Explain. | The explanation says honestly that the content isn't clear. | | |
| UC4-4 | Close the panel with ×. | Panel closes; board unchanged. | | |

### UC5 Save / Load Collaborative Session

| ID | Steps | Expected result | Result | Evidence |
|---|---|---|---|---|
| UC5-1 | Draw some shapes and press Save. | A "saved" status message appears. | | |
| UC5-2 | Both users close their browsers, sign in again and open the board. | All shapes are there (auto-save). | | |
| UC5-3 | A draws a shape, B presses Load. | Both screens show the saved board. | | |
| UC5-4 | Add a picture (Image button or Ctrl+V), reload the page. | The picture is still there. | | |
| UC5-5 | A deletes the board from the boards screen while B has it open. | B is sent back to the boards list; the board is gone for both. | | |

## Functional requirements

Each requirement is covered by the use case rows above. Mark it Pass when all its rows pass.

| ID | Requirement | Covered by | Automated tests | Result |
|---|---|---|---|---|
| FR1 | Multiple users collaborate on a shared canvas at the same time over WebSockets | UC1-6 to UC1-8, UC2-1 to UC2-6 | Sign-in tokens used by the WebSocket connection: `tokens.test.js` | |
| FR2 | AI generates structured diagrams from a text prompt | UC3-1 to UC3-3, UC3-5 | `layoutDiagram.test.js`, `aiOutput.test.js` | |
| FR3 | AI converts rough hand-drawn sketches into formatted shapes | UC3-4 | `aiOutput.test.js` (sketch shape checks) | |
| FR4 | On-demand technical explanations for a selected canvas area | UC4-1 to UC4-4 | none (output is free text from the AI) | |

## Non-functional requirements

| ID | Requirement | How to check | Measured | Result |
|---|---|---|---|---|
| NFR1 | Near-zero-delay updates | Draw in A, watch B side by side; record the delay with a phone video if needed. Target: under 0.5 s on the deployed app. | | |
| NFR2 | Concurrent sessions don't slow the AI | Time a Generate with one user, then while 2–3 others draw on other boards. Times should be similar (about 10–15 s for Generate). | | |
| NFR3 | Lightweight, easy UI | Ask someone new to sign up, create a board and generate a diagram without help; note anything they got stuck on. | | |
| NFR4 | Works in all modern browsers, no plugins | Run UC2-1 and UC3-1 in Chrome, Firefox, Edge and Safari (if available). | | |
| — | Security: passwords and tickets | Covered by `auth.test.js` and `tokens.test.js` (hashed passwords, edited/expired tickets rejected, NoSQL-injection guard). | 42/42 automated tests pass | |
