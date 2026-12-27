(() => {
  const ENDPOINT = "api/v1/parceiros";
  let state = {
    container: null,
    items: [],
    keysItems: [],
    keysParceiroId: null,
    abortCtrl: null,
    cleanups: [],
  };

  const q = (sel) => state.container?.querySelector(sel);

  function listaContainer() {
    return q('[data-role="cards-parceiros"]') || q('[data-role="tbody"]');
  }

  function isGerente() {
    const s = Dusono.getSession?.() || {};
    const papel = s.papel || s.usuario?.papel || s.perfil || "";
    return String(papel).toLowerCase() === "gerente";
  }

  function bind(el, evt, fn) {
    if (!el) return;
    el.addEventListener(evt, fn);
    state.cleanups.push(() => el.removeEventListener(evt, fn));
  }

  function setField(form, name, value) {
    const el = form?.elements?.[name];
    if (el) el.value = value ?? "";
  }

  function normalizarLista(data) {
    if (Array.isArray(data)) return data;
    for (const k of ["resultados", "items", "parceiros", "results", "data"]) {
      if (Array.isArray(data?.[k])) return data[k];
    }
    return [];
  }

  function isAtivo(p) {
    if (typeof p?.ativo === "boolean") return p.ativo;
    if (p?.status !== undefined && p?.status !== null) {
      return String(p.status).toLowerCase() === "ativo";
    }
    return true;
  }

  function formatarData(iso) {
    if (!iso) return "-";
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString("pt-BR");
  }

  function mostrarChaveGerada(rawKey) {
    const box = q('[data-role="key-secret-box"]');
    const input = q('[data-role="key-secret-value"]');
    if (!box || !input || !rawKey) return;
    input.value = rawKey;
    box.style.display = "block";
  }

  function renderListaVazia(msg) {
    const target = listaContainer();
    if (!target) return;
    if (target.matches('[data-role="cards-parceiros"]')) {
      target.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">${Dusono.escapeHtml(msg)}</div>`;
    } else {
      const cols = q("thead th")?.length || 8;
      target.innerHTML = `<tr><td colspan="${cols}" class="empty-state">${Dusono.escapeHtml(msg)}</td></tr>`;
    }
  }

  function renderCards() {
    const target = listaContainer();
    const contador = q('[data-role="contador"]');
    if (!target) return;

    const gerente = isGerente();
    const termo = (q('[data-role="busca"]')?.value || "").trim().toLowerCase();
    const statusFiltro = (q('[data-role="filtro-status"]')?.value || "").trim().toLowerCase();

    const filtrados = state.items.filter((p) => {
      const ativo = isAtivo(p);
      if (statusFiltro === "ativo" && !ativo) return false;
      if (statusFiltro === "inativo" && ativo) return false;
      if (!termo) return true;
      const blob = [
        p.id,
        p.nome,
        p.nome_fantasia,
        p.razao_social,
        p.documento,
        p.cnpj,
        p.login,
        p.cidade,
        p.estado,
        p.uf,
        p.responsavel,
        p.contato,
        p.telefone,
        p.whatsapp,
        p.email,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return blob.includes(termo);
    });

    if (contador) {
      contador.textContent = `${filtrados.length} ${filtrados.length === 1 ? "parceiro" : "parceiros"}`;
    }

    if (!filtrados.length) {
      renderListaVazia("Nenhum parceiro encontrado.");
      return;
    }

    const htmlCards = filtrados.map((p) => {
      const id = p.id ?? "";
      const titulo = p.nome_fantasia || p.razao_social || p.nome || "-";
      const razao =
        p.nome_fantasia && p.razao_social && p.nome_fantasia !== p.razao_social
          ? p.razao_social
          : "";
      const doc = [p.cnpj || p.documento, p.login].filter(Boolean).join(" · ") || "-";
      const local = [p.cidade, p.estado || p.uf].filter(Boolean).join("/") || "-";
      const contato = p.whatsapp || p.telefone || p.email || p.contato || "-";
      const ativo = isAtivo(p);

      const borda = ativo ? "#86EFAC" : "#FCA5A5";
      const fundo = ativo ? "#F0FDF4" : "#FEF2F2";
      const badgeBg = ativo ? "#DCFCE7" : "#FEE2E2";
      const badgeFg = ativo ? "#166534" : "#991B1B";

      const disp = Dusono.formatMoney(p.credito_disponivel ?? 0);
      const lim = Dusono.formatMoney(p.limite_credito ?? 0);

      const acoesGerente = gerente
        ? `
          <button type="button" class="btn btn-outline" data-senha="${Dusono.escapeHtml(id)}">Senha</button>
          <button type="button" class="btn btn-outline" data-keys="${Dusono.escapeHtml(id)}">API Keys</button>
          <button type="button" class="btn btn-outline" data-revogar-key="${Dusono.escapeHtml(id)}">Revogar key</button>
        `
        : "";

      return `
        <div style="border:1.5px solid ${borda}; background:${fundo}; border-radius:12px; padding:16px; display:flex; flex-direction:column; justify-content:space-between; gap:12px;">
          <div>
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:8px;">
              <span style="font-size:11px; font-weight:700; padding:3px 9px; border-radius:999px; background:${badgeBg}; color:${badgeFg};">
                ${ativo ? "ATIVO" : "INATIVO"}
              </span>
              <span style="font-size:12px; font-weight:600; color:#64748B;">#${Dusono.escapeHtml(id)}</span>
            </div>

            <div style="font-size:16px; font-weight:700; color:#0F172A;">${Dusono.escapeHtml(titulo)}</div>
            ${razao ? `<div style="font-size:12px; color:#475569; margin-top:2px;">${Dusono.escapeHtml(razao)}</div>` : ""}
            <div style="font-size:12px; color:#64748B; margin-top:6px;">${Dusono.escapeHtml(doc)}</div>
            <div style="font-size:12px; color:#64748B; margin-top:2px;">${Dusono.escapeHtml(local)} · ${Dusono.escapeHtml(contato)}</div>

            <div style="margin-top:10px; padding-top:10px; border-top:1px solid rgba(15,23,42,.08);">
              <div style="font-size:11px; font-weight:600; color:#64748B;">Crédito disponível / limite</div>
              <div style="font-size:17px; font-weight:800; color:#0F172A; margin-top:2px;">
                ${Dusono.escapeHtml(disp)}
                <span style="font-size:12px; font-weight:600; color:#64748B;">/ ${Dusono.escapeHtml(lim)}</span>
              </div>
            </div>
          </div>

          <div class="btn-row" style="flex-wrap:wrap; gap:6px;">
            <button type="button" class="btn btn-outline" data-edit="${Dusono.escapeHtml(id)}">Editar</button>
            <button type="button" class="btn btn-danger" data-toggle="${Dusono.escapeHtml(id)}">${ativo ? "Inativar" : "Ativar"}</button>
            ${acoesGerente}
          </div>
        </div>
      `;
    }).join("");

    if (target.matches('[data-role="cards-parceiros"]')) {
      target.innerHTML = htmlCards;
    } else {
      target.innerHTML = filtrados.map((p) => {
        const id = p.id ?? "";
        const titulo = p.nome_fantasia || p.razao_social || p.nome || "-";
        const doc = [p.cnpj || p.documento, p.login].filter(Boolean).join(" · ") || "-";
        const local = [p.cidade, p.estado || p.uf].filter(Boolean).join("/") || "-";
        const contato = p.whatsapp || p.telefone || p.email || p.contato || "-";
        const ativo = isAtivo(p);
        return `
          <tr>
            <td>${Dusono.escapeHtml(id)}</td>
            <td><b>${Dusono.escapeHtml(titulo)}</b></td>
            <td>${Dusono.escapeHtml(doc)}</td>
            <td>${Dusono.escapeHtml(local)}</td>
            <td>${Dusono.escapeHtml(contato)}</td>
            <td><b>${Dusono.escapeHtml(Dusono.formatMoney(p.credito_disponivel ?? 0))}</b> / ${Dusono.escapeHtml(Dusono.formatMoney(p.limite_credito ?? 0))}</td>
            <td><span class="badge ${ativo ? "badge-success" : "badge-danger"}">${ativo ? "Ativo" : "Inativo"}</span></td>
            <td>
              <div class="btn-row" style="gap:6px;">
                <button type="button" class="btn btn-outline" data-edit="${Dusono.escapeHtml(id)}">Editar</button>
                <button type="button" class="btn btn-danger" data-toggle="${Dusono.escapeHtml(id)}">${ativo ? "Inativar" : "Ativar"}</button>
              </div>
            </td>
          </tr>
        `;
      }).join("");
    }
  }

  function renderKeysTabela() {
    const tbody = q('[data-role="keys-tbody"]');
    if (!tbody) return;

    if (!state.keysItems.length) {
      tbody.innerHTML = `<tr><td colspan="6" class="empty-state">Nenhuma API Key cadastrada para este parceiro.</td></tr>`;
      return;
    }

    tbody.innerHTML = state.keysItems.map((k) => {
      const ativo = Boolean(k.ativo);
      return `
        <tr>
          <td>${Dusono.escapeHtml(k.id)}</td>
          <td>${Dusono.escapeHtml(k.nome_cliente || "-")}</td>
          <td><code>${Dusono.escapeHtml(k.prefixo || "-")}</code></td>
          <td><span class="badge ${ativo ? "badge-success" : "badge-danger"}">${ativo ? "Ativa" : "Revogada"}</span></td>
          <td>${Dusono.escapeHtml(formatarData(k.ultimo_uso))}</td>
          <td>
            <div class="btn-row" style="gap:6px;">
              <button type="button" class="btn btn-outline" data-key-acao="rotacionar" data-key-id="${Dusono.escapeHtml(k.id)}">Rotacionar</button>
              ${
                ativo
                  ? `<button type="button" class="btn btn-danger" data-key-acao="revogar" data-key-id="${Dusono.escapeHtml(k.id)}">Revogar</button>`
                  : `<button type="button" class="btn btn-outline" data-key-acao="ativar" data-key-id="${Dusono.escapeHtml(k.id)}">Ativar</button>`
              }
            </div>
          </td>
        </tr>
      `;
    }).join("");
  }

  function abrirModal(parceiro = null) {
    const modal = q('[data-role="modal"]');
    const form = q('[data-role="form"]');
    const titulo = q('[data-role="modal-titulo"]');
    if (!modal || !form) return;

    const ativo = parceiro ? isAtivo(parceiro) : true;
    const nomeBase = parceiro?.razao_social || parceiro?.nome_fantasia || parceiro?.nome || "";
    const docBase = parceiro?.cnpj || parceiro?.documento || "";
    const ufBase = parceiro?.estado || parceiro?.uf || "";
    const contatoBase = parceiro?.telefone || parceiro?.whatsapp || parceiro?.email || parceiro?.contato || "";

    form.reset();
    setField(form, "id", parceiro?.id ?? "");
    setField(form, "razao_social", parceiro?.razao_social || nomeBase);
    setField(form, "nome_fantasia", parceiro?.nome_fantasia || "");
    setField(form, "nome", nomeBase);
    setField(form, "cnpj", parceiro?.cnpj || docBase);
    setField(form, "documento", docBase);
    setField(form, "login", parceiro?.login || "");
    setField(form, "senha", "");
    setField(form, "ativo", ativo ? "true" : "false");
    setField(form, "status", ativo ? "ativo" : "inativo");
    setField(form, "limite_credito", parceiro?.limite_credito ?? "0.00");
    setField(form, "endereco", parceiro?.endereco || "");
    setField(form, "cidade", parceiro?.cidade || "");
    setField(form, "cep", parceiro?.cep || "");
    setField(form, "estado", ufBase);
    setField(form, "uf", ufBase);
    setField(form, "telefone", parceiro?.telefone || contatoBase);
    setField(form, "whatsapp", parceiro?.whatsapp || "");
    setField(form, "email", parceiro?.email || "");
    setField(form, "responsavel", parceiro?.responsavel || "");
    setField(form, "telefone_responsavel", parceiro?.telefone_responsavel || "");
    setField(form, "contato", contatoBase);

    if (titulo) titulo.textContent = parceiro ? `Editar parceiro #${parceiro.id}` : "Novo parceiro";
    modal.style.display = "flex";
  }

  function fecharModal() {
    const modal = q('[data-role="modal"]');
    if (modal) modal.style.display = "none";
  }

  function abrirModalSenha(parceiro) {
    const modal = q('[data-role="modal-senha"]');
    const form = q('[data-role="form-senha"]');
    const titulo = q('[data-role="senha-titulo"]');
    if (!modal || !form || !parceiro) return;

    form.reset();
    setField(form, "parceiro_id", parceiro.id);
    if (titulo) {
      titulo.textContent = `Redefinir senha — ${parceiro.nome_fantasia || parceiro.razao_social || `#${parceiro.id}`}`;
    }
    modal.style.display = "flex";
  }

  function fecharModalSenha() {
    const modal = q('[data-role="modal-senha"]');
    if (modal) modal.style.display = "none";
  }

  async function abrirModalKeys(parceiro) {
    const modal = q('[data-role="modal-keys"]');
    const titulo = q('[data-role="keys-titulo"]');
    const subtitulo = q('[data-role="keys-subtitulo"]');
    const box = q('[data-role="key-secret-box"]');
    if (!modal || !parceiro) return;

    state.keysParceiroId = parceiro.id;
    if (box) box.style.display = "none";
    if (titulo) {
      titulo.textContent = `API Keys — ${parceiro.nome_fantasia || parceiro.razao_social || `#${parceiro.id}`}`;
    }
    if (subtitulo) subtitulo.textContent = `Login: ${parceiro.login || "-"} · CNPJ: ${parceiro.cnpj || "-"}`;
    modal.style.display = "flex";

    await carregarKeysParceiro(parceiro.id);
  }

  function fecharModalKeys() {
    const modal = q('[data-role="modal-keys"]');
    if (modal) modal.style.display = "none";
    state.keysParceiroId = null;
    state.keysItems = [];
  }

  async function carregarKeysParceiro(parceiroId) {
    const tbody = q('[data-role="keys-tbody"]');
    if (tbody) tbody.innerHTML = `<tr><td colspan="6" class="empty-state">Carregando chaves...</td></tr>`;

    Dusono.setLoading(true, "Carregando API Keys");
    try {
      const data = await Dusono.apiFetch(`${ENDPOINT}/${encodeURIComponent(parceiroId)}/api-key/`);
      state.keysItems = normalizarLista(data);
      renderKeysTabela();
    } catch (err) {
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="6" class="empty-state">Erro ao carregar chaves: ${Dusono.escapeHtml(err.message)}</td></tr>`;
      }
    } finally {
      Dusono.setLoading(false);
    }
  }

  async function gerarKeyParceiro() {
    const parceiroId = state.keysParceiroId;
    if (!parceiroId) return;

    Dusono.setLoading(true, "Gerando API Key");
    try {
      const data = await Dusono.apiFetch(`${ENDPOINT}/${encodeURIComponent(parceiroId)}/api-key/`, {
        method: "POST",
        body: {},
        timeoutMs: 45000,
      });
      if (data?.api_key) mostrarChaveGerada(data.api_key);
      await carregarKeysParceiro(parceiroId);
    } catch (err) {
      alert(`Falha ao gerar API Key: ${err.message}`);
    } finally {
      Dusono.setLoading(false);
    }
  }

  async function executarAcaoKey(parceiroId, acao, keyId = null) {
    const body = keyId ? { key_id: Number(keyId) } : {};
    Dusono.setLoading(true, "Atualizando API Key");
    try {
      const data = await Dusono.apiFetch(
        `${ENDPOINT}/${encodeURIComponent(parceiroId)}/api-key/${encodeURIComponent(acao)}/`,
        {
          method: "POST",
          body,
          timeoutMs: 45000,
        }
      );
      if (data?.api_key) mostrarChaveGerada(data.api_key);
      if (String(state.keysParceiroId) === String(parceiroId)) {
        await carregarKeysParceiro(parceiroId);
      } else {
        alert(data?.message || "Ação concluída com sucesso.");
      }
    } catch (err) {
      alert(`Falha na ação da API Key: ${err.message}`);
    } finally {
      Dusono.setLoading(false);
    }
  }

  async function salvarSenhaForm(ev) {
    ev.preventDefault();
    const form = ev.currentTarget;
    const parceiroId = (form.elements.parceiro_id?.value || "").trim();
    const novaSenha = (form.elements.nova_senha?.value || "").trim();
    if (!parceiroId || novaSenha.length < 6) return;

    Dusono.setLoading(true, "Redefinindo senha");
    try {
      const data = await Dusono.apiFetch(`${ENDPOINT}/${encodeURIComponent(parceiroId)}/senha/`, {
        method: "POST",
        body: { nova_senha: novaSenha },
        timeoutMs: 45000,
      });
      fecharModalSenha();
      alert(data?.message || "Senha redefinida com sucesso.");
    } catch (err) {
      alert(`Falha ao redefinir senha: ${err.message}`);
    } finally {
      Dusono.setLoading(false);
    }
  }

  async function carregarDados() {
    state.abortCtrl?.abort();
    state.abortCtrl = new AbortController();

    Dusono.setLoading(true, "Carregando parceiros");
    try {
      const data = await Dusono.apiFetch(ENDPOINT, { signal: state.abortCtrl.signal });
      state.items = normalizarLista(data);
      renderCards();
    } catch (err) {
      if (err.name === "AbortError") return;
      renderListaVazia(`Erro ao carregar parceiros: ${err.message}`);
    } finally {
      Dusono.setLoading(false);
    }
  }

  async function salvarForm(ev) {
    ev.preventDefault();
    const form = ev.currentTarget;
    const el = form.elements;

    const id = (el.id?.value || "").trim();
    const razaoSocial = (el.razao_social?.value || el.nome?.value || "").trim();
    const nomeFantasia = (el.nome_fantasia?.value || "").trim();
    const cnpj = (el.cnpj?.value || el.documento?.value || "").trim();
    const login = (el.login?.value || "").trim();
    const estado = (el.estado?.value || el.uf?.value || "").trim().toUpperCase();
    const telefone = (el.telefone?.value || el.contato?.value || "").trim();

    const ativo = el.ativo
      ? el.ativo.value === "true"
      : (el.status?.value || "ativo").toLowerCase() === "ativo";

    const payload = {
      razao_social: razaoSocial,
      nome_fantasia: nomeFantasia,
      cnpj,
      endereco: (el.endereco?.value || "").trim(),
      cidade: (el.cidade?.value || "").trim(),
      cep: (el.cep?.value || "").trim(),
      estado,
      telefone,
      whatsapp: (el.whatsapp?.value || "").trim(),
      responsavel: (el.responsavel?.value || "").trim(),
      telefone_responsavel: (el.telefone_responsavel?.value || "").trim(),
      email: (el.email?.value || "").trim(),
      ativo,
    };

    if (login) payload.login = login;
    if (el.limite_credito) {
      payload.limite_credito = String(el.limite_credito.value || "0.00");
    }

    const senha = (el.senha?.value || "").trim();
    if (!id && senha) payload.senha = senha;

    Dusono.setLoading(true, "Salvando parceiro");
    try {
      if (id) {
        await Dusono.apiFetch(`${ENDPOINT}/${encodeURIComponent(id)}/`, {
          method: "PUT",
          body: payload,
          timeoutMs: 45000,
        });
      } else {
        await Dusono.apiFetch(ENDPOINT, {
          method: "POST",
          body: payload,
          timeoutMs: 45000,
        });
      }
      fecharModal();
      await carregarDados();
    } catch (err) {
      alert(`Falha ao salvar parceiro: ${err.message}`);
    } finally {
      Dusono.setLoading(false);
    }
  }

  async function alternarStatus(id) {
    const atual = state.items.find((p) => String(p.id) === String(id));
    if (!atual) return;
    const novoAtivo = !isAtivo(atual);

    Dusono.setLoading(true, "Atualizando status");
    try {
      await Dusono.apiFetch(`${ENDPOINT}/${encodeURIComponent(id)}/`, {
        method: "PATCH",
        body: { ativo: novoAtivo },
        timeoutMs: 45000,
      });
      await carregarDados();
    } catch (err) {
      alert(`Falha ao alterar status: ${err.message}`);
    } finally {
      Dusono.setLoading(false);
    }
  }

  function mount({ container }) {
    unmount();
    state.container = container;

    bind(q('[data-action="novo-parceiro"]'), "click", () => abrirModal(null));
    bind(q('[data-action="atualizar"]'), "click", carregarDados);
    bind(q('[data-role="busca"]'), "input", renderCards);
    bind(q('[data-role="filtro-status"]'), "change", renderCards);
    bind(q('[data-role="form"]'), "submit", salvarForm);
    bind(q('[data-role="form-senha"]'), "submit", salvarSenhaForm);
    bind(q('[data-action="gerar-key"]'), "click", gerarKeyParceiro);

    bind(q('[data-action="copiar-key"]'), "click", async () => {
      const val = q('[data-role="key-secret-value"]')?.value || "";
      if (!val) return;
      try {
        await navigator.clipboard.writeText(val);
        alert("API Key copiada para a área de transferência.");
      } catch (_) {
        q('[data-role="key-secret-value"]')?.select();
      }
    });

    state.container.querySelectorAll('[data-action="fechar-modal"]').forEach((btn) => {
      bind(btn, "click", fecharModal);
    });
    state.container.querySelectorAll('[data-action="fechar-senha"]').forEach((btn) => {
      bind(btn, "click", fecharModalSenha);
    });
    state.container.querySelectorAll('[data-action="fechar-keys"]').forEach((btn) => {
      bind(btn, "click", fecharModalKeys);
    });

    bind(listaContainer(), "click", (ev) => {
      const btnEdit = ev.target.closest("[data-edit]");
      if (btnEdit) {
        const parceiro = state.items.find((p) => String(p.id) === String(btnEdit.dataset.edit));
        if (parceiro) abrirModal(parceiro);
        return;
      }
      const btnToggle = ev.target.closest("[data-toggle]");
      if (btnToggle) {
        alternarStatus(btnToggle.dataset.toggle);
        return;
      }
      const btnSenha = ev.target.closest("[data-senha]");
      if (btnSenha) {
        const parceiro = state.items.find((p) => String(p.id) === String(btnSenha.dataset.senha));
        if (parceiro) abrirModalSenha(parceiro);
        return;
      }
      const btnKeys = ev.target.closest("[data-keys]");
      if (btnKeys) {
        const parceiro = state.items.find((p) => String(p.id) === String(btnKeys.dataset.keys));
        if (parceiro) abrirModalKeys(parceiro);
        return;
      }
      const btnRevogar = ev.target.closest("[data-revogar-key]");
      if (btnRevogar) {
        const id = btnRevogar.dataset.revogarKey;
        if (confirm(`Revogar a API Key ativa do parceiro #${id}?`)) {
          executarAcaoKey(id, "revogar");
        }
      }
    });

    bind(q('[data-role="keys-tbody"]'), "click", (ev) => {
      const btn = ev.target.closest("[data-key-acao]");
      if (!btn || !state.keysParceiroId) return;
      const acao = btn.dataset.keyAcao;
      const keyId = btn.dataset.keyId;
      if (acao === "revogar" && !confirm(`Revogar a chave #${keyId}?`)) return;
      executarAcaoKey(state.keysParceiroId, acao, keyId);
    });

    carregarDados();
  }

  function unmount() {
    state.abortCtrl?.abort();
    state.abortCtrl = null;
    state.keysParceiroId = null;
    state.keysItems = [];
    state.cleanups.forEach((fn) => {
      try { fn(); } catch (_) {}
    });
    state.cleanups = [];
    state.container = null;
  }

  window.DusonoViews = window.DusonoViews || {};
  window.DusonoViews.parceiros = { mount, unmount, refresh: carregarDados };
})();