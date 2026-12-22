/**
 * SQLite via Prisma 5 has no native Json type, so JSON values are stored as
 * strings. These helpers serialize on write and robustly parse on read.
 */
export function toJson(value, fallback = null) {
  if (value === undefined || value === null) return fallback;
  return JSON.stringify(value);
}

export function fromJson(value, fallback = null) {
  if (value === null || value === undefined) return fallback;
  if (typeof value !== "string") return value; // already an object/array
  if (value === "") return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}
