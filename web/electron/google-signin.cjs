/** Google sign-in through the computer's own browser; used by main.cjs. */

/** Only our backend's sign-in page may be opened in the browser. */
function isSignInUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;
    if (url.hostname.endsWith(".supabase.co")) return url.pathname === "/auth/v1/authorize";
    // Linking Google: our backend has already answered with Google's own page, which returns to it.
    return url.hostname === "accounts.google.com" && new URL(url.searchParams.get("redirect_uri")).hostname.endsWith(".supabase.co");
  } catch {
    return false;
  }
}

/** The path and query of a browser coming back from Google, or null for any other request. */
function signInReturn(request) {
  // The app's own window says Electron; only the outside browser is bringing an answer.
  if (request.method !== "GET" || /electron/i.test(request.headers["user-agent"] ?? "")) return null;
  const url = new URL(request.url, "http://127.0.0.1");
  const answered = url.searchParams.has("code") || url.searchParams.has("error_description");
  return url.pathname === "/" && answered ? `/${url.search}` : null;
}

const SIGNED_IN_PAGE = `<!doctype html><meta charset="utf-8"><title>CULINA</title>
<body style="font-family:system-ui,sans-serif;display:grid;place-items:center;height:90vh;margin:0;text-align:center">
<div><h1>Go back to CULINA</h1><p>You can close this tab.</p></div>`;

module.exports = { isSignInUrl, signInReturn, SIGNED_IN_PAGE };
