const endpoint = "https://hdsjwbgnlfqgnlidthrc.supabase.co/functions/v1/mn-cadastro-cliente";
const roleNames = { customer: "Cliente", supplier: "Fornecedor", both: "Cliente e fornecedor" };
const normalize = value => value.toUpperCase().replace(/[./\s-]/g, "");
const cnpjPattern = /^[A-Z0-9]{12}[0-9]{2}$/;

const style = document.createElement("style");
style.textContent = [
  ".mn-business-dialog{width:min(620px,calc(100% - 24px));max-height:92dvh;margin:auto;padding:20px;border:1px solid #8b7241;border-radius:14px;background:#151617;color:#f7f3e9;font:14px/1.5 system-ui,sans-serif}",
  ".mn-business-dialog::backdrop{background:#000a}",
  ".mn-business-dialog h2{margin:0 0 12px;font-size:22px;color:inherit}",
  ".mn-business-dialog label{display:grid;gap:4px;color:inherit}",
  ".mn-business-dialog form{display:grid;gap:12px}",
  ".mn-business-dialog .mn-business-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(195px,1fr));gap:12px}",
  ".mn-business-dialog input,.mn-business-dialog select,.mn-business-dialog textarea{min-width:0;width:100%;margin:0;padding:8px;box-sizing:border-box;border:1px solid #73654c;border-radius:6px;background:#222;color:#fff;font:inherit}",
  ".mn-business-dialog .mn-business-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}",
  ".mn-business-dialog button{padding:7px 12px;border:1px solid #8b7241;border-radius:7px;background:#242220;color:#f7f3e9;cursor:pointer}",
  ".mn-business-dialog button[type=submit]{background:#ebc36b;color:#201809;font-weight:700}",
  ".mn-business-dialog button:disabled{opacity:.55;cursor:default}",
  ".mn-business-dialog p{margin:0;color:inherit}",
  ".mn-business-dialog summary{cursor:pointer;color:inherit}",
  ".mn-business-dialog ul{margin:5px 0;padding-inline-start:21px}",
].join("\n");
document.head.append(style);

export function createBusinessRegistration({ surface, getToken, getProof = () => "", onSaved }) {
  const dialog = document.createElement("dialog");
  dialog.className = "mn-business-dialog";
  dialog.setAttribute("aria-labelledby", "mn-business-title");
  dialog.innerHTML = [
    '<h2 id="mn-business-title">Cadastro Cliente</h2>',
    '<form>',
    '<div class="mn-business-fields">',
    '<label>CNPJ<input name="cnpj" maxlength="22" required autocomplete="off" autocapitalize="characters" spellcheck="false" autofocus></label>',
    '<label>Tipo de cadastro<select name="partner_kind"><option value="customer">Cliente</option><option value="supplier">Fornecedor</option><option value="both">Cliente e fornecedor</option></select></label>',
    '</div>',
    '<div class="mn-business-actions"><button type="button" data-consult>Consultar CNPJ</button><p role="status" aria-live="polite"></p></div>',
    '<label>Razão social<input name="legal_name" maxlength="200" required></label>',
    '<label>Inscrição estadual<input name="state_registration" maxlength="35" list="mn-business-state-options" autocomplete="off"></label>',
    '<datalist id="mn-business-state-options"></datalist>',
    '<p data-state-status hidden></p>',
    '<label>E-mail<input name="email" type="email" maxlength="180"></label>',
    '<label>Endereço<textarea name="address" maxlength="450" rows="2"></textarea></label>',
    '<details data-registry hidden><summary>Dados consultados do CNPJ</summary><ul></ul></details>',
    '<details><summary>Documentação cadastral · <span data-document-status>Pendente</span></summary>',
    '<ul><li>Cartão CNPJ atualizado</li><li>Contrato social ou estatuto e alterações aplicáveis</li>',
    '<li>Inscrição estadual ou comprovação de isenção, quando aplicável</li>',
    '<li>Contatos comercial, financeiro e fiscal</li>',
    '<li>Comprovação de poderes do representante, quando aplicável</li>',
    '<li>Para fornecedores, dados bancários e licenças ou certificações aplicáveis</li></ul></details>',
    '<div class="mn-business-actions"><button type="submit">Salvar cadastro</button><button type="button" data-close>Fechar</button></div>',
    '</form>',
  ].join("");
  document.body.append(dialog);
  const form = dialog.querySelector("form");
  const cnpj = form.elements.namedItem("cnpj");
  const kind = form.elements.namedItem("partner_kind");
  const name = form.elements.namedItem("legal_name");
  const email = form.elements.namedItem("email");
  const address = form.elements.namedItem("address");
  const stateRegistration = form.elements.namedItem("state_registration");
  const stateOptions = form.querySelector("datalist");
  const stateStatus = form.querySelector("[data-state-status]");
  const consult = form.querySelector("[data-consult]");
  const close = form.querySelector("[data-close]");
  const submit = form.querySelector('[type="submit"]');
  const status = form.querySelector('[role="status"]');
  const registry = form.querySelector("[data-registry]");
  const registryList = registry.querySelector("ul");
  const documentation = form.querySelector("[data-document-status]");
  let lookupController;
  let lookupTimer;
  let lastCnpj = "";
  let consulted = false;
  let saving = false;

  async function request(action, fields, signal) {
    const token = getToken();
    if (!token) throw Error("Entre novamente no portal.");
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ action, surface, proof: getProof(), ...fields }),
      signal,
    });
    const data = await response.json().catch(() => null);
    if (response.status === 401) throw Error("Entre novamente no portal.");
    if (response.status === 403) throw Error("Sua conta não tem permissão para este cadastro.");
    if (response.status === 428) throw Error("Confirme novamente seu acesso à tela de Contratos.");
    if (!response.ok || !data) throw Error(data?.error || "Não foi possível concluir a operação. Tente novamente.");
    return data;
  }

  function renderRegistry(data) {
    const entries = [
      ["Nome fantasia", data.nome_fantasia],
      ["Situação cadastral", data.descricao_situacao_cadastral],
      ["Abertura", data.data_inicio_atividade],
      ["Natureza jurídica", data.natureza_juridica],
      ["Estabelecimento", data.descricao_identificador_matriz_filial],
      ["CNAE principal", [data.cnae_fiscal, data.cnae_fiscal_descricao].filter(Boolean).join(" · ")],
      ["CNAEs secundários", data.cnaes_secundarios?.map(entry => entry.codigo + " · " + entry.descricao).join("; ")],
      ["Telefone", data.ddd_telefone_1],
    ];
    registryList.replaceChildren(...entries.filter(([, value]) => value).map(([label, value]) => {
      const item = document.createElement("li");
      item.textContent = label + " — " + value;
      return item;
    }));
    registry.hidden = !registryList.childElementCount;
    registry.open = !registry.hidden;
  }

  async function lookup() {
    clearTimeout(lookupTimer);
    const current = normalize(cnpj.value);
    if (saving || !cnpjPattern.test(current)) {
      if (!saving) status.textContent = "Informe um CNPJ válido.";
      return;
    }
    lookupController?.abort();
    const controller = new AbortController();
    lookupController = controller;
    const fields = [name, email, address, stateRegistration, kind];
    const before = fields.map(field => field.value);
    status.textContent = "Consultando CNPJ…";
    consult.disabled = true;
    submit.disabled = true;
    try {
      const { party, fetched, warning, state_registrations, suggested_state_registration } = await request("lookup", { cnpj: current },
        AbortSignal.any([controller.signal, AbortSignal.timeout(25000)]));
      if (controller.signal.aborted) return;
      const values = [party?.legal_name || fetched?.legal_name, party?.email || fetched?.email,
        party?.address || fetched?.address, party?.state_registration || suggested_state_registration, roleNames[party?.partner_kind] ? party.partner_kind : ""];
      fields.forEach((field, index) => {
        if (values[index] && field.value === before[index] && (field === kind || !field.value)) field.value = values[index];
      });
      const candidates = state_registrations || [];
      stateOptions.replaceChildren(...candidates.map(item => new Option(item.uf, item.number)));
      stateStatus.textContent = candidates.length
        ? candidates.map(item => item.uf + " · " + item.number).join(" | ") + " · CNPJ.ws"
        : stateRegistration.value ? "" : "Inscrição estadual não retornada. Informe manualmente, se aplicável.";
      stateStatus.hidden = !stateStatus.textContent;
      if (fetched) renderRegistry(fetched.registration);
      consulted = Boolean(fetched);
      documentation.textContent = { pending: "Pendente", received: "Recebida", validated: "Validada",
        waived: "Dispensada" }[party?.document_status] || "Pendente";
      const result = party ? "Cadastro existente localizado." : fetched ? "Dados carregados. Confira antes de salvar." : "";
      status.textContent = [result, warning].filter(Boolean).join(" ");
    } catch (error) {
      if (!controller.signal.aborted) status.textContent = error.name === "TimeoutError"
        ? "A consulta demorou. Tente novamente ou preencha manualmente." : error.message;
    } finally {
      if (lookupController === controller) {
        consult.disabled = false;
        submit.disabled = false;
        lookupController = undefined;
      }
    }
  }

  cnpj.addEventListener("input", () => {
    cnpj.setCustomValidity("");
    clearTimeout(lookupTimer);
    const current = normalize(cnpj.value);
    if (current === lastCnpj) return;
    const changingRegistration = cnpjPattern.test(lastCnpj);
    lastCnpj = current;
    lookupController?.abort();
    lookupController = undefined;
    consult.disabled = false;
    submit.disabled = false;
    consulted = false;
    if (changingRegistration) name.value = email.value = address.value = stateRegistration.value = "";
    stateOptions.replaceChildren();
    stateStatus.hidden = true;
    registry.hidden = true;
    documentation.textContent = "Pendente";
    status.textContent = "";
    if (cnpjPattern.test(current)) lookupTimer = setTimeout(lookup, 220);
  });
  consult.addEventListener("click", lookup);
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => { if (saving) event.preventDefault(); });
  dialog.addEventListener("close", () => {
    clearTimeout(lookupTimer);
    lookupController?.abort();
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (saving || lookupController) return;
    const current = normalize(cnpj.value);
    if (!cnpjPattern.test(current)) {
      cnpj.setCustomValidity("Informe um CNPJ válido.");
      cnpj.reportValidity();
      return;
    }
    const fields = { cnpj: current, legal_name: name.value, email: email.value,
      address: address.value, state_registration: stateRegistration.value, partner_kind: kind.value, consulted };
    clearTimeout(lookupTimer);
    saving = true;
    const controls = Array.from(form.elements);
    controls.forEach(control => { control.disabled = true; });
    status.textContent = "Salvando cadastro…";
    try {
      const { party } = await request("save", fields, AbortSignal.timeout(30000));
      dialog.close();
      try {
        await onSaved(party);
      } catch (error) {
        console.error("Cadastro salvo. A atualização da tela falhou.", error);
        window.alert("Cadastro salvo. Atualize a lista de empresas para selecionar o parceiro.");
      }
    } catch (error) {
      status.textContent = error.name === "TimeoutError" ? "A resposta demorou. Consulte o CNPJ antes de tentar novamente." : error.message;
    } finally {
      saving = false;
      controls.forEach(control => { control.disabled = false; });
    }
  });

  return {
    open(defaultRole = "customer") {
      if (dialog.open || saving) return;
      form.reset();
      stateOptions.replaceChildren();
      stateStatus.hidden = true;
      cnpj.setCustomValidity("");
      lastCnpj = "";
      consulted = false;
      registry.hidden = true;
      documentation.textContent = "Pendente";
      kind.value = defaultRole;
      status.textContent = "";
      dialog.showModal();
    },
  };
}