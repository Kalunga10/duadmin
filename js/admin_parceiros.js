(() => {
  const ENDPOINT = "api/v1/parceiros";
  let state = {
    container: null,
    items: [],
    abortCtrl: null,
    cleanups: [],
  };

  const q = (sel) => state.container?.querySelector(sel);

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

  function renderTabela() {
    const tbody = q('[data-role="tbody"]');
    const contador = q('[data-role="contador"]');
    const headerCount = q("thead th")?.length || 8;
    if (!tbody) return;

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
      tbody.innerHTML = `<tr><td colspan="${headerCount}" class="empty-state">Nenhum parceiro encontrado.</td></tr>`;
      return;
    }

    const temColunaCredito = headerCount >= 8;

    tbody.innerHTML = filtrados.map((p) => {
      const id = p.id ?? "";
      const titulo = p.nome_fantasia || p.razao_social || p.nome || "-";
      const subtitulo =
        p.nome_fantasia && p.razao_social && p.nome_fantasia !== p.razao_social
          ? `<div style="font-size:11px; color:var(--text-muted);">${Dusono.escapeHtml(p.razao_social)}</div>`
          : "";
      const doc = [p.cnpj || p.documento, p.login].filter(Boolean).join(" · ") || "-";
      const local = [p.cidade, p.estado || p.uf].filter(Boolean).join("/") || "-";
      const contato = p.whatsapp || p.telefone || p.email || p.contato || "-";
      const ativo = isAtivo(p);
      const colCredito = temColunaCredito
        ? `<td><b>${Dusono.escapeHtml(Dusono.formatMoney(p.credito_disponivel ?? 0))}</b> <span style="color:var(--text-muted);">/ ${Dusono.escapeHtml(Dusono.formatMoney(p.limite_credito ?? 0))}</span></td>`
        : "";

      return `
        <tr>
          <td>${Dusono.escapeHtml(id)}</td>
          <td><b>${Dusono.escapeHtml(titulo)}</b>${subtitulo}</td>
          <td>${Dusono.escapeHtml(doc)}</td>
          <td>${Dusono.escapeHtml(local)}</td>
          <td>${Dusono.escapeHtml(contato)}</td>
          ${colCredito}
          <td><span class="badge ${ativo ? "badge-success" : "badge-danger"}">${ativo ? "Ativo" : "Inativo"}</span></td>
          <td>
            <div class="btn-row">
              <button type="button" class="btn btn-outline" data-edit="${Dusono.escapeHtml(id)}">Editar</button>
              <button type="button" class="btn btn-danger" data-toggle="${Dusono.escapeHtml(id)}">${ativo ? "Inativar" : "Ativar"}</button>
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

  async function carregarDados() {
    state.abortCtrl?.abort();
    state.abortCtrl = new AbortController();
    const tbody = q('[data-role="tbody"]');
    const headerCount = q("thead th")?.length || 8;

    Dusono.setLoading(true, "Carregando parceiros");
    try {
      const data = await Dusono.apiFetch(ENDPOINT, { signal: state.abortCtrl.signal });
      state.items = normalizarLista(data);
      renderTabela();
    } catch (err) {
      if (err.name === "AbortError") return;
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="${headerCount}" class="empty-state">Erro ao carregar parceiros: ${Dusono.escapeHtml(err.message)}</td></tr>`;
      }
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
    bind(q('[data-role="busca"]'), "input", renderTabela);
    bind(q('[data-role="filtro-status"]'), "change", renderTabela);
    bind(q('[data-role="form"]'), "submit", salvarForm);

    state.container.querySelectorAll('[data-action="fechar-modal"]').forEach((btn) => {
      bind(btn, "click", fecharModal);
    });

    bind(q('[data-role="tbody"]'), "click", (ev) => {
      const btnEdit = ev.target.closest("[data-edit]");
      if (btnEdit) {
        const parceiro = state.items.find((p) => String(p.id) === String(btnEdit.dataset.edit));
        if (parceiro) abrirModal(parceiro);
        return;
      }
      const btnToggle = ev.target.closest("[data-toggle]");
      if (btnToggle) {
        alternarStatus(btnToggle.dataset.toggle);
      }
    });

    carregarDados();
  }

  function unmount() {
    state.abortCtrl?.abort();
    state.abortCtrl = null;
    state.cleanups.forEach((fn) => {
      try { fn(); } catch (_) {}
    });
    state.cleanups = [];
    state.container = null;
  }

  window.DusonoViews = window.DusonoViews || {};
  window.DusonoViews.parceiros = { mount, unmount, refresh: carregarDados };
})();