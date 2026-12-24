export const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  Pragma: "no-cache",
  Expires: "0",
} as const;

export function noStoreJson(
  body: unknown,
  init: { status?: number; headers?: HeadersInit } = {},
): Response {
  const headers = new Headers(init.headers);
  Object.entries(NO_STORE_HEADERS).forEach(([name, value]) =>
    headers.set(name, value),
  );
  headers.set("Content-Type", "application/json; charset=utf-8");

  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers,
  });
}
