import { createClient } from "npm:@supabase/supabase-js@2.49.4";
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const origin = "https://inteligencia-design.github.io";
const pricingVerifier = "https://hkalmvrygmkkxkuiplkz.supabase.co/functions/v1/portal-v7-issuer";
const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Cache-Control": "no-store",
  "Vary": "Origin",
};
function contractsClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Contracts issuer configuration missing");
  return createClient(url, key, options);
}
function empty(status: number) {
  return new Response(null, { status, headers });
}
async function digest(token: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}
function parseClaims(accessToken: string) {
  const part = accessToken.split(".")[1];
  if (!part) throw new Error("Invalid access token");
  const encoded = part.replace(/-/g, "+").replace(/_/g, "/");
  return JSON.parse(atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "=")));
}
async function verifyPricing(action: "exchange" | "verify-session", payload: Record<string, string>) {
  const secret = Deno.env.get("PORTAL_V7_PRICING_VERIFY_SECRET");
  if (!secret) {
    console.error("portal-v7 pricing verifier configuration missing");
    return { status: 503, data: null };
  }
  try {
    const response = await fetch(pricingVerifier, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + secret },
      body: JSON.stringify({ action, ...payload }),
      cache: "no-store",
      redirect: "error",
    });
    if (response.status === 401) return { status: 401, data: null };
    if (!response.ok) return { status: 503, data: null };
    return { status: 200, data: await response.json() };
  } catch {
    return { status: 503, data: null };
  }
}
async function verifyIssuerSession(issuer: "contracts" | "pricing", userId: string, sessionId: string) {
  if (issuer === "pricing") {
    const result = await verifyPricing("verify-session", { user_id: userId, session_id: sessionId });
    return { error: result.status === 503, data: result.status === 200 && result.data?.valid === true };
  }
  const { data, error } = await contractsClient().rpc("portal_v7_verify_issuer_session", {
    p_user_id: userId,
    p_session_id: sessionId,
  });
  return { data, error };
}
Deno.serve(async request => {
  if (request.headers.get("Origin") !== origin) return empty(403);
  if (request.method === "OPTIONS") return empty(204);
  if (request.method !== "POST") return empty(405);
  let body;
  try {
    body = await request.json();
  } catch {
    return empty(400);
  }
  if (body?.action !== "validate" && body?.action !== "logout" && body?.action !== "refinery-catalog" && body?.action !== "exchange-mfa" && body?.action !== "menu") return empty(501);
  if (body.action === "exchange-mfa") {
    if (body.issuer !== "contracts" && body.issuer !== "pricing") return empty(400);
    const accessToken = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/
      .exec(request.headers.get("Authorization") ?? "")?.[1];
    if (!accessToken || accessToken.length > 8192) return empty(401);
    try {
      let userId: string;
      let sessionId: string;
      if (body.issuer === "pricing") {
        const result = await verifyPricing("exchange", { access_token: accessToken });
        if (result.status === 503) return empty(503);
        if (result.status !== 200 || typeof result.data?.user_id !== "string" || typeof result.data?.session_id !== "string") return empty(401);
        userId = result.data.user_id;
        sessionId = result.data.session_id;
      } else {
        const issuer = contractsClient();
        const { data, error } = await issuer.auth.getUser(accessToken);
        if (error || !data.user) return empty(401);
        const claims = parseClaims(accessToken);
        if (claims.sub !== data.user.id || claims.aal !== "aal2" || typeof claims.session_id !== "string") return empty(401);
        const verification = await issuer.rpc("portal_v7_verify_issuer_session", {
          p_user_id: data.user.id,
          p_session_id: claims.session_id,
        });
        if (verification.error) return empty(503);
        if (verification.data !== true) return empty(401);
        userId = data.user.id;
        sessionId = claims.session_id;
      }
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      const token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      const registered = await contractsClient().rpc("portal_v7_register_session", {
        p_digest: await digest(token),
        p_issuer: body.issuer,
        p_user_id: userId,
        p_auth_session_id: sessionId,
      });
      if (registered.error) return empty(503);
      if (registered.data !== true) return empty(403);
      return Response.json({ token }, { headers });
    } catch {
      return empty(503);
    }
  }
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get("Authorization") ?? "");
  if (!match) return empty(401);
  try {
    const tokenDigest = await digest(match[1]);
    const registry = contractsClient();
    if (body.action === "logout") {
      const { error } = await registry.rpc("portal_v7_revoke_session", { p_digest: tokenDigest });
      return empty(error ? 503 : 204);
    }
    const { data: entry, error } = await registry.rpc("portal_v7_authorize_module", {
      p_digest: tokenDigest,
      p_module: body.action === "refinery-catalog" ? "refineries" : "portal",
    }).maybeSingle();
    if (error) return empty(503);
    if (!entry) return empty(401);
    if (entry.issuer !== "contracts" && entry.issuer !== "pricing") return empty(503);
    const result = await verifyIssuerSession(entry.issuer, entry.user_id, entry.auth_session_id);
    if (result.error) return empty(503);
    if (result.data !== true) return empty(401);
    if (body.action === "validate") return empty(204);
    if (body.action === "menu") {
      const access = await registry.rpc("portal_v7_authorize_module", {
        p_digest: tokenDigest,
        p_module: "refineries",
      }).maybeSingle();
      if (access.error) return empty(503);
      return Response.json({
        modules: access.data ? [{ id: "refineries", title: "Inteligência de Refinarias" }] : [],
      }, { headers });
    }
    const catalog = await registry.rpc("portal_v7_read_refinery_catalog");
    if (catalog.error || !catalog.data) return empty(503);
    return Response.json(catalog.data, { headers });
  } catch {
    return empty(503);
  }
});
