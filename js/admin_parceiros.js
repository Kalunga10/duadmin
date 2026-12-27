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

  function normalizarLista(data) {
    if (Array.isArray(data)) return data;
    if (Array.isArray(data?.items)) return data.items;
    if (Array.isArray(data?.parceiros)) return data.parceiros;
    return [];
  }

  function renderTabela() {
    const tbody = q('[data-role="tbody"]');
    const contador = q('[data-role="contador"]');
    if (!tbody) return;

    const termo = (q('[data-role="busca"]')?.value || "").trim().toLowerCase();
    const statusFiltro = (q('[data-role="filtro-status"]')?.value || "").trim().toLowerCase();

    const filtrados = state.items.filter((p) => {
      const status = String(p.status || "ativo").toLowerCase();
      if (statusFiltro && status !== statusFiltro) return false;
      if (!termo) return true;
      const blob = [p.id, p.nome, p.razao_social, p.documento, p.cnpj, p.cidade, p.uf, p.contato]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return blob.includes(termo);
    });

    if (contador) {
      contador.textContent = `${filtrados.length} ${filtrados.length === 1 ? "parceiro" : "parceiros"}`;
    }

    if (!filtrados.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="empty-state">Nenhum parceiro encontrado.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtrados.map((p) => {
      const id = p.id ?? "";
      const nome = p.nome || p.razao_social || "-";
      const doc = p.documento || p.cnpj || "-";
      const local = [p.cidade, p.uf].filter(Boolean).join("/") || "-";
      const contato = p.contato || p.telefone || p.email || "-";
      const ativo = String(p.status || "ativo").toLowerCase() === "ativo";
      return `
        <tr>
          <td>${Dusono.escapeHtml(id)}</td>
          <td><b>${Dusono.escapeHtml(nome)}</b></td>
          <td>${Dusono.escapeHtml(doc)}</td>
          <td>${Dusono.escapeHtml(local)}</td>
          <td>${Dusono.escapeHtml(contato)}</td>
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

    form.reset();
    form.elements.id.value = parceiro?.id ?? "";
    form.elements.nome.value = parceiro?.nome || parceiro?.razao_social || "";
    form.elements.documento.value = parceiro?.documento || parceiro?.cnpj || "";
    form.elements.status.value = String(parceiro?.status || "ativo").toLowerCase();
    form.elements.cidade.value = parceiro?.cidade || "";
    form.elements.uf.value = parceiro?.uf || "";
    form.elements.contato.value = parceiro?.contato || parceiro?.telefone || parceiro?.email || "";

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

    Dusono.setLoading(true, "Carregando parceiros");
    try {
      const data = await Dusono.apiFetch(ENDPOINT, { signal: state.abortCtrl.signal });
      state.items = normalizarLista(data);
      renderTabela();
    } catch (err) {
      if (err.name === "AbortError") return;
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="7" class="empty-state">Erro ao carregar parceiros: ${Dusono.escapeHtml(err.message)}</td></tr>`;
      }
    } finally {
      Dusono.setLoading(false);
    }
  }

  async function salvarForm(ev) {
    ev.preventDefault();
    const form = ev.currentTarget;
    const id = form.elements.id.value.trim();
    const payload = {
      nome: form.elements.nome.value.trim(),
      documento: form.elements.documento.value.trim(),
      status: form.elements.status.value,
      cidade: form.elements.cidade.value.trim(),
      uf: form.elements.uf.value.trim().toUpperCase(),
      contato: form.elements.contato.value.trim(),
    };

    Dusono.setLoading(true, "Salvando parceiro");
    try {
      if (id) {
        await Dusono.apiFetch(`${ENDPOINT}/${encodeURIComponent(id)}`, { method: "PUT", body: payload });
      } else {
        await Dusono.apiFetch(ENDPOINT, { method: "POST", body: payload });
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
    const novoStatus = String(atual.status || "ativo").toLowerCase() === "ativo" ? "inativo" : "ativo";

    Dusono.setLoading(true, "Atualizando status");
    try {
      await Dusono.apiFetch(`${ENDPOINT}/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: { status: novoStatus },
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