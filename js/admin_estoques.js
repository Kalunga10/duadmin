(() => {
  const ENDPOINT = "api/admin/estoques";
  const MOV_ENDPOINT = "api/admin/estoques/movimentacoes";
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
    if (Array.isArray(data?.estoques)) return data.estoques;
    return [];
  }

  function renderTabela() {
    const tbody = q('[data-role="tbody"]');
    const contador = q('[data-role="contador"]');
    if (!tbody) return;

    const termo = (q('[data-role="busca"]')?.value || "").trim().toLowerCase();
    const filtroAlerta = (q('[data-role="filtro-alerta"]')?.value || "").trim().toLowerCase();

    const filtrados = state.items.filter((item) => {
      const saldo = Number(item.saldo ?? item.quantidade ?? 0);
      const minimo = Number(item.estoque_minimo ?? item.minimo ?? 0);
      const abaixo = saldo <= minimo;

      if (filtroAlerta === "baixo" && !abaixo) return false;
      if (filtroAlerta === "ok" && abaixo) return false;
      if (!termo) return true;

      const blob = [item.sku, item.codigo, item.produto, item.nome, item.deposito]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return blob.includes(termo);
    });

    if (contador) {
      contador.textContent = `${filtrados.length} ${filtrados.length === 1 ? "item" : "itens"}`;
    }

    if (!filtrados.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="empty-state">Nenhum item de estoque encontrado.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtrados.map((item) => {
      const sku = item.sku || item.codigo || item.id || "-";
      const produto = item.produto || item.nome || "-";
      const deposito = item.deposito || "Principal";
      const saldo = Number(item.saldo ?? item.quantidade ?? 0);
      const minimo = Number(item.estoque_minimo ?? item.minimo ?? 0);
      const abaixo = saldo <= minimo;

      return `
        <tr>
          <td><b>${Dusono.escapeHtml(sku)}</b></td>
          <td>${Dusono.escapeHtml(produto)}</td>
          <td>${Dusono.escapeHtml(deposito)}</td>
          <td><b>${Dusono.escapeHtml(saldo)}</b></td>
          <td>${Dusono.escapeHtml(minimo)}</td>
          <td>
            <span class="badge ${abaixo ? "badge-danger" : "badge-success"}">
              ${abaixo ? "Abaixo do mínimo" : "OK"}
            </span>
          </td>
          <td>
            <button type="button" class="btn btn-outline"
              data-mov-sku="${Dusono.escapeHtml(sku)}"
              data-mov-dep="${Dusono.escapeHtml(deposito)}">Movimentar</button>
          </td>
        </tr>
      `;
    }).join("");
  }

  function abrirModal(sku = "", deposito = "Principal") {
    const modal = q('[data-role="modal"]');
    const form = q('[data-role="form"]');
    if (!modal || !form) return;

    form.reset();
    form.elements.sku.value = sku;
    form.elements.deposito.value = deposito;
    form.elements.tipo.value = "entrada";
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

    Dusono.setLoading(true, "Carregando estoques");
    try {
      const data = await Dusono.apiFetch(ENDPOINT, { signal: state.abortCtrl.signal });
      state.items = normalizarLista(data);
      renderTabela();
    } catch (err) {
      if (err.name === "AbortError") return;
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="7" class="empty-state">Erro ao carregar estoques: ${Dusono.escapeHtml(err.message)}</td></tr>`;
      }
    } finally {
      Dusono.setLoading(false);
    }
  }

  async function salvarMovimentacao(ev) {
    ev.preventDefault();
    const form = ev.currentTarget;
    const payload = {
      sku: form.elements.sku.value.trim(),
      tipo: form.elements.tipo.value,
      quantidade: Number(form.elements.quantidade.value || 0),
      deposito: form.elements.deposito.value.trim() || "Principal",
      observacao: form.elements.observacao.value.trim(),
    };

    Dusono.setLoading(true, "Registrando movimentação");
    try {
      await Dusono.apiFetch(MOV_ENDPOINT, { method: "POST", body: payload });
      fecharModal();
      await carregarDados();
    } catch (err) {
      alert(`Falha ao movimentar estoque: ${err.message}`);
    } finally {
      Dusono.setLoading(false);
    }
  }

  function mount({ container }) {
    unmount();
    state.container = container;

    bind(q('[data-action="nova-movimentacao"]'), "click", () => abrirModal("", "Principal"));
    bind(q('[data-action="atualizar"]'), "click", carregarDados);
    bind(q('[data-role="busca"]'), "input", renderTabela);
    bind(q('[data-role="filtro-alerta"]'), "change", renderTabela);
    bind(q('[data-role="form"]'), "submit", salvarMovimentacao);

    state.container.querySelectorAll('[data-action="fechar-modal"]').forEach((btn) => {
      bind(btn, "click", fecharModal);
    });

    bind(q('[data-role="tbody"]'), "click", (ev) => {
      const btn = ev.target.closest("[data-mov-sku]");
      if (!btn) return;
      abrirModal(btn.dataset.movSku, btn.dataset.movDep || "Principal");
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
  window.DusonoViews.estoques = { mount, unmount, refresh: carregarDados };
})();