/** Server-only deployment configuration; never derived from a submitted website URL. */
export function scannerApiOrigin(value = process.env.SCANLY_API_ORIGIN): string | undefined {
  if (!value) return undefined;
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password ||
      url.pathname !== "/" || url.search || url.hash) {
    throw new Error("SCANLY_API_ORIGIN must be an HTTPS origin without credentials, a path, query, or fragment");
  }
  return url.origin;
}

export function scannerDisconnected() {
  return process.env.VERCEL === "1" && !scannerApiOrigin();
}

export function disconnectedResponse() {
  return Response.json({ error: {
    code: "SCANNER_NOT_CONNECTED",
    message: "Live scanning is not connected on this deployment. You can choose View sample report to explore a clearly labeled example.",
  } }, { status: 503, headers: { "Cache-Control": "no-store" } });
}
