# Ourboard frontend

React 19 + Vite + react-konva client for Ourboard. Setup, environment variables and deployment are in the [root README](../README.md).

```bash
npm install
npm run dev     # http://localhost:5173, talks to http://localhost:5000
npm run build   # production build into dist/
npm run lint
```

Set `VITE_BACKEND_URL` at build time to point at a deployed backend.
