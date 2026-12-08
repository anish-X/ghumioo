export function queueOffset(value: string | string[] | undefined) {
  return typeof value === "string" && /^\d{1,5}$/.test(value) ? Math.min(10_000, Number(value)) : 0;
}

export function queueSearch(value: string | string[] | undefined) {
  return typeof value === "string" ? value.trim().slice(0, 100) : "";
}

export function queueFilter<const F extends readonly string[]>(value: string | string[] | undefined, choices: F) {
  return (typeof value === "string" && choices.includes(value) ? value : "") as F[number] | "";
}

export function queueHref(path: string, fields: Record<string, string | number | undefined>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(fields)) if (value) query.set(key, String(value));
  return query.size ? `${path}?${query}` : path;
}
