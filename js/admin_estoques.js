(() => {
  const PARCEIROS_ENDPOINTS = [
    "/api/v1/parceiros/",
    "/api/v1/parceiros",
    "/api/admin/parceiros/",
  ];

  const ACERTO_ENDPOINT = "/api/v1/estoques/acerto/";
  const CONTAGEM_ENDPOINT = "/api/v1/estoques/acerto/contagem/";
  const PRECOS_ENDPOINT = "/api/v1/estoques/acerto/precos-do-dia/";
  const FECHAR_ENDPOINT = "/api/v1/estoques/acerto/fechar/";

  const state = {
    container: null,
    parceiros: [],
    items: [],
    resultadosGlobais: [],
    cnpj: "",
    periodo: "",
    statusAcerto: "Aberto",
    totalAcerto: "0.00",
    abortCtrl: null,
    buscaGlobalCtrl: null,
    cleanups: [],
  };

  const q = (sel) => state.container?.querySelector(sel);

  function somenteDigitos(valor) {
    return String(valor || "").replace(/\D/g, "");
  }

  function formatarCnpj(cnpj) {
    const d = somenteDigitos(cnpj);
    if (d.length !== 14) return cnpj || "—";
    return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
  }

  function formatarMoeda(valor) {
    const num = Number(valor) || 0;
    return num.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }

  function escapeHtml(valor) {
    const fn = window.Dusono?.escapeHtml || window.Dusono?.escaparHtml;
    if (typeof fn === "function") return fn(valor);
    return String(valor ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function setLoading(ativo, texto = "A carregar...") {
    if (typeof window.Dusono?.setLoading === "function") {
      window.Dusono.setLoading(ativo, texto);
    }
  }

  function bind(el, evt, fn) {
    if (!el) return;
    el.addEventListener(evt, fn);
    state.cleanups.push(() => el.removeEventListener(evt, fn));
  }

  function periodoAtualMmYyyy() {
    const d = new Date();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    return `${mm}/${d.getFullYear()}`;
  }

  function cnpjAtivo() {
    const inputCnpj = somenteDigitos(q('[data-role="filtro-cnpj"]')?.value || "");
    if (inputCnpj.length === 14) return inputCnpj;
    const estadoCnpj = somenteDigitos(state.cnpj);
    if (estadoCnpj.length === 14) return estadoCnpj;
    const sessaoCnpj = somenteDigitos(window.Dusono?.getSession?.()?.cnpj || "");
    return sessaoCnpj.length === 14 ? sessaoCnpj : "";
  }

  function formatarSaldoLoja(saldo) {
    const num = Number(saldo) || 0;
    return num <= 0 ? "sem estoque na loja" : String(num);
  }

  function normalizarParceiros(data) {
    const lista = Array.isArray(data)
      ? data
      : Array.isArray(data?.resultados)
        ? data.resultados
        : Array.isArray(data?.results)
          ? data.results
          : Array.isArray(data?.parceiros)
            ? data.parceiros
            : Array.isArray(data?.items)
              ? data.items
              : [];

    const vistos = new Set();
    return lista
      .filter((p) => p && typeof p === "object")
      .map((p) => {
        const cnpj = somenteDigitos(p.cnpj || p.parceiro_cnpj || "");
        const nome =
          p.nome_fantasia ||
          p.nome ||
          p.razao_social ||
          p.responsavel ||
          (cnpj ? `Parceiro ${formatarCnpj(cnpj)}` : "Parceiro");
        const cidadeUf = [p.cidade, p.estado || p.uf].filter(Boolean).join(" - ");
        const ativo = p.ativo !== undefined ? Boolean(p.ativo) : true;

        const limite = Math.max(0, Number(p.limite_credito) || 0);
        const usado = Math.max(0, Number(p.credito_usado) || 0);
        const pendenteRaw = Math.max(
          0,
          Number(p.acerto_pendente_valor ?? p.pendente_pagamento_valor ?? 0)
        );

        const pendente = limite > 0 ? Math.min(usado, pendenteRaw) : 0;
        const usadoSemPendencia = Math.max(0, usado - pendente);
        const livre = Math.max(0, limite - usado);

        const pctUsado = limite > 0 ? Math.min(100, (usadoSemPendencia / limite) * 100) : 0;
        const pctPendente = limite > 0
          ? Math.min(Math.max(0, 100 - pctUsado), (pendente / limite) * 100)
          : 0;
        const pctLivre = limite > 0 ? Math.max(0, 100 - pctUsado - pctPendente) : 0;

        return {
          cnpj,
          nome: String(nome),
          cidadeUf,
          ativo,
          limite,
          usado,
          pendente,
          livre,
          pctUsado,
          pctPendente,
          pctLivre,
        };
      })
      .filter((p) => {
        if (p.cnpj.length !== 14 || vistos.has(p.cnpj)) return false;
        vistos.add(p.cnpj);
        return true;
      });
  }

  function normalizarItensAcerto(data, periodoFallback = "") {
    const lista = Array.isArray(data?.itens)
      ? data.itens
      : Array.isArray(data?.items)
        ? data.items
        : Array.isArray(data)
          ? data
          : [];

    const periodoRef = data?.periodo || periodoFallback || state.periodo || periodoAtualMmYyyy();

    return lista.map((item) => {
      const qtdPedida = Number(item.qtd_pedida ?? item.pedido ?? 0);
      const qtdContada = Number(item.qtd_contada ?? item.contado ?? 0);
      const qtdVendida = item.qtd_vendida !== undefined
        ? Number(item.qtd_vendida)
        : Math.max(0, qtdPedida - qtdContada);
      const precoAcerto = Number(item.preco_acerto ?? item.preco ?? 0);
      const valorAcerto = item.valor_acerto !== undefined
        ? Number(item.valor_acerto)
        : qtdVendida * precoAcerto;

      return {
        codigo: String(item.codigo || item.sku || "").trim().toUpperCase(),
        produto: item.descricao || item.produto || item.nome || "-",
        deposito: `Acerto ${periodoRef}`,
        qtd_pedida: qtdPedida,
        qtd_contada: qtdContada,
        saldo_loja: qtdContada,
        qtd_vendida: qtdVendida,
        preco_acerto: precoAcerto,
        valor_acerto: valorAcerto,
      };
    });
  }

  async function chamarApi(path, options = {}) {
    const normalizedPath = path.startsWith("/") ? path : `/${path}`;

    if (typeof window.Dusono?.apiFetch === "function") {
      return window.Dusono.apiFetch(normalizedPath, options);
    }

    const baseUrl = typeof window.Dusono?.apiUrl === "function"
      ? window.Dusono.apiUrl(normalizedPath)
      : normalizedPath;

    const headers = typeof window.Dusono?.getHeaders === "function"
      ? { ...window.Dusono.getHeaders() }
      : { "Content-Type": "application/json" };

    const resp = await fetch(baseUrl, {
      ...options,
      headers: { ...headers, ...(options.headers || {}) },
    });

    const text = await resp.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { raw: text };
    }

    if (!resp.ok) {
      const msg = data?.detail || data?.message || text || `HTTP ${resp.status}`;
      const err = new Error(msg);
      err.status = resp.status;
      throw err;
    }
    return data;
  }

  async function requisitarComFallback(endpoints, options = {}) {
    let ultimoErro = null;
    for (const ep of endpoints) {
      try {
        return await chamarApi(ep, options);
      } catch (err) {
        if (err?.name === "AbortError") throw err;
        ultimoErro = err;
        if (err?.status && err.status !== 404 && err.status !== 405) {
          throw err;
        }
      }
    }
    throw ultimoErro || new Error("Endpoint indisponível.");
  }

  function sincronizarEstadoAcerto() {
    const statusLower = String(state.statusAcerto || "").toLowerCase();
    const fechado = statusLower === "fechado" || statusLower === "acerto confirmado";
    const cnpj = cnpjAtivo();

    const btnFechar = q('[data-action="fechar-acerto"]');
    if (btnFechar) {
      btnFechar.disabled = fechado || !cnpj || !state.items.length;
      btnFechar.textContent = fechado ? "Acerto fechado" : "Fechar acerto do mês";
    }

    const btnPrecos = q('[data-action="atualizar-precos"]');
    if (btnPrecos) {
      btnPrecos.disabled = fechado || !cnpj || !state.items.length;
    }
  }

  function renderBuscaGlobal() {
    const wrap = q('[data-role="wrap-busca-global"]');
    const tbody = q('[data-role="tbody-global"]');
    const contador = q('[data-role="contador-global"]');
    if (!wrap || !tbody) return;

    const rows = state.resultadosGlobais;
    if (contador) {
      contador.textContent = `${rows.length} ${rows.length === 1 ? "ocorrência" : "ocorrências"}`;
    }

    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="empty-state">Nenhum produto encontrado nas lojas consultadas.</td></tr>`;
      return;
    }

    tbody.innerHTML = rows
      .map((r) => {
        const semEstoque = (Number(r.saldo_loja) || 0) <= 0;
        const saldoTexto = formatarSaldoLoja(r.saldo_loja);
        return `
          <tr>
            <td><b>${escapeHtml(r.lojaNome)}</b></td>
            <td>${escapeHtml(formatarCnpj(r.cnpj))}</td>
            <td><b>${escapeHtml(r.codigo)}</b></td>
            <td>${escapeHtml(r.produto)}</td>
            <td>
              <span class="badge ${semEstoque ? "badge-danger" : "badge-success"}">
                ${escapeHtml(saldoTexto)}
              </span>
              <span style="font-size:11px; color:#64748b; margin-left:4px;">/ ${escapeHtml(r.qtd_pedida)}</span>
            </td>
            <td>${escapeHtml(r.qtd_vendida)}</td>
            <td>
              <button type="button" class="btn btn-outline"
                data-global-cnpj="${escapeHtml(r.cnpj)}"
                data-global-sku="${escapeHtml(r.codigo)}"
                data-global-contado="${escapeHtml(r.qtd_contada)}">
                Abrir e contar
              </button>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  async function mapLimit(lista, limite, worker) {
    const out = [];
    let idx = 0;
    const runners = Array.from({ length: Math.min(limite, lista.length) }, async () => {
      while (idx < lista.length) {
        const atual = lista[idx++];
        const res = await worker(atual);
        if (Array.isArray(res)) out.push(...res);
      }
    });
    await Promise.all(runners);
    return out;
  }

  async function buscarProdutoTodasLojas() {
    const termo = (q('[data-role="busca-global-produto"]')?.value || "").trim().toLowerCase();
    const termoCodigo = termo.replace(/\s+/g, "");
    const wrap = q('[data-role="wrap-busca-global"]');
    const tbody = q('[data-role="tbody-global"]');
    if (!wrap || !tbody) return;

    wrap.style.display = "block";

    if (!termo) {
      state.resultadosGlobais = [];
      tbody.innerHTML = `<tr><td colspan="7" class="empty-state">Digite um código / SKU do produto para buscar.</td></tr>`;
      renderBuscaGlobal();
      return;
    }

    if (!state.parceiros.length) {
      await carregarParceiros(false);
    }

    if (!state.parceiros.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="empty-state">Nenhum parceiro disponível para consulta.</td></tr>`;
      return;
    }

    state.buscaGlobalCtrl?.abort();
    const ctrl = new AbortController();
    state.buscaGlobalCtrl = ctrl;

    const periodo = (q('[data-role="filtro-periodo"]')?.value || "").trim() || state.periodo || periodoAtualMmYyyy();
    tbody.innerHTML = `<tr><td colspan="7" class="empty-state">A consultar ${state.parceiros.length} loja(s)...</td></tr>`;

    setLoading(true, "A buscar código em todas as lojas");
    try {
      const encontrados = await mapLimit(state.parceiros, 4, async (parceiro) => {
        if (ctrl.signal.aborted) return [];
        const params = new URLSearchParams({ periodo, cnpj: parceiro.cnpj });
        try {
          const data = await chamarApi(`${ACERTO_ENDPOINT}?${params.toString()}`, {
            method: "GET",
            signal: ctrl.signal,
          });
          const itens = normalizarItensAcerto(data, periodo);
          return itens
            .filter((it) => {
              const cod = String(it.codigo || "").toLowerCase();
              const prod = String(it.produto || "").toLowerCase();
              return cod.includes(termoCodigo) || cod.includes(termo) || prod.includes(termo);
            })
            .map((it) => ({
              ...it,
              cnpj: parceiro.cnpj,
              lojaNome: parceiro.nome,
            }));
        } catch (err) {
          if (err?.name === "AbortError") throw err;
          return [];
        }
      });

      if (state.buscaGlobalCtrl !== ctrl) return;
      state.resultadosGlobais = encontrados;
      renderBuscaGlobal();
    } catch (err) {
      if (err?.name === "AbortError") return;
      tbody.innerHTML = `<tr><td colspan="7" class="empty-state">Erro na busca global: ${escapeHtml(err.message)}</td></tr>`;
    } finally {
      if (state.buscaGlobalCtrl === ctrl) setLoading(false);
    }
  }

  function limparBuscaGlobal() {
    const input = q('[data-role="busca-global-produto"]');
    const wrap = q('[data-role="wrap-busca-global"]');
    if (input) input.value = "";
    state.resultadosGlobais = [];
    renderBuscaGlobal();
    if (wrap) wrap.style.display = "none";
  }

  function renderParceiros() {
    const listaEl = q('[data-role="lista-parceiros"]');
    const contadorEl = q('[data-role="contador-parceiros"]');
    if (!listaEl) return;

    const termo = (q('[data-role="busca-parceiro"]')?.value || "").trim().toLowerCase();
    const cnpjAtual = cnpjAtivo();

    const filtrados = state.parceiros.filter((p) => {
      if (!termo) return true;
      return `${p.nome} ${p.cnpj} ${formatarCnpj(p.cnpj)} ${p.cidadeUf}`.toLowerCase().includes(termo);
    });

    if (contadorEl) {
      contadorEl.textContent = `${filtrados.length} ${filtrados.length === 1 ? "parceiro" : "parceiros"}`;
    }

    if (!filtrados.length) {
      listaEl.innerHTML = `<div class="empty-state">Nenhum parceiro encontrado.</div>`;
      return;
    }

    listaEl.innerHTML = filtrados
      .map((p) => {
        const selecionado = p.cnpj === cnpjAtual;
        const temLimite = p.limite > 0;
        const txtUsado = `${Math.round(p.pctUsado)}%`;
        const txtPendente = `${Math.round(p.pctPendente)}%`;
        const txtLivre = `${Math.round(p.pctLivre)}%`;

        const blocoCredito = temLimite
          ? `
            <div style="margin-top:4px; display:flex; flex-direction:column; gap:4px;">
              <div style="display:flex; justify-content:space-between; font-size:11px; color:#334155;">
                <span>Limite: <b>${escapeHtml(formatarMoeda(p.limite))}</b></span>
                <span>Disp.: <b>${escapeHtml(formatarMoeda(p.livre))}</b></span>
              </div>
              <div
                style="display:flex; width:100%; height:8px; background:#e2e8f0; border-radius:999px; overflow:hidden;"
                title="Usado: ${txtUsado} (${escapeHtml(formatarMoeda(p.usado - p.pendente))}) • Pendente: ${txtPendente} (${escapeHtml(formatarMoeda(p.pendente))}) • Livre: ${txtLivre} (${escapeHtml(formatarMoeda(p.livre))})"
              >
                <div style="width:${p.pctUsado.toFixed(1)}%; background:#16a34a;"></div>
                <div style="width:${p.pctPendente.toFixed(1)}%; background:#f59e0b;"></div>
              </div>
              <div style="display:flex; justify-content:space-between; font-size:10px; color:#475569; gap:6px; flex-wrap:wrap;">
                <span><span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:#16a34a;margin-right:3px;"></span>Usado: <b>${txtUsado}</b></span>
                <span><span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:#f59e0b;margin-right:3px;"></span>Pendente: <b>${txtPendente}</b></span>
                <span><span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:#cbd5e1;margin-right:3px;"></span>Livre: <b>${txtLivre}</b></span>
              </div>
            </div>
          `
          : `<div style="font-size:11px; color:#64748b;">Limite não informado</div>`;

        return `
          <div
            class="card"
            data-selecionar-cnpj="${escapeHtml(p.cnpj)}"
            style="
              padding:12px;
              cursor:pointer;
              border:${selecionado ? "2px solid #1b2380" : "1px solid #cbd5e1"};
              background:${selecionado ? "#eef2ff" : "#fff"};
              display:flex;
              flex-direction:column;
              gap:6px;
            "
          >
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
              <strong style="font-size:13px; color:#0f172a;">${escapeHtml(p.nome)}</strong>
              <span class="badge ${p.ativo ? "badge-success" : "badge-danger"}">
                ${p.ativo ? "Ativo" : "Inativo"}
              </span>
            </div>
            <div style="font-size:12px; color:#475569;">CNPJ: ${escapeHtml(formatarCnpj(p.cnpj))}</div>
            ${p.cidadeUf ? `<div style="font-size:11px; color:#64748b;">${escapeHtml(p.cidadeUf)}</div>` : ""}
            ${blocoCredito}
            <div style="margin-top:4px;">
              <button type="button" class="btn btn-outline" style="padding:4px 10px; font-size:12px;">
                ${selecionado ? "Selecionado" : "Ver estoque"}
              </button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  async function carregarParceiros(autoSelecionarPrimeiro = true) {
    const listaEl = q('[data-role="lista-parceiros"]');
    try {
      const data = await requisitarComFallback(PARCEIROS_ENDPOINTS, { method: "GET" });
      state.parceiros = normalizarParceiros(data);
      renderParceiros();

      if (autoSelecionarPrimeiro && !cnpjAtivo() && state.parceiros.length > 0) {
        selecionarParceiro(state.parceiros[0].cnpj, false);
      }
    } catch (err) {
      if (listaEl) {
        listaEl.innerHTML = `<div class="empty-state">Erro ao carregar parceiros: ${escapeHtml(err.message)}</div>`;
      }
    }
  }

  function selecionarParceiro(cnpj, recarregar = true) {
    const limpo = somenteDigitos(cnpj);
    if (limpo.length !== 14) return;
    state.cnpj = limpo;
    const inputCnpj = q('[data-role="filtro-cnpj"]');
    if (inputCnpj) inputCnpj.value = limpo;
    renderParceiros();
    if (recarregar) carregarDados();
  }

  function renderTabela() {
    const tbody = q('[data-role="tbody"]');
    const contador = q('[data-role="contador"]');
    if (!tbody) return;

    const termo = (q('[data-role="busca"]')?.value || "").trim().toLowerCase();
    const filtroAlerta = (q('[data-role="filtro-alerta"]')?.value || "").trim().toLowerCase();

    const filtrados = state.items.filter((item) => {
      const semEstoque = (Number(item.saldo_loja) || 0) <= 0;
      if (filtroAlerta === "baixo" && !semEstoque) return false;
      if (filtroAlerta === "ok" && semEstoque) return false;
      if (!termo) return true;

      const blob = [item.codigo, item.produto, item.deposito]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return blob.includes(termo);
    });

    if (contador) {
      const cnpj = cnpjAtivo();
      const parteCnpj = cnpj ? ` · CNPJ ${formatarCnpj(cnpj)}` : "";
      const partePer = state.periodo ? ` · ${state.periodo} (${state.statusAcerto})` : "";
      contador.textContent = `${filtrados.length} ${filtrados.length === 1 ? "item" : "itens"}${parteCnpj}${partePer}`;
    }

    if (!filtrados.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="empty-state">Nenhum item de acerto encontrado.</td></tr>`;
      sincronizarEstadoAcerto();
      return;
    }

    tbody.innerHTML = filtrados.map((item) => {
      const saldo = Number(item.saldo_loja) || 0;
      const semEstoque = saldo <= 0;
      const saldoLabel = formatarSaldoLoja(saldo);

      return `
        <tr>
          <td><b>${escapeHtml(item.codigo)}</b></td>
          <td>${escapeHtml(item.produto)}</td>
          <td>${escapeHtml(item.deposito)}</td>
          <td>
            <b style="${semEstoque ? "color:#b91c1c;" : ""}">${escapeHtml(saldoLabel)}</b>
            <span style="font-size:11px; color:#64748b;"> / ${escapeHtml(item.qtd_pedida)}</span>
          </td>
          <td>${escapeHtml(item.qtd_vendida)}</td>
          <td>
            <span class="badge ${semEstoque ? "badge-danger" : "badge-success"}">
              ${escapeHtml(semEstoque ? "sem estoque na loja" : "Saldo OK")}
            </span>
          </td>
          <td>
            <button type="button" class="btn btn-outline"
              data-mov-sku="${escapeHtml(item.codigo)}"
              data-mov-contado="${escapeHtml(item.qtd_contada)}"
              data-mov-dep="${escapeHtml(item.deposito)}">Contar</button>
          </td>
        </tr>
      `;
    }).join("");

    sincronizarEstadoAcerto();
  }

  function abrirModal(codigo = "", contado = 0, deposito = "") {
    const modal = q('[data-role="modal"]');
    const form = q('[data-role="form"]');
    if (!modal || !form) return;

    form.reset();
    if (form.elements.sku) form.elements.sku.value = codigo;
    if (form.elements.quantidade) form.elements.quantidade.value = contado;
    if (form.elements.deposito) {
      form.elements.deposito.value = deposito || `Acerto ${state.periodo || periodoAtualMmYyyy()}`;
    }
    if (form.elements.tipo) form.elements.tipo.value = "ajuste";
    modal.style.display = "flex";
  }

  function fecharModal() {
    const modal = q('[data-role="modal"]');
    if (modal) modal.style.display = "none";
  }

  async function carregarDados() {
    state.abortCtrl?.abort();
    const ctrl = new AbortController();
    state.abortCtrl = ctrl;
    const tbody = q('[data-role="tbody"]');

    const periodo = (q('[data-role="filtro-periodo"]')?.value || "").trim() || state.periodo || periodoAtualMmYyyy();
    const cnpj = cnpjAtivo();

    if (!cnpj) {
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="7" class="empty-state">Selecione um parceiro no cartão acima ou informe um CNPJ válido.</td></tr>`;
      }
      renderParceiros();
      sincronizarEstadoAcerto();
      return;
    }

    const params = new URLSearchParams({ periodo, cnpj });

    setLoading(true, "A carregar acerto (admin)");
    try {
      const data = await chamarApi(`${ACERTO_ENDPOINT}?${params.toString()}`, {
        method: "GET",
        signal: ctrl.signal,
      });
      if (state.abortCtrl !== ctrl) return;
      state.cnpj = cnpj;
      state.periodo = data?.periodo || periodo;
      state.statusAcerto = data?.status || "Aberto";
      state.totalAcerto = String(data?.total_acerto ?? "0.00");
      state.items = normalizarItensAcerto(data, periodo);
      renderParceiros();
      renderTabela();
    } catch (err) {
      if (err?.name === "AbortError") return;
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="7" class="empty-state">Erro ao carregar estoques: ${escapeHtml(err.message)}</td></tr>`;
      }
      sincronizarEstadoAcerto();
    } finally {
      if (state.abortCtrl === ctrl) setLoading(false);
    }
  }

  async function salvarMovimentacao(ev) {
    ev.preventDefault();
    const form = ev.currentTarget;
    const codigo = (form.elements.sku?.value || "").trim().toUpperCase();
    const qtdInformada = Number(form.elements.quantidade?.value ?? 0);
    const tipo = form.elements.tipo?.value || "ajuste";
    const periodo = state.periodo || periodoAtualMmYyyy();
    const cnpj = cnpjAtivo();

    if (cnpj.length !== 14) {
      alert("Selecione um parceiro com CNPJ válido antes de guardar a contagem.");
      return;
    }

    const itemAtual = state.items.find((i) => i.codigo === codigo);
    let contadoFinal = qtdInformada;
    if (itemAtual) {
      if (tipo === "entrada") contadoFinal = itemAtual.qtd_contada + qtdInformada;
      else if (tipo === "saida") contadoFinal = Math.max(0, itemAtual.qtd_contada - qtdInformada);
    }

    const payload = {
      periodo,
      codigo,
      contado: Math.max(0, Math.round(contadoFinal)),
      cnpj,
    };

    setLoading(true, "A guardar contagem");
    try {
      await chamarApi(`${CONTAGEM_ENDPOINT}?cnpj=${encodeURIComponent(cnpj)}`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      fecharModal();
      await carregarDados();
    } catch (err) {
      alert(`Falha ao guardar contagem: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }

  async function atualizarPrecosDoDia() {
    const periodo = (q('[data-role="filtro-periodo"]')?.value || "").trim() || state.periodo || periodoAtualMmYyyy();
    const cnpj = cnpjAtivo();
    if (cnpj.length !== 14) {
      alert("Selecione um parceiro com CNPJ válido antes de atualizar os preços.");
      return;
    }

    setLoading(true, "A atualizar preços");
    try {
      await chamarApi(`${PRECOS_ENDPOINT}?cnpj=${encodeURIComponent(cnpj)}`, {
        method: "POST",
        body: JSON.stringify({ periodo, cnpj }),
      });
      await carregarDados();
    } catch (err) {
      alert(`Falha ao atualizar preços: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }

  async function fecharAcerto() {
    const periodo = (q('[data-role="filtro-periodo"]')?.value || "").trim() || state.periodo || periodoAtualMmYyyy();
    const cnpj = cnpjAtivo();
    if (cnpj.length !== 14) {
      alert("Selecione um parceiro com CNPJ válido antes de fechar o acerto.");
      return;
    }

    const ok = confirm(
      `Confirmar o fechamento do acerto de ${formatarCnpj(cnpj)} no período ${periodo} e virar o saldo?`
    );
    if (!ok) return;

    const payload = {
      periodo,
      cnpj,
      itens: state.items.map((i) => ({
        codigo: i.codigo,
        qtd_contada: i.qtd_contada,
      })),
    };

    setLoading(true, "A fechar acerto");
    try {
      const resp = await chamarApi(`${FECHAR_ENDPOINT}?cnpj=${encodeURIComponent(cnpj)}`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (resp?.proximo_periodo) {
        state.periodo = resp.proximo_periodo;
        const inputPeriodo = q('[data-role="filtro-periodo"]');
        if (inputPeriodo) inputPeriodo.value = resp.proximo_periodo;
      }
      await carregarDados();
      await carregarParceiros(false);
    } catch (err) {
      alert(`Falha ao fechar acerto: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }

  function mount({ container, cnpj = "", periodo = "" } = {}) {
    unmount();
    state.container = container;
    state.cnpj = somenteDigitos(cnpj);
    if (periodo) state.periodo = periodo;

    const inputCnpj = q('[data-role="filtro-cnpj"]');
    if (inputCnpj && state.cnpj && !inputCnpj.value) {
      inputCnpj.value = state.cnpj;
    }

    const inputPeriodo = q('[data-role="filtro-periodo"]');
    if (inputPeriodo) {
      inputPeriodo.value = state.periodo || periodoAtualMmYyyy();
    }

    bind(q('[data-action="nova-movimentacao"]'), "click", () => abrirModal("", 0, ""));
    bind(q('[data-action="atualizar"]'), "click", carregarDados);
    bind(q('[data-action="buscar-todas-lojas"]'), "click", buscarProdutoTodasLojas);
    bind(q('[data-action="limpar-busca-global"]'), "click", limparBuscaGlobal);
    bind(q('[data-action="recarregar-parceiros"]'), "click", () => carregarParceiros(false));
    bind(q('[data-action="atualizar-precos"]'), "click", atualizarPrecosDoDia);
    bind(q('[data-action="fechar-acerto"]'), "click", fecharAcerto);

    bind(q('[data-role="busca-global-produto"]'), "keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        buscarProdutoTodasLojas();
      }
    });

    bind(q('[data-role="tbody-global"]'), "click", async (ev) => {
      const btn = ev.target.closest("[data-global-cnpj]");
      if (!btn) return;
      const cnpjAlvo = btn.dataset.globalCnpj;
      const skuAlvo = btn.dataset.globalSku || "";
      const contadoAlvo = Number(btn.dataset.globalContado || 0);
      selecionarParceiro(cnpjAlvo, false);
      await carregarDados();
      abrirModal(skuAlvo, contadoAlvo, `Acerto ${state.periodo || periodoAtualMmYyyy()}`);
    });

    bind(inputCnpj, "change", () => {
      state.cnpj = somenteDigitos(inputCnpj.value);
      renderParceiros();
      carregarDados();
    });
    bind(inputPeriodo, "change", carregarDados);
    bind(q('[data-role="busca-parceiro"]'), "input", renderParceiros);
    bind(q('[data-role="busca"]'), "input", renderTabela);
    bind(q('[data-role="filtro-alerta"]'), "change", renderTabela);
    bind(q('[data-role="form"]'), "submit", salvarMovimentacao);

    bind(q('[data-role="lista-parceiros"]'), "click", (ev) => {
      const card = ev.target.closest("[data-selecionar-cnpj]");
      if (!card) return;
      selecionarParceiro(card.dataset.selecionarCnpj, true);
    });

    state.container.querySelectorAll('[data-action="fechar-modal"]').forEach((btn) => {
      bind(btn, "click", fecharModal);
    });

    bind(q('[data-role="tbody"]'), "click", (ev) => {
      const btn = ev.target.closest("[data-mov-sku]");
      if (!btn) return;
      abrirModal(
        btn.dataset.movSku,
        Number(btn.dataset.movContado || 0),
        btn.dataset.movDep || ""
      );
    });

    carregarParceiros(true).then(() => {
      if (cnpjAtivo()) carregarDados();
    });
  }

  function unmount() {
    state.abortCtrl?.abort();
    state.abortCtrl = null;
    state.buscaGlobalCtrl?.abort();
    state.buscaGlobalCtrl = null;
    state.cleanups.forEach((fn) => {
      try { fn(); } catch (_) {}
    });
    state.cleanups = [];
    state.container = null;
  }

  window.DusonoViews = window.DusonoViews || {};
  window.DusonoViews.estoques = { mount, unmount, refresh: carregarDados };
})();