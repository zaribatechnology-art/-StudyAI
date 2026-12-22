/**
 * Small helper for Server-Sent Events responses.
 * Usage: const s = sse(res); s.send("question", {...}); s.end();
 */
export function sse(res) {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();

  res.write(`event: connected\ndata: {}\n\n`);
  res.flush?.();

  return {
    send(event, data) {
      try {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        res.flush?.();
      } catch {
        /* client gone */
      }
    },
    end() {
      try {
        res.end();
      } catch {
        /* already ended */
      }
    },
  };
}
