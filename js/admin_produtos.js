(() => {
  const ENDPOINT = "api/admin/produtos";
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
    if (Array.isArray(data?.produtos)) return data.produtos;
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
      const blob = [p.id, p.sku, p.codigo, p.nome, p.categoria]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return blob.includes(termo);
    });

    if (contador) {
      contador.textContent = `${filtrados.length} ${filtrados.length === 1 ? "produto" : "produtos"}`;
    }

    if (!filtrados.length) {
      tbody.innerHTML = `<tr><td colspan="6" class="empty-state">Nenhum produto encontrado.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtrados.map((p) => {
      const id = p.id ?? p.sku ?? "";
      const sku = p.sku || p.codigo || p.id || "-";
      const nome = p.nome || "-";
      const categoria = p.categoria || "-";
      const preco = p.preco ?? p.valor ?? 0;
      const ativo = String(p.status || "ativo").toLowerCase() === "ativo";

      return `
        <tr>
          <td><b>${Dusono.escapeHtml(sku)}</b></td>
          <td>${Dusono.escapeHtml(nome)}</td>
          <td>${Dusono.escapeHtml(categoria)}</td>
          <td><b>${Dusono.escapeHtml(Dusono.formatMoney(preco))}</b></td>
          <td><span class="badge ${ativo ? "badge-success" : "badge-danger"}">${ativo ? "Ativo" : "Inativo"}</span></td>
          <td>
            <button type="button" class="btn btn-outline" data-edit="${Dusono.escapeHtml(id)}">Editar</button>
          </td>
        </tr>
      `;
    }).join("");
  }

  function abrirModal(produto = null) {
    const modal = q('[data-role="modal"]');
    const form = q('[data-role="form"]');
    const titulo = q('[data-role="modal-titulo"]');
    if (!modal || !form) return;

    form.reset();
    form.elements.id.value = produto?.id ?? "";
    form.elements.sku.value = produto?.sku || produto?.codigo || "";
    form.elements.nome.value = produto?.nome || "";
    form.elements.categoria.value = produto?.categoria || "";
    form.elements.preco.value = produto?.preco ?? produto?.valor ?? "";
    form.elements.status.value = String(produto?.status || "ativo").toLowerCase();

    if (titulo) titulo.textContent = produto ? `Editar produto #${produto.sku || produto.id}` : "Novo produto";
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

    Dusono.setLoading(true, "Carregando produtos");
    try {
      const data = await Dusono.apiFetch(ENDPOINT, { signal: state.abortCtrl.signal });
      state.items = normalizarLista(data);
      renderTabela();
    } catch (err) {
      if (err.name === "AbortError") return;
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="6" class="empty-state">Erro ao carregar produtos: ${Dusono.escapeHtml(err.message)}</td></tr>`;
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
      sku: form.elements.sku.value.trim(),
      nome: form.elements.nome.value.trim(),
      categoria: form.elements.categoria.value.trim(),
      preco: Number(form.elements.preco.value || 0),
      status: form.elements.status.value,
    };

    Dusono.setLoading(true, "Salvando produto");
    try {
      if (id) {
        await Dusono.apiFetch(`${ENDPOINT}/${encodeURIComponent(id)}`, { method: "PUT", body: payload });
      } else {
        await Dusono.apiFetch(ENDPOINT, { method: "POST", body: payload });
      }
      fecharModal();
      await carregarDados();
    } catch (err) {
      alert(`Falha ao salvar produto: ${err.message}`);
    } finally {
      Dusono.setLoading(false);
    }
  }

  function mount({ container }) {
    unmount();
    state.container = container;

    bind(q('[data-action="novo-produto"]'), "click", () => abrirModal(null));
    bind(q('[data-action="atualizar"]'), "click", carregarDados);
    bind(q('[data-role="busca"]'), "input", renderTabela);
    bind(q('[data-role="filtro-status"]'), "change", renderTabela);
    bind(q('[data-role="form"]'), "submit", salvarForm);

    state.container.querySelectorAll('[data-action="fechar-modal"]').forEach((btn) => {
      bind(btn, "click", fecharModal);
    });

    bind(q('[data-role="tbody"]'), "click", (ev) => {
      const btn = ev.target.closest("[data-edit]");
      if (!btn) return;
      const produto = state.items.find((p) => String(p.id ?? p.sku) === String(btn.dataset.edit));
      if (produto) abrirModal(produto);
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
  window.DusonoViews.produtos = { mount, unmount, refresh: carregarDados };
})();