import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { marketHandler, verifyPortalSession } from "./handler.mjs";

const root = Deno.env.get("SUPABASE_URL");
const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if (!root || !serviceRole) throw new Error("Missing Supabase configuration");

const registry = createClient(root, serviceRole, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const portal = new URL("/functions/v1/portal-v7", root);

Deno.serve(marketHandler({
  verifySession: (token: string, signal: AbortSignal) => verifyPortalSession(portal,token,signal),
  async authorizeMarket(token: string, signal: AbortSignal) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
    const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
    const result = await registry.rpc("portal_v7_authorize_module", {
      p_digest: hex, p_module: "stocks",
    }).abortSignal(signal).maybeSingle();
    if (result.error) throw new Error("Module authorization unavailable");
    return Boolean(result.data);
  },
  readSnapshot: () => Deno.env.get("MARKET_TICKER_INTERNAL_JSON"),
}));
