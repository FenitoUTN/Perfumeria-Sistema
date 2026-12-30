export function text(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export function integer(value: unknown) {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export function dbMessage(
  error: { code?: string; message: string },
  fallback: string,
) {
  return error.code === "P0001" ? error.message : fallback;
}
