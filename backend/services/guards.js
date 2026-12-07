// Small server-side safety checks, kept in one place so index.js stays readable.
//
// 1. Shape checks: a shape:add / shape:update / shape:delete message is only passed on to
//    the rest of the board if it looks like a real board shape. A broken or hostile message
//    is dropped here instead of crashing or corrupting everyone else's canvas.
// 2. AI guards: each user may only run a few AI requests per minute and one at a time, and
//    any request that takes too long is stopped with a clear message, so a slow or failing
//    Gemini call can never leave the demo stuck on "Generating…".

// ---------------------------------------------------------------------------------------
// 1. Shape checks
// ---------------------------------------------------------------------------------------

// Every shape type the board can draw (frontend SHAPE_TOOLS + BOX_TYPES, plus the freehand
// "line", "text" and "image"). The dashed arrow and highlighter are stored as "arrow" and "line"
export const SHAPE_TYPES = new Set([
  'rect', 'circle', 'pill', 'diamond', 'parallelogram', 'cylinder',
  'actor', 'usecase', 'boundary', 'sticky', 'table',
  'arrow', 'line', 'text', 'image',
]);

const MAX_ID_LENGTH = 100;
// A picture shape carries its image as text (the browser shrinks it to 300 KB), so one
// shape may be fairly big — but nothing near the 8 MB socket limit
export const MAX_SHAPE_BYTES = 1024 * 1024;
// A long freehand stroke is a list of x,y pairs; 20,000 numbers is far more than a real one
const MAX_POINTS = 20000;
// Coordinates beyond this are almost certainly a bug, and would throw the canvas off
const MAX_COORDINATE = 1_000_000;

const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const isSafeNumber = (value) =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= MAX_COORDINATE;

const isValidId = (id) => typeof id === 'string' && id.length > 0 && id.length <= MAX_ID_LENGTH;

// Returns null when the shape is fine, otherwise a short reason (used for the server log)
export function checkShape(shape) {
  if (!isPlainObject(shape)) return 'not an object';
  if (!isValidId(shape.id)) return 'missing or bad id';
  if (!SHAPE_TYPES.has(shape.type)) return `unknown type ${JSON.stringify(shape.type)}`;

  for (const key of ['x', 'y', 'width', 'height', 'rotation']) {
    if (shape[key] !== undefined && !isSafeNumber(shape[key])) return `bad ${key}`;
  }
  if (shape.points !== undefined) {
    if (!Array.isArray(shape.points) || shape.points.length > MAX_POINTS) return 'bad points';
    if (!shape.points.every(isSafeNumber)) return 'bad points';
  }
  if (shape.text !== undefined && typeof shape.text !== 'string') return 'bad text';

  // Measured last, because it walks the whole shape
  let size;
  try {
    size = JSON.stringify(shape).length;
  } catch {
    return 'cannot be sent';
  }
  if (size > MAX_SHAPE_BYTES) return 'too big';
  return null;
}

// Checks one live shape event. Returns null when it may be broadcast, otherwise the reason
export function checkShapeEvent(event, payload) {
  if (event === 'shape:delete') {
    return isPlainObject(payload) && isValidId(payload.id) ? null : 'missing or bad id';
  }
  return checkShape(payload);
}

// ---------------------------------------------------------------------------------------
// 2. AI guards
// ---------------------------------------------------------------------------------------

export const AI_TIMEOUT_MS = 60 * 1000; // Generate usually takes ~12 s, Explain ~3 s
export const AI_REQUESTS_PER_WINDOW = 6;
export const AI_WINDOW_MS = 60 * 1000;
export const MAX_PROMPT_LENGTH = 1000;
const MAX_IMAGE_BASE64_LENGTH = 6 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

// Thrown for the problems below; its message is shown to the user as it is
export class GuardError extends Error {}

// Rejects with a friendly message if the promise hasn't settled within `ms`. The Gemini
// call itself can't be cancelled from here, but the user gets an answer and can try again
export function withTimeout(promise, ms = AI_TIMEOUT_MS) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new GuardError('The AI took too long to answer. Please try again.')),
      ms
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Remembers, per user, when their recent AI requests started and whether one is running.
// Kept in memory: it resets when the server restarts, which is fine for this purpose
export function createAiLimiter({
  maxRequests = AI_REQUESTS_PER_WINDOW,
  windowMs = AI_WINDOW_MS,
  now = () => Date.now(),
} = {}) {
  const recent = new Map(); // userId -> start times within the window
  const running = new Set(); // userIds with a request still in progress

  // Runs `task` for this user if they're within their limits, otherwise throws GuardError
  return async function runLimited(userId, task) {
    if (running.has(userId)) {
      throw new GuardError('Please wait for your last AI request to finish.');
    }
    const cutoff = now() - windowMs;
    const times = (recent.get(userId) ?? []).filter((t) => t > cutoff);
    if (times.length >= maxRequests) {
      const waitSeconds = Math.ceil((times[0] + windowMs - now()) / 1000);
      throw new GuardError(`Too many AI requests. Please wait ${waitSeconds} s and try again.`);
    }
    times.push(now());
    recent.set(userId, times);
    running.add(userId);
    try {
      return await task();
    } finally {
      running.delete(userId);
    }
  };
}

// Checks what the browser sent before any Gemini call is made
export function checkPrompt(prompt) {
  if (typeof prompt !== 'string' || !prompt.trim()) throw new GuardError('Type what the diagram should show.');
  if (prompt.length > MAX_PROMPT_LENGTH) {
    throw new GuardError(`Please keep the description under ${MAX_PROMPT_LENGTH} characters.`);
  }
  return prompt.trim();
}

export function checkImagePayload(payload) {
  if (!isPlainObject(payload)) throw new GuardError('Nothing was selected to send to the AI.');
  const { imageBase64, mimeType } = payload;
  if (typeof imageBase64 !== 'string' || !imageBase64) throw new GuardError('The selection could not be captured.');
  if (imageBase64.length > MAX_IMAGE_BASE64_LENGTH) throw new GuardError('The selection is too large. Select a smaller area.');
  if (!IMAGE_TYPES.has(mimeType)) throw new GuardError('The selection image type is not supported.');
  return payload;
}
