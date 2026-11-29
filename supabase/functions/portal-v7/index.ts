import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const options = { auth: { persistSession: false, autoRefreshToken: false } };
const origin = "https://inteligencia-design.github.io";
const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Cache-Control": "no-store",
  "Vary": "Origin",
};

function issuerClient(issuer: "contracts" | "pricing") {
  const url = issuer === "contracts"
    ? Deno.env.get("SUPABASE_URL")
    : "https://hkalmvrygmkkxkuiplkz.supabase.co";
  const key = Deno.env.get(issuer === "contracts"
    ? "SUPABASE_SERVICE_ROLE_KEY"
    : "PORTAL_V7_PRICING_SERVICE_KEY");
  if (!url || !key) {
    console.error("portal-v7 issuer configuration missing", issuer);
    throw new Error("Issuer configuration missing");
  }
  return createClient(url, key, options);
}

function empty(status: number) {
  return new Response(null, { status, headers });
}

async function digest(token: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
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
      const issuer = issuerClient(body.issuer);
      const { data, error } = await issuer.auth.getUser(accessToken);
      if (error || !data.user) return empty(401);

      // Read claims only after the issuer has validated the access token.
      const encoded = accessToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      const claims = JSON.parse(atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "=")));
      if (claims.sub !== data.user.id || claims.aal !== "aal2" ||
          typeof claims.session_id !== "string") return empty(401);

      const verification = await issuer.rpc("portal_v7_verify_issuer_session", {
        p_user_id: data.user.id,
        p_session_id: claims.session_id,
      });
      if (verification.error) return empty(503);
      if (verification.data !== true) return empty(401);

      const bytes = crypto.getRandomValues(new Uint8Array(32));
      const token = btoa(String.fromCharCode(...bytes))
        .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      const registered = await issuerClient("contracts").rpc("portal_v7_register_session", {
        p_digest: await digest(token),
        p_issuer: body.issuer,
        p_user_id: data.user.id,
        p_auth_session_id: claims.session_id,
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
    const registry = issuerClient("contracts");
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

    const result = await issuerClient(entry.issuer).rpc("portal_v7_verify_issuer_session", {
      p_user_id: entry.user_id,
      p_session_id: entry.auth_session_id,
    });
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
