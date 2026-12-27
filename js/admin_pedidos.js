(() => {
  const ENDPOINT = "api/v1/pedidos";
  let state = {
    container: null,
    items: [],
    pedidoAtual: null,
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
    for (const k of ["resultados", "items", "pedidos", "results", "data"]) {
      if (Array.isArray(data?.[k])) return data[k];
    }
    return [];
  }

  function normalizarStatus(s) {
    return String(s || "pendente").toLowerCase().trim().replace(/\s+/g, "_");
  }

  function nomeParceiro(p) {
    const ref = p?.parceiro ?? p?.cliente;
    if (ref && typeof ref === "object") {
      return (
        ref.nome_fantasia ||
        ref.razao_social ||
        ref.nome ||
        ref.login ||
        String(ref.id || "-")
      );
    }
    if (ref) return String(ref);
    return p?.parceiro_nome || p?.parceiro_cnpj || "-";
  }

  function formatarData(valor) {
    if (!valor) return "-";
    const texto = String(valor);
    const matchISO = texto.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (matchISO) return `${matchISO[3]}/${matchISO[2]}/${matchISO[1]}`;
    const d = new Date(texto);
    return Number.isNaN(d.getTime()) ? texto : d.toLocaleDateString("pt-BR");
  }

  function valorPedido(p) {
    return p?.valor_total ?? p?.total ?? p?.valor ?? 0;
  }

  function itensPedido(p) {
    if (Array.isArray(p?.itens)) return p.itens;
    if (Array.isArray(p?.items)) return p.items;
    return [];
  }

  function renderTabela() {
    const tbody = q('[data-role="tbody"]');
    const contador = q('[data-role="contador"]');
    if (!tbody) return;

    const termo = (q('[data-role="busca"]')?.value || "").trim().toLowerCase();
    const statusFiltro = normalizarStatus(q('[data-role="filtro-status"]')?.value || "");

    const filtrados = state.items.filter((p) => {
      const st = normalizarStatus(p.status);
      if (statusFiltro && st !== statusFiltro) return false;
      if (!termo) return true;
      const blob = [
        p.id,
        p.numero,
        p.parceiro_cnpj,
        nomeParceiro(p),
        p.observacao,
        st,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return blob.includes(termo);
    });

    if (contador) {
      contador.textContent = `${filtrados.length} ${filtrados.length === 1 ? "pedido" : "pedidos"}`;
    }

    if (!filtrados.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="empty-state">Nenhum pedido encontrado.</td></tr>`;
      return;
    }

    try {
      tbody.innerHTML = filtrados
        .map((p) => {
          const id = p.id ?? p.numero ?? "";
          const numero = p.numero || p.id || "-";
          const data = formatarData(p.data || p.created_at || p.criado_em);
          const parceiro = nomeParceiro(p);
          const itens = itensPedido(p);
          const qtdItens = itens.length
            ? itens.length
            : (p.qtd_itens ?? p.quantidade_itens ?? "-");
          const total = valorPedido(p);
          const st = normalizarStatus(p.status);
          const badgeClass =
            st === "cancelado"
              ? "badge-danger"
              : (st === "entregue" || st === "faturado" ? "badge-success" : "");

          return `
            <tr>
              <td><b>#${Dusono.escapeHtml(numero)}</b></td>
              <td>${Dusono.escapeHtml(data)}</td>
              <td>${Dusono.escapeHtml(parceiro)}</td>
              <td>${Dusono.escapeHtml(qtdItens)}</td>
              <td><b>${Dusono.escapeHtml(Dusono.formatMoney(total))}</b></td>
              <td><span class="badge ${badgeClass}">${Dusono.escapeHtml(st)}</span></td>
              <td>
                <button type="button" class="btn btn-outline" data-ver="${Dusono.escapeHtml(id)}">Detalhes</button>
              </td>
            </tr>
          `;
        })
        .join("");
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="7" class="empty-state">Erro ao renderizar pedidos: ${Dusono.escapeHtml(err.message)}</td></tr>`;
    }
  }

  function abrirModal(pedido) {
    const modal = q('[data-role="modal"]');
    const titulo = q('[data-role="modal-titulo"]');
    const resumo = q('[data-role="modal-resumo"]');
    const itensBody = q('[data-role="modal-itens"]');
    const selStatus = q('[data-role="modal-status"]');
    if (!modal || !pedido) return;

    state.pedidoAtual = pedido;
    const numero = pedido.numero || pedido.id || "";
    if (titulo) titulo.textContent = `Pedido #${numero}`;
    if (resumo) {
      const cnpjLinha = pedido.parceiro_cnpj
        ? `<div><b>CNPJ:</b> ${Dusono.escapeHtml(pedido.parceiro_cnpj)}</div>`
        : "";
      resumo.innerHTML = `
        <div><b>Parceiro:</b> ${Dusono.escapeHtml(nomeParceiro(pedido))}</div>
        ${cnpjLinha}
        <div><b>Data:</b> ${Dusono.escapeHtml(formatarData(pedido.data || pedido.created_at || pedido.criado_em))}</div>
        <div><b>Total:</b> ${Dusono.escapeHtml(Dusono.formatMoney(valorPedido(pedido)))}</div>
        ${pedido.observacao ? `<div><b>Obs.:</b> ${Dusono.escapeHtml(pedido.observacao)}</div>` : ""}
      `;
    }

    const itens = itensPedido(pedido);
    if (itensBody) {
      itensBody.innerHTML = itens.length
        ? itens
            .map((it) => {
              const qtd = Number(it.quantidade ?? it.qtd ?? 1);
              const unit = Number(it.preco_unitario ?? it.valor_unitario ?? it.preco ?? 0);
              const sub = Number(it.subtotal ?? qtd * unit);
              const nomeProd =
                it.produto_nome ||
                (typeof it.produto === "object" ? it.produto?.nome : it.produto) ||
                it.nome ||
                it.sku ||
                "-";
              return `
                <tr>
                  <td>${Dusono.escapeHtml(nomeProd)}</td>
                  <td>${Dusono.escapeHtml(qtd)}</td>
                  <td>${Dusono.escapeHtml(Dusono.formatMoney(unit))}</td>
                  <td>${Dusono.escapeHtml(Dusono.formatMoney(sub))}</td>
                </tr>
              `;
            })
            .join("")
        : `<tr><td colspan="4" class="empty-state">Sem itens detalhados neste retorno.</td></tr>`;
    }

    if (selStatus) selStatus.value = normalizarStatus(pedido.status);
    modal.style.display = "flex";
  }

  function fecharModal() {
    const modal = q('[data-role="modal"]');
    if (modal) modal.style.display = "none";
    state.pedidoAtual = null;
  }

  async function salvarStatus() {
    const pedido = state.pedidoAtual;
    const selStatus = q('[data-role="modal-status"]');
    if (!pedido || !selStatus) return;

    const id = pedido.id ?? pedido.numero;
    const status = selStatus.value;
    const encodedId = encodeURIComponent(id);

    Dusono.setLoading(true, "Atualizando pedido");
    try {
      if (status === "entregue" && normalizarStatus(pedido.status) !== "entregue") {
        await Dusono.apiFetch(`${ENDPOINT}/${encodedId}/confirmar-entrega/`, {
          method: "POST",
          body: {},
        });
      } else {
        await Dusono.apiFetch(`${ENDPOINT}/${encodedId}/`, {
          method: "PATCH",
          body: { status },
        });
      }
      fecharModal();
      await carregarDados();
    } catch (err) {
      alert(`Falha ao atualizar status: ${err.message}`);
    } finally {
      Dusono.setLoading(false);
    }
  }

  async function carregarDados() {
    state.abortCtrl?.abort();
    state.abortCtrl = new AbortController();
    const tbody = q('[data-role="tbody"]');

    Dusono.setLoading(true, "Carregando pedidos");
    try {
      const data = await Dusono.apiFetch(`${ENDPOINT}/`, { signal: state.abortCtrl.signal });
      state.items = normalizarLista(data);
      renderTabela();
    } catch (err) {
      if (err.name === "AbortError") return;
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="7" class="empty-state">Erro ao carregar pedidos: ${Dusono.escapeHtml(err.message)}</td></tr>`;
      }
    } finally {
      Dusono.setLoading(false);
    }
  }

  function mount({ container }) {
    unmount();
    state.container = container;

    bind(q('[data-action="atualizar"]'), "click", carregarDados);
    bind(q('[data-action="salvar-status"]'), "click", salvarStatus);
    bind(q('[data-role="busca"]'), "input", renderTabela);
    bind(q('[data-role="filtro-status"]'), "change", renderTabela);

    const modal = q('[data-role="modal"]');
    if (modal) {
      bind(modal, "click", (ev) => {
        if (ev.target === modal) fecharModal();
      });
    }

    state.container.querySelectorAll('[data-action="fechar-modal"]').forEach((btn) => {
      bind(btn, "click", fecharModal);
    });

    bind(q('[data-role="tbody"]'), "click", (ev) => {
      const btn = ev.target.closest("[data-ver]");
      if (!btn) return;
      const pedido = state.items.find(
        (p) => String(p.id ?? p.numero) === String(btn.dataset.ver)
      );
      if (pedido) abrirModal(pedido);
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
    state.pedidoAtual = null;
  }

  window.DusonoViews = window.DusonoViews || {};
  window.DusonoViews.pedidos = { mount, unmount, refresh: carregarDados };
})();