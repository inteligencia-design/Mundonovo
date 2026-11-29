import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const options = { auth: { persistSession: false, autoRefreshToken: false } };
const sessionIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function json(status: number, body: Record<string, unknown>) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", "Content-Type": "application/json" } });
}

async function equalSecret(expected: string, supplied: string) {
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
    crypto.subtle.digest("SHA-256", encoder.encode(supplied)),
  ]);
  const left = new Uint8Array(a), right = new Uint8Array(b);
  let difference = 0;
  for (let i = 0; i < left.length; i++) difference |= left[i] ^ right[i];
  return difference === 0;
}

function claims(accessToken: string) {
  const part = accessToken.split(".")[1];
  if (!part) throw new Error("Invalid access token");
  const encoded = part.replace(/-/g, "+").replace(/_/g, "/");
  return JSON.parse(atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "=")));
}

Deno.serve(async request => {
  if (request.method !== "POST") return json(405, { valid: false });
  const supplied = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get("Authorization") ?? "")?.[1];
  if (!supplied) return json(401, { valid: false });
  const secret = Deno.env.get("PORTAL_V7_VERIFY_SECRET");
  if (!secret || secret.length < 43) {
    console.error("portal-v7 pricing verifier secret missing");
    return json(503, { valid: false });
  }
  if (!await equalSecret(secret, supplied)) return json(401, { valid: false });

  const contentLength = Number(request.headers.get("Content-Length") ?? "0");
  if (contentLength > 8192) return json(413, { valid: false });
  let body;
  try {
    body = await request.json();
  } catch {
    return json(400, { valid: false });
  }
  const action = body?.action;
  if (action !== "exchange" && action !== "verify-session") return json(400, { valid: false });

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return json(503, { valid: false });
  const issuer = createClient(url, serviceKey, options);

  try {
    let userId: string;
    let sessionId: string;
    if (action === "exchange") {
      const accessToken = body.access_token;
      if (typeof accessToken !== "string" || accessToken.length > 8192) return json(401, { valid: false });
      const { data, error } = await issuer.auth.getUser(accessToken);
      if (error || !data.user) return json(401, { valid: false });
      const tokenClaims = claims(accessToken);
      if (tokenClaims.sub !== data.user.id || tokenClaims.aal !== "aal2" || typeof tokenClaims.session_id !== "string" || !sessionIdPattern.test(tokenClaims.session_id)) return json(401, { valid: false });
      userId = data.user.id;
      sessionId = tokenClaims.session_id;
    } else {
      if (typeof body.user_id !== "string" || typeof body.session_id !== "string" || !sessionIdPattern.test(body.user_id) || !sessionIdPattern.test(body.session_id)) return json(401, { valid: false });
      userId = body.user_id;
      sessionId = body.session_id;
    }

    const { data: valid, error } = await issuer.rpc("portal_v7_verify_issuer_session", {
      p_user_id: userId,
      p_session_id: sessionId,
    });
    if (error) return json(503, { valid: false });
    if (valid !== true) return json(401, { valid: false });
    return action === "exchange"
      ? json(200, { valid: true, user_id: userId, session_id: sessionId })
      : json(200, { valid: true });
  } catch {
    return json(503, { valid: false });
  }
});
