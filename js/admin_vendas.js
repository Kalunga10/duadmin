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

  function hojeISO() {
    return new Date().toISOString().slice(0, 10);
  }

  function normalizarLista(data) {
    if (Array.isArray(data)) return data;
    if (Array.isArray(data?.items)) return data.items;
    if (Array.isArray(data?.vendas)) return data.vendas;
    return [];
  }

  function formatarData(valor) {
    if (!valor) return "-";
    const d = new Date(valor);
    return Number.isNaN(d.getTime()) ? String(valor) : d.toLocaleDateString("pt-BR");
  }

  function renderTabela() {
    const tbody = q('[data-role="tbody"]');
    if (!tbody) return;

    const termo = (q('[data-role="busca"]')?.value || "").trim().toLowerCase();
    const filtrados = state.items.filter((v) => {
      if (!termo) return true;
      const blob = [v.id, v.numero, v.pedido_id, v.parceiro, v.cliente, v.status]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return blob.includes(termo);
    });

    const total = filtrados.reduce((acc, v) => acc + Number(v.valor_total ?? v.total ?? 0), 0);
    const qtd = filtrados.length;
    const ticket = qtd > 0 ? total / qtd : 0;

    const kpiTotal = q('[data-role="kpi-total"]');
    const kpiQtd = q('[data-role="kpi-qtd"]');
    const kpiTicket = q('[data-role="kpi-ticket"]');
    if (kpiTotal) kpiTotal.textContent = Dusono.formatMoney(total);
    if (kpiQtd) kpiQtd.textContent = String(qtd);
    if (kpiTicket) kpiTicket.textContent = Dusono.formatMoney(ticket);

    if (!filtrados.length) {
      tbody.innerHTML = `<tr><td colspan="6" class="empty-state">Nenhuma venda encontrada para o período.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtrados.map((v) => {
      const data = formatarData(v.data || v.created_at);
      const pedido = v.numero || v.pedido_id || v.id || "-";
      const parceiro = v.parceiro || v.cliente || "-";
      const itens = v.qtd_itens ?? v.itens?.length ?? "-";
      const status = v.status || "Concluído";
      const valor = v.valor_total ?? v.total ?? 0;

      return `
        <tr>
          <td>${Dusono.escapeHtml(data)}</td>
          <td><b>#${Dusono.escapeHtml(pedido)}</b></td>
          <td>${Dusono.escapeHtml(parceiro)}</td>
          <td>${Dusono.escapeHtml(itens)}</td>
          <td><span class="badge">${Dusono.escapeHtml(status)}</span></td>
          <td><b>${Dusono.escapeHtml(Dusono.formatMoney(valor))}</b></td>
        </tr>
      `;
    }).join("");
  }

  async function carregarDados() {
    state.abortCtrl?.abort();
    state.abortCtrl = new AbortController();
    const tbody = q('[data-role="tbody"]');

    const ini = q('[data-role="data-inicio"]')?.value || hojeISO();
    const fim = q('[data-role="data-fim"]')?.value || hojeISO();
    const qs = new URLSearchParams({ data_inicio: ini, data_fim: fim }).toString();

    Dusono.setLoading(true, "Carregando vendas");
    try {
      const data = await Dusono.apiFetch(`${ENDPOINT}?${qs}`, { signal: state.abortCtrl.signal });
      state.items = normalizarLista(data);
      renderTabela();
    } catch (err) {
      if (err.name === "AbortError") return;
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="6" class="empty-state">Erro ao carregar vendas: ${Dusono.escapeHtml(err.message)}</td></tr>`;
      }
    } finally {
      Dusono.setLoading(false);
    }
  }

  function mount({ container }) {
    unmount();
    state.container = container;

    const ini = q('[data-role="data-inicio"]');
    const fim = q('[data-role="data-fim"]');
    const hoje = hojeISO();
    if (ini && !ini.value) ini.value = hoje;
    if (fim && !fim.value) fim.value = hoje;

    bind(q('[data-action="atualizar"]'), "click", carregarDados);
    bind(q('[data-action="filtrar"]'), "click", carregarDados);
    bind(q('[data-role="busca"]'), "input", renderTabela);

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
  window.DusonoViews.vendas = { mount, unmount, refresh: carregarDados };
})();