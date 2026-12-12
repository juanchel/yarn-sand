// Background thread for Sand Buckets: builds waves and runs the solver without freezing the game.
import { work } from './sand-core.js';

self.onmessage = (e) => {
  const { id, kind, args } = e.data;
  let r = null;
  try { r = work(kind, args); } catch (err) { r = { error: String(err) }; }
  self.postMessage({ id, r });
};
