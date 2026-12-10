import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const origin = "https://inteligencia-design.github.io";
const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Cache-Control": "no-store",
  "Vary": "Origin",
};
const empty = status => new Response(null, { status, headers });
const json = (data, status = 200) => Response.json(data, { status, headers });
const fail = (error, status) => json({ error }, status);
const normalize = value => typeof value === "string" ? value.toUpperCase().replace(/[./\s-]/g, "") : "";
const clean = (value, limit) => typeof value === "string" ? value.trim().slice(0, limit) : "";
// Company-published contacts verified for the specific establishment.
const verifiedCompanyEmails = new Map([
  ["31174192000186", "agrocomm@agrocommquimica.com.br"], // https://www.agrocommquimica.com.br/contato-agrocomm
]);
const roles = ["customer", "supplier", "both"];
const registryFields = { nome_fantasia: 200, descricao_situacao_cadastral: 80,
  data_inicio_atividade: 10, natureza_juridica: 180, cnae_fiscal_descricao: 240,
  descricao_identificador_matriz_filial: 20, logradouro: 180, numero: 30,
  complemento: 100, bairro: 100, municipio: 100, uf: 2, cep: 10, ddd_telefone_1: 20 };

function valid(cnpj) {
  if (!/^[A-Z0-9]{12}[0-9]{2}$/.test(cnpj) || /^(\d)\1{13}$/.test(cnpj)) return false;
  for (const length of [12, 13]) {
    let sum = 0;
    for (let i = 0; i < length; i++) sum += (cnpj.charCodeAt(i) - 48) * (2 + (length - 1 - i) % 8);
    if (Number(cnpj[length]) !== (sum % 11 < 2 ? 0 : 11 - sum % 11)) return false;
  }
  return true;
}

async function provider(cnpj) {
  const response = await fetch("https://minhareceita.org/" + cnpj,
    { redirect: "error", signal: AbortSignal.timeout(8000) });
  if (response.status === 404) return null;
  if (!response.ok) throw Error("CNPJ lookup failed");
  const raw = await response.json();
  if (normalize(raw.cnpj) !== cnpj || !clean(raw.razao_social, 200)) throw Error("Invalid provider result");
  const registration = Object.fromEntries(Object.entries(registryFields).flatMap(([key, limit]) => {
    const value = clean(raw[key], limit);
    return value ? [[key, value]] : [];
  }));
  if (Number.isSafeInteger(raw.cnae_fiscal)) registration.cnae_fiscal = raw.cnae_fiscal;
  if (Array.isArray(raw.cnaes_secundarios)) {
    registration.cnaes_secundarios = raw.cnaes_secundarios.slice(0, 150).flatMap(entry =>
      Number.isSafeInteger(entry?.codigo) && entry.codigo > 0
        ? [{ codigo: entry.codigo, descricao: clean(entry.descricao, 240) }] : []);
  }
  const address = [registration.logradouro, registration.numero, registration.complemento,
    registration.bairro, [registration.municipio, registration.uf].filter(Boolean).join("/"),
    registration.cep].filter(Boolean).join(", ");
  return { legal_name: clean(raw.razao_social, 200), email: clean(raw.email, 180) || verifiedCompanyEmails.get(cnpj) || "", address: clean(address, 450),
    registration: { ...registration, source: "Minha Receita", consulted_at: new Date().toISOString() } };
}

async function stateRegistry(cnpj) {
  try {
    const response = await fetch("https://publica.cnpj.ws/cnpj/" + cnpj,
      { redirect: "error", signal: AbortSignal.timeout(6500) });
    if (!response.ok) return null;
    const establishment = (await response.json())?.estabelecimento;
    if (normalize(establishment?.cnpj) !== cnpj) return null;
    const entries = Array.isArray(establishment.inscricoes_estaduais) ? establishment.inscricoes_estaduais : [];
    const registrations = [...new Map(entries.flatMap(entry => {
      const number = clean(entry?.inscricao_estadual, 35);
      const uf = clean(entry?.estado?.sigla, 2);
      return entry?.ativo === true && /^[A-Z]{2}$/.test(uf) && /^[\d./-]+$/.test(number)
        ? [[uf + ":" + number.replace(/\D/g, ""), { number, uf }]] : [];
    })).values()];
    return { registrations, uf: clean(establishment.estado?.sigla, 2), email: clean(establishment.email, 180) };
  } catch {
    return null;
  }
}

Deno.serve(async request => {
  if (request.headers.get("Origin") !== origin) return empty(403);
  if (request.method === "OPTIONS") return empty(204);
  if (request.method !== "POST") return empty(405);
  const authorization = request.headers.get("Authorization") ?? "";
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(authorization);
  if (!match) return empty(401);
  try {
    const raw = await request.text();
    if (raw.length > 4000) return empty(413);
    let body;
    try { body = JSON.parse(raw); } catch { return empty(400); }
    if (!["lookup", "save"].includes(body?.action) || !["pipeline", "contracts"].includes(body.surface)) return empty(400);
    const cnpj = normalize(body.cnpj);
    if (!valid(cnpj)) return fail("Confira o CNPJ informado.", 422);

    const url = Deno.env.get("SUPABASE_URL");
    const portalBody = body.surface === "pipeline" ? { action: "module-access", screen: "portfolio" } : { action: "validate" };
    const access = await fetch(url + "/functions/v1/portal-v7", {
      method: "POST", headers: { Origin: origin, Authorization: authorization, "Content-Type": "application/json" },
      body: JSON.stringify(portalBody), redirect: "error", signal: AbortSignal.timeout(10000),
    });
    if (access.status !== 204) return empty([401, 403].includes(access.status) ? access.status : 503);
    const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
      { auth: { persistSession: false, autoRefreshToken: false } });
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(match[1]))),
      byte => byte.toString(16).padStart(2, "0")).join("");
    const grant = await db.rpc("portal_v7_authorize_module", { p_digest: digest, p_module: "contracts" }).maybeSingle();
    if (grant.error) return empty(503);
    if (!grant.data) return empty(403);

    if (body.surface === "contracts") {
      const { issuer, user_id, auth_session_id } = grant.data;
      if (issuer !== "contracts") return empty(403);
      const args = { p_user: user_id, p_session: auth_session_id };
      const approved = await db.rpc("mn_contract_stepup_approved", args);
      if (approved.error) return empty(503);
      if (!approved.data) {
        if (typeof body.proof !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(body.proof)) return empty(428);
        const proof = await db.rpc("mn_contract_proof_live", { ...args, p_proof: body.proof, p_portal: digest });
        if (proof.error) return empty(503);
        if (!proof.data) return empty(428);
      }
    }

    if (body.action === "lookup") {
      const existing = await db.rpc("mn_find_business_partner", { p_cnpj: cnpj });
      if (existing.error) return empty(503);
      const stateLookup = existing.data?.state_registration ? Promise.resolve(null) : stateRegistry(cnpj);
      let fetched = null;
      let warning = "";
      try {
        fetched = await provider(cnpj);
        if (!fetched) warning = "CNPJ não localizado na Minha Receita. Confira o número ou preencha manualmente.";
      } catch {
        warning = "Consulta indisponível. Tente novamente ou preencha manualmente.";
      }
      const state = await stateLookup;
      const stateRegistrations = state?.registrations ?? [];
      const uf = fetched?.registration?.uf || state?.uf;
      const matches = stateRegistrations.filter(item => item.uf === uf);
      if (fetched && !fetched.email && state?.email) fetched.email = state.email;
      return json({ party: existing.data, fetched, warning, state_registrations: stateRegistrations,
        suggested_state_registration: matches.length === 1 ? matches[0].number : "" });
    }

    const legalName = clean(body.legal_name, 200);
    const email = clean(body.email, 180);
    const address = clean(body.address, 450);
    const stateRegistration = clean(body.state_registration, 35).toUpperCase();
    if (stateRegistration && !/^(?:ISENTO|[A-Z0-9][A-Z0-9./ -]*)$/.test(stateRegistration)) return fail("Confira a inscrição estadual informada.", 422);
    if (!legalName || !roles.includes(body.partner_kind)) return fail("Informe a razão social e o tipo de cadastro.", 422);
    if (email && !/^[^\s@]+@[^\s@]+$/.test(email)) return fail("Confira o e-mail informado.", 422);
    let registry = {};
    if (body.consulted === true) {
      try {
        registry = (await provider(cnpj))?.registration ?? {};
      } catch {
        // The reviewed form values can still be saved during an outage.
      }
    }
    if (stateRegistration) registry.state_registration = stateRegistration;
    const saved = await db.rpc("mn_register_business_partner", {
      p_cnpj: cnpj, p_name: legalName, p_email: email, p_address: address,
      p_kind: body.partner_kind, p_registration: registry,
    });
    if (saved.error || !saved.data) return empty(503);
    return json({ party: saved.data });
  } catch {
    return empty(503);
  }
});