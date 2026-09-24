const TOKEN_KEY = "studyai_token";

const NO_INTERNET_MESSAGE =
  "No internet connection detected. Check your internet connection and try again.";

/**
 * Converts raw developer/network error text into something a student can
 * understand. Falls back to the original message when it's already friendly.
 */
export function friendlyError(message) {
  const m = String(message || "");
  if (/(fetch failed|failed to fetch|network error|load failed|network request failed|typeerror|econn|enotfound|enetunreach|etimedout|offline|socket hang up)/i.test(m)) {
    return NO_INTERNET_MESSAGE;
  }
  if (/(googlegenerativeai error|error fetching from|failed to parse stream|at \S+\.?\w* \(\w+\.(js|mjs))/i.test(m)) {
    return "Something went wrong with the AI. Please try again.";
  }
  return m || "Something went wrong. Please try again.";
}

export function isNetworkError(message) {
  return String(message || "").toLowerCase().includes("no internet") ||
    String(message || "").toLowerCase().includes("internet connection");
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export async function api(path, opts = {}) {
  const { body, headers, ...rest } = opts;
  const h = { ...headers };
  if (body && !(body instanceof FormData)) h["Content-Type"] = "application/json";
  const token = getToken();
  if (token) h.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(path, {
      ...rest,
      headers: h,
      body: body ? (body instanceof FormData ? body : JSON.stringify(body)) : undefined,
    });
  } catch (err) {
    if (err && err.name === "AbortError") throw err;
    throw new Error(friendlyError(err && err.message));
  }

  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = {};
    }
  }
  if (!res.ok) {
    const err = new Error(friendlyError(data?.error || data?.message || `Request failed (${res.status})`));
    err.status = res.status;
    throw err;
  }
  return data;
}

/**
 * Reads a Server-Sent Events stream via fetch so we can attach the JWT header.
 * Calls onEvent(eventName, payload) for every event.
 */
export async function streamEvents(path, { method = "GET", body, signal, onEvent } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers["Content-Type"] = "application/json";

  let res;
  try {
    res = await fetch(path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err) {
    if (err && err.name === "AbortError") throw err;
    throw new Error(friendlyError(err && err.message));
  }

  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => "");
    let message = `Request failed (${res.status})`;
    try {
      message = JSON.parse(text).error || message;
    } catch {
      /* keep default */
    }
    throw new Error(friendlyError(message));
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let idx;
    while ((idx = buffer.indexOf("\n\n")) !== -1) {
      const block = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      if (!block.trim()) continue;

      let event = "message";
      let data = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data += (data ? "\n" : "") + line.slice(5).replace(/^\s/, "");
      }

      let payload = data;
      try {
        payload = JSON.parse(data);
      } catch {
        /* plain text payload */
      }
      onEvent?.(event, payload);
    }
  }
}