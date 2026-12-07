# Ourboard

**Collaborative Whiteboard with AI Integration** — TM471 graduation project, Arab Open University.

Ourboard is a real-time whiteboard that several people can draw on at the same time. It adds three AI features on top of the shared canvas:

| Requirement (report Ch. 3.1) | Where to find it in the app |
| --- | --- |
| 1. Real-time collaboration over WebSockets | Open the same board in two browsers; every shape appears in both instantly |
| 2. Generate a diagram from a text prompt | Type into **"Describe a diagram to generate..."** and press Generate |
| 3. Convert a rough sketch into clean shapes | Draw with the pen, select it, press **Convert** |
| 4. Explain a selected part of the board | Select shapes, press **Explain**; the answer opens in a side panel |

Boards are saved to MongoDB and auto-load when someone joins, so late joiners see what is already there. Users sign in with an account, and each board is protected by its own password.

## Tech stack

- **Frontend** (`frontend/`): React 19, Vite, react-konva (canvas), socket.io-client
- **Backend** (`backend/`): Node.js, Express 5, Socket.IO, MongoDB via Mongoose, JWT + bcrypt for sign-in
- **AI**: Google Gemini through `@google/genai` (`backend/services/generateDiagram.js`). The AI returns only a diagram's content; `backend/services/layoutDiagram.js` positions it, so layouts are tidy every time.

## Prerequisites

- **Node.js 22** (or 20.19+) and npm
- A **MongoDB** database. A free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster works, as does a local `mongod`.
- A **Gemini API key** from [Google AI Studio](https://aistudio.google.com/apikey). Without it the board still works; only Generate, Convert and Explain fail.

## Run it locally

You need two terminals: one for the backend, one for the frontend.

### 1. Backend (port 5000)

```bash
cd backend
npm install
```

Create `backend/.env` (it is git-ignored):

```env
JWT_SECRET=any-long-random-string
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/ourboard
GEMINI_API_KEY=your-gemini-key
# FRONTEND_URL is only needed in deployment; localhost:5173 is always allowed
```

Then start it:

```bash
node index.js
```

You should see `Connected to MongoDB`. If `JWT_SECRET` is missing the server stops straight away with a message saying so.

### 2. Frontend (port 5173)

```bash
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173>. The frontend talks to `http://localhost:5000` by default, so no frontend config is needed locally.

### 3. Try it

1. Register an account (username 3 to 20 letters, numbers or `_`; password at least 6 characters).
2. Create a board and give it a password (at least 4 characters). Each account can own up to 4 boards.
3. Open a second browser or a private window, sign in as another user, and join the same board with its name and password.
4. Draw in one window and watch it appear in the other, then try Generate, Convert and Explain.

## Environment variables

### Backend (`backend/.env` locally, or Render's Environment settings)

| Variable | Required | What it does |
| --- | --- | --- |
| `JWT_SECRET` | Yes | Signs the sign-in tokens (valid 7 days). The server refuses to start without it. |
| `MONGODB_URI` | Yes | MongoDB connection string where users and boards are stored. |
| `GEMINI_API_KEY` | For AI features | Key for Google Gemini, used by Generate, Convert and Explain. |
| `FRONTEND_URL` | In deployment | The deployed frontend's address, e.g. `https://ourboard.vercel.app` (no trailing slash). Added to the CORS allow-list next to `http://localhost:5173`. |
| `PORT` | No | Port to listen on. Defaults to 5000; Render sets it for you. |

### Frontend (set at build time, in Vercel's Environment Variables)

| Variable | Required | What it does |
| --- | --- | --- |
| `VITE_BACKEND_URL` | In deployment | The deployed backend's address, e.g. `https://ourboard-api.onrender.com`. Defaults to `http://localhost:5000`. |

## Deployment

The backend runs on **Render** and the frontend on **Vercel**. Deploy the backend first, because the frontend needs its address.

### Backend: Render Web Service

1. In Render, choose **New > Web Service** and connect this repository.
2. Settings:
   - **Root Directory:** `backend`
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `node index.js`
3. Under **Environment**, add `JWT_SECRET`, `MONGODB_URI` and `GEMINI_API_KEY`.
4. In MongoDB Atlas, under **Network Access**, allow connections from Render (for a student project, `0.0.0.0/0` is the simplest).
5. Deploy and copy the service URL, e.g. `https://ourboard-api.onrender.com`.

### Frontend: Vercel

1. In Vercel, choose **Add New > Project** and import this repository.
2. Set **Root Directory** to `frontend`. Vercel detects Vite, so the build command (`npm run build`) and output directory (`dist`) need no changes.
3. Under **Environment Variables**, add `VITE_BACKEND_URL` set to the Render backend URL from the step above.
4. Deploy and copy the production URL. Every pull request also gets its own preview deployment.

### Connect the two

Go back to the Render service, add `FRONTEND_URL` set to the Vercel production URL, and save; Render redeploys it. Without this step the browser blocks the frontend's requests (a CORS error in the console). Only that one address is allowed, so Vercel preview deployments can load the page but cannot sign in.

> On Render's free plan the backend sleeps after about 15 minutes idle, so the first sign-in after a pause can take up to a minute. Open the backend URL a minute before a demo to wake it.

## Project structure

```
backend/
  index.js                  Express + Socket.IO server: boards, saving, AI events
  routes/auth.js            POST /api/auth/register and /api/auth/login
  services/tokens.js        JWT create/verify
  services/generateDiagram.js  Gemini calls: generate, convert sketch, explain
  services/layoutDiagram.js    Positions AI diagrams (flowcharts, use case diagrams)
  models/                   Mongoose models: User, Board
frontend/
  src/Root.jsx              Switches between sign-in, board list and the board
  src/AuthScreen.jsx        Register / sign in
  src/BoardsScreen.jsx      Create, join and delete boards
  src/App.jsx               The whiteboard canvas and toolbar
  src/socket.js             Shared Socket.IO connection (reads VITE_BACKEND_URL)
docs/claude-memory/         Project notes: requirements, timeline
```

## Troubleshooting

- **`JWT_SECRET is missing`**: create `backend/.env` as shown above and restart the backend.
- **`MongoDB connection failed`**: check `MONGODB_URI`, and that your IP (or Render) is allowed in Atlas Network Access.
- **CORS error in the browser console**: in deployment, `FRONTEND_URL` on the backend must exactly match the frontend's address, with no trailing slash.
- **Generate / Convert / Explain show an error**: check `GEMINI_API_KEY` on the backend.
