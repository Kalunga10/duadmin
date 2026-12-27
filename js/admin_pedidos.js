(() => {
  const ENDPOINT = "api/v1/pedidos";
  const PARCEIROS_ENDPOINT = "api/v1/parceiros";

  let state = {
    container: null,
    items: [],
    lojas: [],
    lojaFiltroChave: "",
    pedidoAtual: null,
    abortCtrl: null,
    cleanups: [],
  };

  const STATUS_LABELS = {
    criado: "Criado",
    em_analise: "Em análise",
    aprovado: "Aprovado",
    em_producao: "Em produção",
    faturado: "Faturado",
    em_rota: "Em rota",
    entregue: "Entregue",
    enviado: "Enviado",
    cancelado: "Cancelado",
  };

  const q = (sel) => state.container?.querySelector(sel);

  function bind(el, evt, fn) {
    if (!el) return;
    el.addEventListener(evt, fn);
    state.cleanups.push(() => el.removeEventListener(evt, fn));
  }

  function soDigitos(v) {
    return String(v || "").replace(/\D/g, "");
  }

  function normalizarLista(data) {
    if (Array.isArray(data)) return data;
    for (const k of ["resultados", "items", "pedidos", "parceiros", "results", "data"]) {
      if (Array.isArray(data?.[k])) return data[k];
    }
    return [];
  }

  function normalizarStatus(s) {
    const raw = String(s || "criado")
      .toLowerCase()
      .trim()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, "_");
    if (raw === "criados" || raw === "pendente") return "criado";
    return raw;
  }

  function rotuloStatus(s) {
    const key = normalizarStatus(s);
    return STATUS_LABELS[key] || String(s || "Criado");
  }

  function nomeParceiro(p) {
    const loja = p?.loja && typeof p.loja === "object" ? p.loja : null;
    const ref = p?.parceiro ?? p?.cliente ?? loja;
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
    return p?.loja_nome || p?.parceiro_nome || p?.parceiro_cnpj || "-";
  }

  function cnpjParceiro(p) {
    return p?.parceiro_cnpj || p?.loja?.cnpj || "";
  }

  function resolverNomeLoja(pedido) {
    const cnpj = soDigitos(cnpjParceiro(pedido));
    if (cnpj && state.lojas.length) {
      const match = state.lojas.find((l) => soDigitos(l.cnpj) === cnpj);
      if (match) {
        return match.nome_fantasia || match.razao_social || match.nome || nomeParceiro(pedido);
      }
    }
    return nomeParceiro(pedido);
  }

  function chaveLojaPedido(pedido) {
    const cnpj = soDigitos(cnpjParceiro(pedido));
    return cnpj || `nome:${resolverNomeLoja(pedido)}`;
  }

  function obsPedido(p) {
    return String(p?.obs ?? p?.observacao ?? "").trim();
  }

  function normalizarChaveNfe(chave) {
    return String(chave || "").replace(/\D/g, "");
  }

  function formatarChaveNfe(chave) {
    const digitos = normalizarChaveNfe(chave);
    if (!digitos) return "";
    return digitos.replace(/(.{4})/g, "$1 ").trim();
  }

  function formatarDataHora(pedido) {
    const criadoEm = String(pedido?.criado_em || "").trim();
    if (criadoEm) {
      const isoMatch = criadoEm.match(
        /^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})/
      );
      if (isoMatch) {
        const dt = new Date(criadoEm);
        if (!Number.isNaN(dt.getTime())) {
          return dt.toLocaleString("pt-BR", {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          });
        }
        return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]} ${isoMatch[4]}:${isoMatch[5]}`;
      }
      const dt = new Date(criadoEm);
      if (!Number.isNaN(dt.getTime())) {
        return dt.toLocaleDateString("pt-BR");
      }
      return criadoEm.slice(0, 16);
    }

    const dia = String(pedido?.dia_criacao || pedido?.data || pedido?.created_at || "").trim();
    if (!dia) return "-";
    const isoDia = dia.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoDia) {
      const base = `${isoDia[3]}/${isoDia[2]}/${isoDia[1]}`;
      return pedido?.dia_semana ? `${base} (${pedido.dia_semana})` : base;
    }
    const dt = new Date(dia);
    return Number.isNaN(dt.getTime()) ? dia : dt.toLocaleDateString("pt-BR");
  }

  function itensPedido(p) {
    if (Array.isArray(p?.itens)) return p.itens;
    if (Array.isArray(p?.items)) return p.items;
    return [];
  }

  function valorPedido(p) {
    const direto = p?.total_congelado ?? p?.valor_total ?? p?.total ?? p?.valor;
    if (direto !== undefined && direto !== null && direto !== "") {
      return Number(direto) || 0;
    }
    return itensPedido(p).reduce((acc, it) => {
      const qtd = Number(it.quantidade ?? it.qtd ?? 0);
      const unit = Number(
        it.preco_congelado ?? it.preco_unitario ?? it.valor_unitario ?? it.preco ?? 0
      );
      return acc + Number(it.subtotal ?? qtd * unit);
    }, 0);
  }

  function renderCardsLojas() {
    const grid = q('[data-role="cards-lojas"]');
    if (!grid) return;

    const statusFiltro = normalizarStatus(q('[data-role="filtro-status"]')?.value || "");
    const base = statusFiltro
      ? state.items.filter((p) => normalizarStatus(p.status) === statusFiltro)
      : state.items;

    const mapa = new Map();
    for (const p of base) {
      const chave = chaveLojaPedido(p);
      const atual = mapa.get(chave) || {
        chave,
        nome: resolverNomeLoja(p),
        qtdPedidos: 0,
        unidades: 0,
        total: 0,
        emRota: 0,
      };
      atual.qtdPedidos += 1;
      atual.unidades += itensPedido(p).reduce(
        (acc, it) => acc + Number(it.quantidade ?? it.qtd ?? 0),
        0
      );
      atual.total += valorPedido(p);
      if (normalizarStatus(p.status) === "em_rota") atual.emRota += 1;
      mapa.set(chave, atual);
    }

    const cards = Array.from(mapa.values()).sort((a, b) => b.total - a.total);
    if (!cards.length) {
      grid.innerHTML = "";
      return;
    }

    grid.innerHTML = cards
      .map((c) => {
        const ativo = state.lojaFiltroChave === c.chave;
        const borda = ativo ? "#1B2380" : "#CBD5E1";
        const fundo = ativo ? "#E8EAF6" : "#F8FAFC";
        return `
          <button
            type="button"
            data-loja-chave="${Dusono.escapeHtml(c.chave)}"
            style="text-align:left; border:1.5px solid ${borda}; background:${fundo}; border-radius:10px; padding:12px 14px; cursor:pointer; display:grid; gap:4px;"
          >
            <div style="display:flex; justify-content:space-between; gap:8px; align-items:center;">
              <strong style="color:#0F172A; font-size:14px;">${Dusono.escapeHtml(c.nome)}</strong>
              <span class="badge">${c.qtdPedidos} ped.</span>
            </div>
            <div style="font-size:12px; color:#64748B;">${c.unidades} un.${c.emRota ? ` · ${c.emRota} em rota` : ""}</div>
            <div style="font-size:16px; font-weight:800; color:#1B2380; margin-top:2px;">${Dusono.escapeHtml(Dusono.formatMoney(c.total))}</div>
          </button>
        `;
      })
      .join("");
  }

  function renderTabela() {
    const tbody = q('[data-role="tbody"]');
    const contador = q('[data-role="contador"]');
    if (!tbody) return;

    renderCardsLojas();

    const termo = (q('[data-role="busca"]')?.value || "").trim().toLowerCase();
    const statusFiltro = normalizarStatus(q('[data-role="filtro-status"]')?.value || "");

    const filtrados = state.items.filter((p) => {
      if (state.lojaFiltroChave && chaveLojaPedido(p) !== state.lojaFiltroChave) {
        return false;
      }
      const st = normalizarStatus(p.status);
      if (statusFiltro && st !== statusFiltro) return false;
      if (!termo) return true;

      const codigos = itensPedido(p)
        .map((it) => `${it.codigo || ""} ${it.descricao || ""} ${it.produto_nome || ""}`)
        .join(" ");

      const blob = [
        p.id,
        p.numero,
        cnpjParceiro(p),
        resolverNomeLoja(p),
        obsPedido(p),
        normalizarChaveNfe(p.chave_nf),
        codigos,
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
          const dataHora = formatarDataHora(p);
          const parceiro = resolverNomeLoja(p);
          const itens = itensPedido(p);
          const unidades = itens.reduce((acc, it) => acc + Number(it.quantidade ?? it.qtd ?? 0), 0);
          const resumoItens = itens.length
            ? `${itens.length} item(ns) · ${unidades} un.`
            : (p.qtd_itens ?? p.quantidade_itens ?? "-");
          const total = valorPedido(p);
          const st = normalizarStatus(p.status);
          const badgeClass =
            st === "cancelado"
              ? "badge-danger"
              : (st === "entregue" || st === "aprovado" || st === "faturado" ? "badge-success" : "");

          return `
            <tr>
              <td><b>#${Dusono.escapeHtml(numero)}</b></td>
              <td>${Dusono.escapeHtml(dataHora)}</td>
              <td>${Dusono.escapeHtml(parceiro)}</td>
              <td>${Dusono.escapeHtml(resumoItens)}</td>
              <td><b>${Dusono.escapeHtml(Dusono.formatMoney(total))}</b></td>
              <td><span class="badge ${badgeClass}">${Dusono.escapeHtml(rotuloStatus(st))}</span></td>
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

  function atualizarBlocoNfe(pedido) {
    const box = q('[data-role="modal-nfe"]');
    const texto = q('[data-role="modal-nfe-texto"]');
    if (!box || !texto) return;

    const st = normalizarStatus(pedido?.status);
    const chaveLimpa = normalizarChaveNfe(pedido?.chave_nf);
    const visivel =
      ["faturado", "em_rota", "entregue"].includes(st) && Boolean(chaveLimpa);

    box.style.display = visivel ? "flex" : "none";
    if (visivel) {
      texto.innerHTML = `<b>NF-e:</b> <span style="font-family:Consolas,monospace;">${Dusono.escapeHtml(formatarChaveNfe(chaveLimpa))}</span>`;
    }
  }

  function abrirModal(pedido) {
    const modal = q('[data-role="modal"]');
    const titulo = q('[data-role="modal-titulo"]');
    const resumo = q('[data-role="modal-resumo"]');
    const itensBody = q('[data-role="modal-itens"]');
    const selStatus = q('[data-role="modal-status"]');
    const btnEntrega = q('[data-action="confirmar-entrega"]');
    if (!modal || !pedido) return;

    state.pedidoAtual = pedido;
    const numero = pedido.numero || pedido.id || "";
    const st = normalizarStatus(pedido.status);
    const cnpj = cnpjParceiro(pedido);
    const obs = obsPedido(pedido);

    if (titulo) titulo.textContent = `Detalhes do Pedido — ${numero}`;
    if (resumo) {
      resumo.innerHTML = `
        <div><b>Pedido:</b> ${Dusono.escapeHtml(numero)} &nbsp;•&nbsp; <b>Status:</b> ${Dusono.escapeHtml(rotuloStatus(st))} &nbsp;•&nbsp; <b>Data:</b> ${Dusono.escapeHtml(formatarDataHora(pedido))}</div>
        <div><b>Loja / Parceiro:</b> ${Dusono.escapeHtml(resolverNomeLoja(pedido))}${cnpj ? ` &nbsp;•&nbsp; <b>CNPJ:</b> ${Dusono.escapeHtml(cnpj)}` : ""}</div>
        <div><b>Total Congelado:</b> ${Dusono.escapeHtml(Dusono.formatMoney(valorPedido(pedido)))}</div>
        ${obs ? `<div><b>Observações:</b> ${Dusono.escapeHtml(obs)}</div>` : ""}
      `;
    }

    atualizarBlocoNfe(pedido);

    const itens = itensPedido(pedido);
    if (itensBody) {
      itensBody.innerHTML = itens.length
        ? itens
            .map((it) => {
              const codigo = it.codigo || it.sku || "-";
              const qtd = Number(it.quantidade ?? it.qtd ?? 0);
              const unit = Number(
                it.preco_congelado ?? it.preco_unitario ?? it.valor_unitario ?? it.preco ?? 0
              );
              const sub = Number(it.subtotal ?? qtd * unit);
              const nomeProd =
                it.descricao ||
                it.produto_nome ||
                (typeof it.produto === "object" ? it.produto?.nome : it.produto) ||
                it.nome ||
                "-";
              return `
                <tr>
                  <td>${Dusono.escapeHtml(codigo)}</td>
                  <td>${Dusono.escapeHtml(nomeProd)}</td>
                  <td>${Dusono.escapeHtml(qtd)}</td>
                  <td>${Dusono.escapeHtml(Dusono.formatMoney(unit))}</td>
                  <td>${Dusono.escapeHtml(Dusono.formatMoney(sub))}</td>
                </tr>
              `;
            })
            .join("")
        : `<tr><td colspan="5" class="empty-state">Sem itens detalhados neste retorno.</td></tr>`;
    }

    if (selStatus) {
      const hasOption = Array.from(selStatus.options).some((opt) => opt.value === st);
      selStatus.value = hasOption ? st : "criado";
    }

    if (btnEntrega) {
      btnEntrega.style.display = st === "em_rota" ? "inline-flex" : "none";
    }

    modal.style.display = "flex";
  }

  function fecharModal() {
    const modal = q('[data-role="modal"]');
    if (modal) modal.style.display = "none";
    state.pedidoAtual = null;
  }

  async function copiarChaveNfe() {
    const chave = normalizarChaveNfe(state.pedidoAtual?.chave_nf);
    if (!chave) return;
    try {
      await navigator.clipboard.writeText(chave);
      alert("Chave da NF-e copiada para a área de transferência.");
    } catch (_) {
      alert(`Chave da NF-e: ${chave}`);
    }
  }

  async function confirmarEntrega() {
    const pedido = state.pedidoAtual;
    if (!pedido) return;

    const id = pedido.id ?? pedido.numero;
    if (!id) return;

    if (!confirm(`Confirma o recebimento do pedido ${pedido.numero || id}?`)) {
      return;
    }

    Dusono.setLoading(true, "Confirmando entrega");
    try {
      await Dusono.apiFetch(`${ENDPOINT}/${encodeURIComponent(id)}/confirmar-entrega/`, {
        method: "POST",
        body: {},
      });
      fecharModal();
      await carregarDados();
    } catch (err) {
      alert(`Falha ao confirmar entrega: ${err.message}`);
    } finally {
      Dusono.setLoading(false);
    }
  }

  async function salvarStatus() {
    const pedido = state.pedidoAtual;
    const selStatus = q('[data-role="modal-status"]');
    if (!pedido || !selStatus) return;

    const id = pedido.id ?? pedido.numero;
    const status = selStatus.value;
    const atual = normalizarStatus(pedido.status);
    const encodedId = encodeURIComponent(id);

    Dusono.setLoading(true, "Atualizando pedido");
    try {
      if (status === "entregue" && atual === "em_rota") {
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
      const [pedidosRes, parceirosRes] = await Promise.allSettled([
        Dusono.apiFetch(`${ENDPOINT}/`, { signal: state.abortCtrl.signal }),
        Dusono.apiFetch(PARCEIROS_ENDPOINT, { signal: state.abortCtrl.signal }),
      ]);

      if (pedidosRes.status === "rejected") {
        throw pedidosRes.reason;
      }

      state.items = normalizarLista(pedidosRes.value);
      state.lojas =
        parceirosRes.status === "fulfilled"
          ? normalizarLista(parceirosRes.value)
          : [];

      renderTabela();
    } catch (err) {
      if (err?.name === "AbortError") return;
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
    state.lojaFiltroChave = "";

    bind(q('[data-action="atualizar"]'), "click", carregarDados);
    bind(q('[data-action="salvar-status"]'), "click", salvarStatus);
    bind(q('[data-action="confirmar-entrega"]'), "click", confirmarEntrega);
    bind(q('[data-action="copiar-nfe"]'), "click", copiarChaveNfe);
    bind(q('[data-role="busca"]'), "input", renderTabela);
    bind(q('[data-role="filtro-status"]'), "change", renderTabela);

    bind(q('[data-role="cards-lojas"]'), "click", (ev) => {
      const card = ev.target.closest("[data-loja-chave]");
      if (!card) return;
      const chave = card.dataset.lojaChave || "";
      state.lojaFiltroChave = state.lojaFiltroChave === chave ? "" : chave;
      renderTabela();
    });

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