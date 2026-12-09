/** Ensure native apps never call their own 127.0.0.1 as if it were
 * Breezze's deployed music backend. Web development can use Vite's /api proxy.
 */
export function resolveGatewayBase(
  configured: string|undefined,
  nativeRuntime: boolean,
): string {
  const text=configured?.trim() ?? "";
  if (!text) {
    if (nativeRuntime) throw new Error(
      "This native Breezze build has no remote music backend. Configure VITE_BREEZZE_API_URL with an approved HTTPS gateway before building the app.");
    return "/api";
  }
  // Named local route only for browser-hosted development.
  if (text==="/api" && !nativeRuntime) return "/api";
  // Require an actual absolute HTTPS spelling before URL() can silently
  // normalize backslashes, embedded whitespace or empty query/fragment markers.
  if (!/^https:\/\/[^/?#\\\s]+(?:\/[^?#\\\s]*)?$/i.test(text))
    throw new Error("Invalid Breezze music gateway URL. An absolute HTTPS endpoint is required.");
  // Validate the raw path too: URL() normalizes ../ segments before
  // url.pathname is checked and would otherwise conceal path traversal.
  if(/\/(?:\.|%2e){1,2}(?:\/|$|\?|#)/i.test(text))
    throw new Error("Breezze music gateway has an unsafe URL path.");
  let url:URL;
  try{url=new URL(text)}catch{throw new Error(
    "Invalid Breezze music gateway URL. An absolute HTTPS endpoint is required.");}
  if(url.protocol!=="https:" || url.username || url.password ||
      url.search || url.hash || !url.hostname ||
      (url.port && url.port!=="443"))
    throw new Error("Breezze music gateway must be an HTTPS URL without credentials, query or fragment.");
  if(!/^\/(?:[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*)?\/?$/.test(url.pathname))
    throw new Error("Breezze music gateway has an unsafe URL path.");
  return url.origin+(url.pathname==="/"? "" : url.pathname.replace(/\/$/,""));
}
