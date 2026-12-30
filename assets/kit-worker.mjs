/** Runs the shirt engine: in a worker when the browser allows it, otherwise inside the page. */
import { renderKit, segment } from './kit-garment.mjs';
export function engineLoop(send) {
  const known = {};
  return ({ type, id, kit, photo, ticket }) => {
    try {
      if (type === 'load') { known[id] = segment(photo); send({ type, id, ok: known[id].ok }); return; }
      const pixels = renderKit(known[id], kit);
      send({ type, id, ticket, pixels, width: known[id].w, height: known[id].h });
    } catch { send({ type, id, ticket, ok: false }); }
  };
}
if (typeof document === 'undefined' && typeof postMessage === 'function') {
  const run = engineLoop(message => postMessage(message, message.pixels ? [message.pixels.buffer] : []));
  addEventListener('message', event => run(event.data));
}
