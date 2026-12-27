(() => {
  const VENDAS_ENDPOINT = "api/v1/vendas-diarias";
  const PARCEIROS_ENDPOINT = "api/v1/parceiros";

  const NOMES_MES = {
    1: "Janeiro", 2: "Fevereiro", 3: "Março", 4: "Abril",
    5: "Maio", 6: "Junho", 7: "Julho", 8: "Agosto",
    9: "Setembro", 10: "Outubro", 11: "Novembro", 12: "Dezembro",
  };

  let state = {
    container: null,
    parceiros: [],
    vendasMes: [],
    diaISO: null,
    rankingModo: "mes",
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
    const now = new Date();
    const offsetMs = now.getTimezoneOffset() * 60000;
    return new Date(now.getTime() - offsetMs).toISOString().slice(0, 10);
  }

  function shiftISO(iso, deltaDias) {
    const [y, m, d] = String(iso || hojeISO()).split("-").map(Number);
    const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDias));
    return dt.toISOString().slice(0, 10);
  }

  function formatarDataBR(iso) {
    if (!iso) return "--/--/----";
    const match = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
    return match ? `${match[3]}/${match[2]}/${match[1]}` : String(iso);
  }

  function normalizarLista(data) {
    if (Array.isArray(data)) return data;
    for (const k of ["resultados", "items", "vendas", "parceiros", "results", "data"]) {
      if (Array.isArray(data?.[k])) return data[k];
    }
    return [];
  }

  function extrairParceiroId(v) {
    const p = v?.parceiro;
    if (p && typeof p === "object") return p.id ?? p.parceiro_id ?? null;
    return p ?? v?.parceiro_id ?? null;
  }

  function nomeParceiroObj(p) {
    return p?.nome_fantasia || p?.razao_social || p?.nome || p?.login || `Parceiro #${p?.id ?? ""}`;
  }

  function localParceiroObj(p) {
    const cidade = p?.cidade || "";
    const uf = p?.estado || p?.uf || "";
    return [cidade, uf].filter(Boolean).join(" - ") || "-";
  }

  function parseValorDecimal(raw) {
    const limpo = String(raw ?? "")
      .trim()
      .replace(/\s+/g, "")
      .replace(/\.(?=\d{3}(?:,|$))/g, "")
      .replace(",", ".");
    const num = Number(limpo);
    return Number.isFinite(num) ? num : NaN;
  }

  function isParceiroAtivo(p) {
    if (typeof p?.ativo === "boolean") return p.ativo;
    if (p?.status !== undefined && p?.status !== null) {
      return String(p.status).toLowerCase() === "ativo";
    }
    return true;
  }

  function preencherSelectParceiros(selectedId = null) {
    const select = q('[data-role="form-lancar"] select[name="parceiro_id"]');
    if (!select) return;

    const ativos = state.parceiros.filter(isParceiroAtivo);
    const lista = ativos.length ? ativos : state.parceiros;

    select.innerHTML = lista
      .map((p) => `<option value="${Dusono.escapeHtml(p.id)}">#${Dusono.escapeHtml(p.id)} — ${Dusono.escapeHtml(nomeParceiroObj(p))}</option>`)
      .join("");

    if (selectedId !== null && selectedId !== undefined) {
      select.value = String(selectedId);
    }
  }

  function renderDia() {
    const dia = state.diaISO || hojeISO();
    const inputDia = q('[data-role="data-selecionada"]');
    if (inputDia && inputDia.value !== dia) inputDia.value = dia;

    const statusEl = q('[data-role="status-atualizacao"]');
    if (statusEl) statusEl.textContent = `Atualizado • ${formatarDataBR(dia)}`;

    const vendasDoDia = state.vendasMes.filter((v) => String(v.data || "").slice(0, 10) === dia);
    const porParceiro = new Map();
    for (const v of vendasDoDia) {
      const pid = String(extrairParceiroId(v) ?? "");
      if (!pid) continue;
      const atual = porParceiro.get(pid) || { valor: 0, quantidade: 0, observacoes: [] };
      atual.valor += Number(v.valor ?? v.valor_total ?? v.total ?? 0);
      atual.quantidade += Number(v.quantidade ?? 0);
      if (v.observacao) atual.observacoes.push(String(v.observacao));
      porParceiro.set(pid, atual);
    }

    const ativos = state.parceiros.filter(isParceiroAtivo);
    const lojasBase = ativos.length ? ativos : state.parceiros;

    let totalDia = 0;
    let atualizados = 0;
    let semAtualizacao = 0;

    const cards = lojasBase.map((p) => {
      const pid = String(p.id);
      const resumo = porParceiro.get(pid);
      const temVenda = Boolean(resumo);

      if (temVenda) {
        atualizados += 1;
        totalDia += resumo.valor;
      } else {
        semAtualizacao += 1;
      }

      const borda = temVenda ? "#86EFAC" : "#FCA5A5";
      const fundo = temVenda ? "#F0FDF4" : "#FEF2F2";
      const badgeBg = temVenda ? "#DCFCE7" : "#FEE2E2";
      const badgeCor = temVenda ? "#166534" : "#991B1B";
      const btnCor = temVenda ? "#15803D" : "#DC2626";

      const corpoVenda = temVenda
        ? `
          <div style="font-size:20px; font-weight:800; color:#14532D; margin:8px 0 2px;">${Dusono.escapeHtml(Dusono.formatMoney(resumo.valor))}</div>
          <div style="font-size:12px; color:#166534; margin-bottom:12px;">${resumo.quantidade} item(ns)${resumo.observacoes.length ? ` · ${Dusono.escapeHtml(resumo.observacoes.join(" / "))}` : ""}</div>
        `
        : `
          <div style="font-size:13px; font-weight:600; color:#DC2626; margin:10px 0 14px;">Nenhuma venda lançada nesta data.</div>
        `;

      return `
        <div style="border:1px solid ${borda}; background:${fundo}; border-radius:12px; padding:16px; display:flex; flex-direction:column; justify-content:space-between;">
          <div>
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:8px;">
              <span style="font-size:11px; font-weight:700; padding:3px 8px; border-radius:999px; background:${badgeBg}; color:${badgeCor};">
                ${temVenda ? "ATUALIZADO" : "SEM ATUALIZAÇÃO"}
              </span>
              <span style="font-size:12px; color:#64748B; font-weight:600;">#${Dusono.escapeHtml(p.id)}</span>
            </div>
            <div style="font-size:16px; font-weight:700; color:#0F172A;">${Dusono.escapeHtml(nomeParceiroObj(p))}</div>
            <div style="font-size:12px; color:#64748B; margin-top:2px;">${Dusono.escapeHtml(localParceiroObj(p))}</div>
            ${corpoVenda}
          </div>
          <button
            type="button"
            class="btn btn-primary"
            data-lancar-parceiro="${Dusono.escapeHtml(p.id)}"
            style="width:100%; background:${btnCor}; border-color:${btnCor};"
          >
            + Informar venda
          </button>
        </div>
      `;
    });

    const kpiTotal = q('[data-role="kpi-total"]');
    const kpiAtualizados = q('[data-role="kpi-atualizados"]');
    const kpiPendentes = q('[data-role="kpi-pendentes"]');
    if (kpiTotal) kpiTotal.textContent = Dusono.formatMoney(totalDia);
    if (kpiAtualizados) kpiAtualizados.textContent = `${atualizados} loja(s)`;
    if (kpiPendentes) kpiPendentes.textContent = `${semAtualizacao} loja(s)`;

    const grid = q('[data-role="cards-grid"]');
    if (grid) {
      grid.innerHTML = cards.length
        ? cards.join("")
        : `<div class="empty-state" style="grid-column:1/-1;">Nenhum parceiro encontrado.</div>`;
    }
  }

  function abrirModalLancar(parceiroId = null) {
    const modal = q('[data-role="modal-lancar"]');
    const form = q('[data-role="form-lancar"]');
    if (!modal || !form) return;

    form.reset();
    preencherSelectParceiros(parceiroId);
    const inputData = form.elements.data;
    if (inputData) inputData.value = state.diaISO || hojeISO();
    const inputQtd = form.elements.quantidade;
    if (inputQtd) inputQtd.value = "1";

    modal.style.display = "flex";
  }

  function fecharModalLancar() {
    const modal = q('[data-role="modal-lancar"]');
    if (modal) modal.style.display = "none";
  }

  async function submeterVenda(ev) {
    ev.preventDefault();
    const form = ev.currentTarget;
    const el = form.elements;

    const parceiroId = Number(el.parceiro_id?.value);
    const data = String(el.data?.value || "").trim();
    const valor = parseValorDecimal(el.valor?.value);
    const quantidadeRaw = String(el.quantidade?.value || "").trim();
    const observacao = String(el.observacao?.value || "").trim();

    if (!parceiroId || !data || Number.isNaN(valor) || valor < 0) {
      alert("Informe parceiro, data e valor válido.");
      return;
    }

    const body = {
      parceiro_id: parceiroId,
      data,
      valor: valor.toFixed(2),
      observacao,
    };
    if (quantidadeRaw !== "") body.quantidade = Number(quantidadeRaw);

    Dusono.setLoading(true, "Salvando venda diária");
    try {
      await Dusono.apiFetch(`${VENDAS_ENDPOINT}/`, {
        method: "POST",
        body,
        timeoutMs: 45000,
      });
      fecharModalLancar();
      state.diaISO = data;
      await carregarDados();
    } catch (err) {
      alert(`Falha ao lançar venda: ${err.message}`);
    } finally {
      Dusono.setLoading(false);
    }
  }

  function renderRanking() {
    const mesSelect = q('[data-role="ranking-mes"]');
    const anoSelect = q('[data-role="ranking-ano"]');
    const subtitulo = q('[data-role="ranking-subtitulo"]');
    const podioEl = q('[data-role="ranking-podio"]');
    const tbody = q('[data-role="ranking-tbody"]');
    if (!podioEl || !tbody) return;

    const mes = Number(mesSelect?.value || 1);
    const ano = Number(anoSelect?.value || new Date().getFullYear());
    const dia = state.diaISO || hojeISO();

    const btnMes = q('[data-ranking-modo="mes"]');
    const btnDia = q('[data-ranking-modo="dia"]');
    if (btnMes && btnDia) {
      const porMes = state.rankingModo === "mes";
      btnMes.className = porMes ? "btn btn-primary" : "btn btn-outline";
      btnDia.className = !porMes ? "btn btn-primary" : "btn btn-outline";
    }

    const ativos = state.parceiros.filter(isParceiroAtivo);
    const lojasBase = ativos.length ? ativos : state.parceiros;

    if (subtitulo) {
      subtitulo.textContent = state.rankingModo === "dia"
        ? `Classificação de ${formatarDataBR(dia)} — ${lojasBase.length} loja(s)`
        : `Classificação de ${NOMES_MES[mes] || mes} / ${ano} — ${lojasBase.length} loja(s)`;
    }

    const mapa = new Map();
    for (const p of lojasBase) {
      mapa.set(String(p.id), {
        id: p.id,
        nome: nomeParceiroObj(p),
        quantidade: 0,
        total: 0,
      });
    }

    const baseVendas = state.rankingModo === "dia"
      ? state.vendasMes.filter((v) => String(v.data || "").slice(0, 10) === dia)
      : state.vendasMes;

    for (const v of baseVendas) {
      const pid = String(extrairParceiroId(v) ?? "");
      if (!mapa.has(pid)) continue;
      const item = mapa.get(pid);
      item.quantidade += Number(v.quantidade ?? 0);
      item.total += Number(v.valor ?? v.valor_total ?? v.total ?? 0);
    }

    const ranking = Array.from(mapa.values()).sort((a, b) => b.total - a.total || b.quantidade - a.quantidade);

    const ordemPodio = [
      { idx: 1, pos: 2, medalha: "🥈", cor: "#94A3B8", bg: "#F8FAFC" },
      { idx: 0, pos: 1, medalha: "🥇", cor: "#F59E0B", bg: "#FFFBEB" },
      { idx: 2, pos: 3, medalha: "🥉", cor: "#D97706", bg: "#FFF7ED" },
    ];

    podioEl.innerHTML = ordemPodio
      .map((cfg) => {
        const item = ranking[cfg.idx] || { nome: "—", total: 0, quantidade: 0 };
        const altura = cfg.pos === 1 ? "padding:20px 14px;" : "padding:14px 12px;";
        return `
          <div style="text-align:center; border:1.5px solid ${cfg.cor}; background:${cfg.bg}; border-radius:12px; ${altura}">
            <div style="font-size:26px;">${cfg.medalha}</div>
            <div style="font-size:14px; font-weight:700; color:#0F172A; margin-top:4px;">${Dusono.escapeHtml(item.nome)}</div>
            <div style="font-size:11px; font-weight:700; color:#64748B; margin-top:8px;">${cfg.pos}º LUGAR</div>
            <div style="font-size:18px; font-weight:800; color:#1D4ED8; margin-top:2px;">${Dusono.escapeHtml(Dusono.formatMoney(item.total))}</div>
            <div style="font-size:12px; color:#64748B;">${item.quantidade} venda(s)</div>
          </div>
        `;
      })
      .join("");

    const demais = ranking.slice(3);
    if (!demais.length) {
      tbody.innerHTML = `<tr><td colspan="4" class="empty-state">Sem posições adicionais.</td></tr>`;
    } else {
      tbody.innerHTML = demais
        .map((item, i) => `
          <tr>
            <td>${i + 4}º</td>
            <td>${Dusono.escapeHtml(item.nome)}</td>
            <td>${item.quantidade}</td>
            <td><b>${Dusono.escapeHtml(Dusono.formatMoney(item.total))}</b></td>
          </tr>
        `)
        .join("");
    }
  }

  async function abrirModalRanking() {
    const modal = q('[data-role="modal-ranking"]');
    if (!modal) return;

    const [ano, mes] = (state.diaISO || hojeISO()).split("-").map(Number);
    const mesSelect = q('[data-role="ranking-mes"]');
    const anoSelect = q('[data-role="ranking-ano"]');
    if (mesSelect && mes) mesSelect.value = String(mes);
    if (anoSelect && ano) anoSelect.value = String(ano);

    modal.style.display = "flex";
    await carregarVendasPeriodo(mes, ano);
    renderRanking();
  }

  function fecharModalRanking() {
    const modal = q('[data-role="modal-ranking"]');
    if (modal) modal.style.display = "none";
  }

  async function carregarVendasPeriodo(mes, ano, signal = null) {
    const params = new URLSearchParams();
    if (mes) params.set("mes", String(Number(mes)));
    if (ano) params.set("ano", String(Number(ano)));
    const url = `${VENDAS_ENDPOINT}/?${params.toString()}`;
    const data = await Dusono.apiFetch(url, signal ? { signal } : {});
    state.vendasMes = normalizarLista(data);
  }

  async function carregarDados() {
    state.abortCtrl?.abort();
    state.abortCtrl = new AbortController();

    const dia = state.diaISO || hojeISO();
    const [ano, mes] = dia.split("-").map(Number);

    Dusono.setLoading(true, "Carregando vendas diárias");
    try {
      const [parceirosData] = await Promise.all([
        Dusono.apiFetch(PARCEIROS_ENDPOINT, { signal: state.abortCtrl.signal }),
        carregarVendasPeriodo(mes, ano, state.abortCtrl.signal),
      ]);
      state.parceiros = normalizarLista(parceirosData);
      preencherSelectParceiros();
      renderDia();
    } catch (err) {
      if (err.name === "AbortError") return;
      const grid = q('[data-role="cards-grid"]');
      if (grid) {
        grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">Erro ao carregar vendas diárias: ${Dusono.escapeHtml(err.message)}</div>`;
      }
    } finally {
      Dusono.setLoading(false);
    }
  }

  function mount({ container }) {
    unmount();
    state.container = container;
    state.diaISO = q('[data-role="data-selecionada"]')?.value || hojeISO();

    bind(q('[data-action="atualizar"]'), "click", carregarDados);
    bind(q('[data-action="abrir-lancar"]'), "click", () => abrirModalLancar(null));
    bind(q('[data-action="fechar-lancar"]'), "click", fecharModalLancar);
    bind(q('[data-role="form-lancar"]'), "submit", submeterVenda);

    bind(q('[data-action="dia-anterior"]'), "click", () => {
      const anterior = state.diaISO;
      state.diaISO = shiftISO(state.diaISO, -1);
      const [a1, m1] = anterior.split("-");
      const [a2, m2] = state.diaISO.split("-");
      if (a1 === a2 && m1 === m2) renderDia();
      else carregarDados();
    });

    bind(q('[data-action="dia-seguinte"]'), "click", () => {
      const anterior = state.diaISO;
      state.diaISO = shiftISO(state.diaISO, 1);
      const [a1, m1] = anterior.split("-");
      const [a2, m2] = state.diaISO.split("-");
      if (a1 === a2 && m1 === m2) renderDia();
      else carregarDados();
    });

    bind(q('[data-action="dia-hoje"]'), "click", () => {
      state.diaISO = hojeISO();
      carregarDados();
    });

    bind(q('[data-role="data-selecionada"]'), "change", (ev) => {
      const novo = ev.currentTarget.value || hojeISO();
      const [a1, m1] = (state.diaISO || novo).split("-");
      const [a2, m2] = novo.split("-");
      state.diaISO = novo;
      if (a1 === a2 && m1 === m2) renderDia();
      else carregarDados();
    });

    bind(q('[data-action="abrir-ranking"]'), "click", abrirModalRanking);
    bind(q('[data-action="fechar-ranking"]'), "click", fecharModalRanking);

    bind(q('[data-ranking-modo="mes"]'), "click", () => {
      state.rankingModo = "mes";
      renderRanking();
    });

    bind(q('[data-ranking-modo="dia"]'), "click", () => {
      state.rankingModo = "dia";
      renderRanking();
    });

    bind(q('[data-action="atualizar-ranking"]'), "click", async () => {
      const mes = Number(q('[data-role="ranking-mes"]')?.value || 1);
      const ano = Number(q('[data-role="ranking-ano"]')?.value || new Date().getFullYear());
      Dusono.setLoading(true, "Atualizando ranking");
      try {
        await carregarVendasPeriodo(mes, ano);
        renderRanking();
      } finally {
        Dusono.setLoading(false);
      }
    });

    bind(q('[data-role="cards-grid"]'), "click", (ev) => {
      const btn = ev.target.closest("[data-lancar-parceiro]");
      if (!btn) return;
      abrirModalLancar(btn.dataset.lancarParceiro);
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
  window.DusonoViews.vendas = { mount, unmount, refresh: carregarDados };
})();