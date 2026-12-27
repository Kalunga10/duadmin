(() => {
  const ENDPOINT = "api/v1/pedidos";
  const PARCEIROS_ENDPOINT = "api/v1/parceiros";
  const LOGO_URL = "imgs/logo_dusono.png";

  const FABRICA_INFO = {
    nome: "Du'sono Colchões e Estofados",
    razaoSocial: "",
    cnpj: "",
    endereco: "",
    cidadeUf: "",
    telefone: "",
  };

  let state = {
    container: null,
    items: [],
    lojas: [],
    patchesRecentes: new Map(),
    lojaSelecionadaChave: null,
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

  function buscarLojaMatch(pedido) {
    const cnpj = soDigitos(cnpjParceiro(pedido));
    if (!cnpj || !state.lojas.length) return null;
    return state.lojas.find((l) => soDigitos(l.cnpj) === cnpj) || null;
  }

  function resolverNomeLoja(pedido) {
    const match = buscarLojaMatch(pedido);
    if (match) {
      return match.nome_fantasia || match.razao_social || match.nome || nomeParceiro(pedido);
    }
    return nomeParceiro(pedido);
  }

  function resolverLocalLoja(pedido) {
    const match = buscarLojaMatch(pedido);
    const lojaObj = match || (pedido?.loja && typeof pedido.loja === "object" ? pedido.loja : null);
    const cidade = lojaObj?.cidade || "";
    const uf = lojaObj?.estado || lojaObj?.uf || "";
    return [cidade, uf].filter(Boolean).join(" - ") || cnpjParceiro(pedido) || "-";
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

  function pedidosFiltradosBase() {
    const termo = (q('[data-role="busca"]')?.value || "").trim().toLowerCase();
    const statusFiltro = normalizarStatus(q('[data-role="filtro-status"]')?.value || "");

    return state.items.filter((p) => {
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
  }

  function renderCardsEWidgets() {
    const grid = q('[data-role="cards-lojas"]');
    const contador = q('[data-role="contador"]');
    const filtrados = pedidosFiltradosBase();

    if (contador) {
      contador.textContent = `${filtrados.length} ${filtrados.length === 1 ? "pedido" : "pedidos"}`;
    }

    const mapa = new Map();
    for (const p of filtrados) {
      const chave = chaveLojaPedido(p);
      const match = buscarLojaMatch(p);
      const atual = mapa.get(chave) || {
        chave,
        idExibicao: match?.id ?? "-",
        nome: resolverNomeLoja(p),
        local: resolverLocalLoja(p),
        pedidos: [],
        unidades: 0,
        total: 0,
        emRota: 0,
        pendentes: 0,
      };
      const st = normalizarStatus(p.status);
      atual.pedidos.push(p);
      atual.unidades += itensPedido(p).reduce(
        (acc, it) => acc + Number(it.quantidade ?? it.qtd ?? 0),
        0
      );
      atual.total += valorPedido(p);
      if (st === "em_rota") atual.emRota += 1;
      if (["criado", "em_analise", "aprovado", "em_producao"].includes(st)) {
        atual.pendentes += 1;
      }
      mapa.set(chave, atual);
    }

    const lojasCards = Array.from(mapa.values()).sort((a, b) => b.total - a.total);
    const totalValor = filtrados.reduce((acc, p) => acc + valorPedido(p), 0);
    const totalRota = filtrados.filter((p) => {
      const st = normalizarStatus(p.status);
      return st === "em_rota" || ["criado", "em_analise", "aprovado", "em_producao"].includes(st);
    }).length;

    const kpiTotal = q('[data-role="kpi-total"]');
    const kpiLojas = q('[data-role="kpi-lojas"]');
    const kpiRota = q('[data-role="kpi-rota"]');
    if (kpiTotal) kpiTotal.textContent = Dusono.formatMoney(totalValor);
    if (kpiLojas) kpiLojas.textContent = `${lojasCards.length} loja(s)`;
    if (kpiRota) kpiRota.textContent = `${totalRota} pedido(s)`;

    if (!grid) return;
    if (!lojasCards.length) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">Nenhum pedido encontrado para o filtro atual.</div>`;
      return;
    }

    grid.innerHTML = lojasCards
      .map((c) => {
        const temRota = c.emRota > 0;
        const borda = temRota ? "#93C5FD" : "#86EFAC";
        const fundo = temRota ? "#EFF6FF" : "#F0FDF4";
        const pillBg = temRota ? "#DBEAFE" : "#DCFCE7";
        const pillFg = temRota ? "#1E40AF" : "#166534";
        const pillTxt = temRota ? `${c.emRota} EM ROTA` : `${c.pedidos.length} PEDIDO(S)`;
        const btnBg = temRota ? "#1B2380" : "#15803D";

        return `
          <div style="border:1.5px solid ${borda}; background:${fundo}; border-radius:12px; padding:16px; display:flex; flex-direction:column; justify-content:space-between; gap:12px;">
            <div>
              <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:8px;">
                <span style="font-size:11px; font-weight:700; padding:3px 9px; border-radius:999px; background:${pillBg}; color:${pillFg};">
                  ${Dusono.escapeHtml(pillTxt)}
                </span>
                <span style="font-size:12px; font-weight:600; color:#64748B;">#${Dusono.escapeHtml(c.idExibicao)}</span>
              </div>
              <div style="font-size:16px; font-weight:700; color:#0F172A;">${Dusono.escapeHtml(c.nome)}</div>
              <div style="font-size:12px; color:#64748B; margin-top:2px;">${Dusono.escapeHtml(c.local)}</div>
              <div style="font-size:21px; font-weight:800; color:#0F172A; margin-top:10px;">
                ${Dusono.escapeHtml(Dusono.formatMoney(c.total))}
              </div>
              <div style="font-size:12px; color:#475569; margin-top:2px;">
                ${c.pedidos.length} pedido(s) · ${c.unidades} un.
              </div>
            </div>
            <button
              type="button"
              class="btn btn-primary"
              data-abrir-loja="${Dusono.escapeHtml(c.chave)}"
              style="width:100%; background:${btnBg}; border-color:${btnBg};"
            >
              Ver pedidos (${c.pedidos.length})
            </button>
          </div>
        `;
      })
      .join("");

    if (state.lojaSelecionadaChave) {
      renderModalLoja(state.lojaSelecionadaChave, filtrados);
    }
  }

  function renderModalLoja(chave, listaBase = null) {
    const modal = q('[data-role="modal-loja"]');
    const titulo = q('[data-role="modal-loja-titulo"]');
    const subtitulo = q('[data-role="modal-loja-subtitulo"]');
    const tbody = q('[data-role="modal-loja-tbody"]');
    if (!modal || !tbody) return;

    const base = listaBase || pedidosFiltradosBase();
    const pedidosLoja = base.filter((p) => chaveLojaPedido(p) === chave);
    const primeiro = pedidosLoja[0] || state.items.find((p) => chaveLojaPedido(p) === chave);

    const nome = primeiro ? resolverNomeLoja(primeiro) : "Loja";
    const total = pedidosLoja.reduce((acc, p) => acc + valorPedido(p), 0);

    if (titulo) titulo.textContent = `Pedidos — ${nome}`;
    if (subtitulo) {
      subtitulo.textContent = `${pedidosLoja.length} pedido(s) · Total congelado: ${Dusono.formatMoney(total)}`;
    }

    if (!pedidosLoja.length) {
      tbody.innerHTML = `<tr><td colspan="6" class="empty-state">Nenhum pedido para esta loja no filtro atual.</td></tr>`;
    } else {
      tbody.innerHTML = pedidosLoja
        .map((p) => {
          const id = p.id ?? p.numero ?? "";
          const numero = p.numero || p.id || "-";
          const itens = itensPedido(p);
          const unidades = itens.reduce((acc, it) => acc + Number(it.quantidade ?? it.qtd ?? 0), 0);
          const resumoItens = itens.length
            ? `${itens.length} item(ns) · ${unidades} un.`
            : (p.qtd_itens ?? p.quantidade_itens ?? "-");
          const st = normalizarStatus(p.status);
          const badgeClass =
            st === "cancelado"
              ? "badge-danger"
              : (st === "entregue" || st === "aprovado" || st === "faturado" ? "badge-success" : "");

          return `
            <tr>
              <td><b>#${Dusono.escapeHtml(numero)}</b></td>
              <td>${Dusono.escapeHtml(formatarDataHora(p))}</td>
              <td>${Dusono.escapeHtml(resumoItens)}</td>
              <td><b>${Dusono.escapeHtml(Dusono.formatMoney(valorPedido(p)))}</b></td>
              <td><span class="badge ${badgeClass}">${Dusono.escapeHtml(rotuloStatus(st))}</span></td>
              <td>
                <button type="button" class="btn btn-outline" data-ver="${Dusono.escapeHtml(id)}">Detalhes</button>
              </td>
            </tr>
          `;
        })
        .join("");
    }

    modal.style.display = "flex";
  }

  function abrirModalLoja(chave) {
    state.lojaSelecionadaChave = chave;
    renderModalLoja(chave);
  }

  function fecharModalLoja() {
    const modal = q('[data-role="modal-loja"]');
    if (modal) modal.style.display = "none";
    state.lojaSelecionadaChave = null;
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

  function atualizarCampoNfeStatus() {
    const selStatus = q('[data-role="modal-status"]');
    const boxCampo = q('[data-role="modal-nfe-campo"]');
    const inputNfe = q('[data-role="modal-nfe-input"]');
    if (!selStatus || !boxCampo) return;

    const precisaNota = ["faturado", "em_rota"].includes(normalizarStatus(selStatus.value));
    boxCampo.style.display = precisaNota ? "flex" : "none";

    if (precisaNota && inputNfe && !inputNfe.value.trim()) {
      inputNfe.value = normalizarChaveNfe(state.pedidoAtual?.chave_nf);
    }
  }

  function abrirModal(pedido) {
    const modal = q('[data-role="modal"]');
    const titulo = q('[data-role="modal-titulo"]');
    const resumo = q('[data-role="modal-resumo"]');
    const itensBody = q('[data-role="modal-itens"]');
    const selStatus = q('[data-role="modal-status"]');
    const inputNfe = q('[data-role="modal-nfe-input"]');
    const inputObs = q('[data-role="modal-obs-input"]');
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
    if (inputNfe) {
      inputNfe.value = normalizarChaveNfe(pedido.chave_nf);
    }
    if (inputObs) {
      inputObs.value = obs;
    }
    atualizarCampoNfeStatus();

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

  function imprimirPedido() {
    const pedido = state.pedidoAtual;
    if (!pedido) return;

    const numero = pedido.numero || pedido.id || "-";
    const st = normalizarStatus(pedido.status);
    const dataHora = formatarDataHora(pedido);
    const lojaNome = resolverNomeLoja(pedido);
    const lojaLocal = resolverLocalLoja(pedido);
    const cnpj = cnpjParceiro(pedido);
    const obs = obsPedido(pedido);
    const chaveNfe = normalizarChaveNfe(pedido.chave_nf);
    const itens = itensPedido(pedido);
    const totalUnidades = itens.reduce((acc, it) => acc + Number(it.quantidade ?? it.qtd ?? 0), 0);
    const totalValor = valorPedido(pedido);

    const linhasFabrica = [
      FABRICA_INFO.razaoSocial,
      FABRICA_INFO.cnpj ? `CNPJ: ${FABRICA_INFO.cnpj}` : "",
      [FABRICA_INFO.endereco, FABRICA_INFO.cidadeUf].filter(Boolean).join(" — "),
      FABRICA_INFO.telefone ? `Tel.: ${FABRICA_INFO.telefone}` : "",
    ]
      .filter(Boolean)
      .map((linha) => `<div>${Dusono.escapeHtml(linha)}</div>`)
      .join("");

    const linhasItens = itens.length
      ? itens
          .map((it) => {
            const codigo = it.codigo || it.sku || "-";
            const nomeProd =
              it.descricao ||
              it.produto_nome ||
              (typeof it.produto === "object" ? it.produto?.nome : it.produto) ||
              it.nome ||
              "-";
            const qtd = Number(it.quantidade ?? it.qtd ?? 0);
            const unit = Number(
              it.preco_congelado ?? it.preco_unitario ?? it.valor_unitario ?? it.preco ?? 0
            );
            const sub = Number(it.subtotal ?? qtd * unit);
            return `
              <tr>
                <td>${Dusono.escapeHtml(codigo)}</td>
                <td>${Dusono.escapeHtml(nomeProd)}</td>
                <td class="num center">${Dusono.escapeHtml(qtd)}</td>
                <td class="num">${Dusono.escapeHtml(Dusono.formatMoney(unit))}</td>
                <td class="num"><strong>${Dusono.escapeHtml(Dusono.formatMoney(sub))}</strong></td>
              </tr>
            `;
          })
          .join("")
      : `<tr><td colspan="5" style="text-align:center;color:#64748B;padding:16px;">Sem itens detalhados neste retorno.</td></tr>`;

    const logoAbsoluta = new URL(LOGO_URL, window.location.href).href;

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Pedido #${Dusono.escapeHtml(numero)} — ${Dusono.escapeHtml(FABRICA_INFO.nome)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: "Segoe UI", Arial, sans-serif;
      color: #0F172A;
      margin: 0;
      padding: 24px;
      background: #FFFFFF;
      font-size: 13px;
    }
    .doc { max-width: 820px; margin: 0 auto; }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 20px;
      padding-bottom: 16px;
      border-bottom: 2px solid #1B2380;
      margin-bottom: 18px;
    }
    .brand { display: flex; align-items: center; gap: 14px; }
    .brand img { max-height: 54px; width: auto; object-fit: contain; }
    .fabrica-nome { font-size: 18px; font-weight: 800; color: #1B2380; }
    .fabrica-dados { font-size: 11px; color: #475569; margin-top: 3px; line-height: 1.4; }
    .pedido-badge { text-align: right; }
    .pedido-badge .num { font-size: 18px; font-weight: 800; color: #0F172A; }
    .pedido-badge .status {
      display: inline-block;
      margin-top: 4px;
      padding: 3px 10px;
      border-radius: 999px;
      background: #E8EAF6;
      color: #1B2380;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
    }
    .pedido-badge .data { font-size: 11px; color: #64748B; margin-top: 4px; }
    .info-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      padding: 12px 14px;
      border: 1px solid #CBD5E1;
      border-radius: 8px;
      background: #F8FAFC;
      margin-bottom: 16px;
    }
    .info-label { font-size: 10px; font-weight: 700; text-transform: uppercase; color: #64748B; }
    .info-value { font-size: 13px; font-weight: 600; color: #0F172A; margin-top: 2px; }
    .nfe-box {
      padding: 8px 12px;
      border: 1px dashed #94A3B8;
      border-radius: 6px;
      background: #F8FAFC;
      font-size: 12px;
      margin-bottom: 16px;
    }
    table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
    th {
      background: #E8EAF6;
      color: #1B2380;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: .03em;
      text-align: left;
      padding: 8px 10px;
      border-bottom: 1px solid #CBD5E1;
    }
    td { padding: 8px 10px; border-bottom: 1px solid #E2E8F0; vertical-align: top; }
    .num { text-align: right; white-space: nowrap; }
    .center { text-align: center; }
    .totais {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 12px 14px;
      border-radius: 8px;
      background: #EFF6FF;
      border: 1px solid #BFDBFE;
      margin-bottom: 16px;
    }
    .totais .resumo { font-size: 12px; color: #334155; }
    .totais .valor { font-size: 20px; font-weight: 800; color: #1B2380; }
    .obs {
      padding: 10px 12px;
      border: 1px solid #E2E8F0;
      border-radius: 6px;
      margin-bottom: 24px;
      font-size: 12px;
      color: #334155;
    }
    .assinaturas {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 32px;
      margin-top: 38px;
    }
    .assinatura-linha {
      border-top: 1px solid #64748B;
      padding-top: 6px;
      text-align: center;
      font-size: 11px;
      color: #475569;
    }
    @media print {
      body { padding: 0; }
      @page { size: A4; margin: 14mm; }
    }
  </style>
</head>
<body>
  <div class="doc">
    <div class="header">
      <div class="brand">
        <img src="${Dusono.escapeHtml(logoAbsoluta)}" alt="Du'sono" onerror="this.style.display='none'" />
        <div>
          <div class="fabrica-nome">${Dusono.escapeHtml(FABRICA_INFO.nome)}</div>
          ${linhasFabrica ? `<div class="fabrica-dados">${linhasFabrica}</div>` : ""}
        </div>
      </div>
      <div class="pedido-badge">
        <div class="num">Pedido #${Dusono.escapeHtml(numero)}</div>
        <div class="status">${Dusono.escapeHtml(rotuloStatus(st))}</div>
        <div class="data">${Dusono.escapeHtml(dataHora)}</div>
      </div>
    </div>

    <div class="info-grid">
      <div>
        <div class="info-label">Loja / Parceiro</div>
        <div class="info-value">${Dusono.escapeHtml(lojaNome)}</div>
      </div>
      <div>
        <div class="info-label">CNPJ</div>
        <div class="info-value">${Dusono.escapeHtml(cnpj || "-")}</div>
      </div>
      <div>
        <div class="info-label">Cidade / UF</div>
        <div class="info-value">${Dusono.escapeHtml(lojaLocal || "-")}</div>
      </div>
      <div>
        <div class="info-label">Emissão da Impressão</div>
        <div class="info-value">${Dusono.escapeHtml(new Date().toLocaleString("pt-BR"))}</div>
      </div>
    </div>

    ${
      chaveNfe
        ? `<div class="nfe-box"><strong>NF-e:</strong> <span style="font-family:Consolas,monospace;">${Dusono.escapeHtml(formatarChaveNfe(chaveNfe))}</span></div>`
        : ""
    }

    <table>
      <thead>
        <tr>
          <th style="width:90px;">Código</th>
          <th>Produto</th>
          <th class="num center" style="width:60px;">Qtd</th>
          <th class="num" style="width:120px;">Preço Congelado</th>
          <th class="num" style="width:120px;">Subtotal</th>
        </tr>
      </thead>
      <tbody>${linhasItens}</tbody>
    </table>

    <div class="totais">
      <div class="resumo"><strong>Itens:</strong> ${itens.length} &nbsp;•&nbsp; <strong>Unidades:</strong> ${totalUnidades}</div>
      <div class="valor">Total: ${Dusono.escapeHtml(Dusono.formatMoney(totalValor))}</div>
    </div>

    ${obs ? `<div class="obs"><strong>Observações:</strong> ${Dusono.escapeHtml(obs)}</div>` : ""}

    <div class="assinaturas">
      <div class="assinatura-linha">Conferência / Expedição (Fábrica)</div>
      <div class="assinatura-linha">Recebimento (Loja / Parceiro)</div>
    </div>
  </div>

  <script>
    window.addEventListener("load", () => {
      setTimeout(() => { window.print(); }, 200);
    });
  </script>
</body>
</html>`;

    const win = window.open("", "_blank", "width=900,height=720");
    if (!win) {
      alert("Permita pop-ups para imprimir o pedido.");
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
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

  function aplicarAtualizacaoLocal(id, patch) {
    const chave = String(id);
    const anterior = state.patchesRecentes.get(chave)?.patch || {};
    const combinado = { ...anterior, ...patch };
    state.patchesRecentes.set(chave, {
      patch: combinado,
      expiraEm: Date.now() + 15000,
    });

    state.items = state.items.map((p) => {
      const pid = String(p.id ?? p.numero);
      if (pid !== chave) return p;
      return { ...p, ...combinado };
    });
  }

  async function confirmarEntrega() {
    const pedido = state.pedidoAtual;
    if (!pedido) return;

    const id = pedido.id ?? pedido.numero;
    if (!id) return;

    if (!confirm(`Confirma o recebimento do pedido ${pedido.numero || id}?`)) {
      return;
    }

    const chaveLojaAberta = state.lojaSelecionadaChave;

    Dusono.setLoading(true, "Confirmando entrega");
    try {
      const resp = await Dusono.apiFetch(`${ENDPOINT}/${encodeURIComponent(id)}/confirmar-entrega/`, {
        method: "POST",
        body: {},
      });
      const filtro = q('[data-role="filtro-status"]');
      if (filtro && filtro.value && normalizarStatus(filtro.value) !== "entregue") {
        filtro.value = "";
      }
      aplicarAtualizacaoLocal(id, {
        _snapshot: pedido,
        ...(resp && typeof resp === "object" ? resp : { status: "entregue" }),
      });
      fecharModal();
      await carregarDados();
      if (chaveLojaAberta) {
        abrirModalLoja(chaveLojaAberta);
      }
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
    const encodedId = encodeURIComponent(id);
    const precisaNota = ["faturado", "em_rota"].includes(normalizarStatus(status));
    const chaveNfe = normalizarChaveNfe(q('[data-role="modal-nfe-input"]')?.value);
    const obsTexto = String(q('[data-role="modal-obs-input"]')?.value ?? "").trim();

    if (precisaNota && !chaveNfe) {
      alert("Informe o número ou chave da NF-e para marcar como Faturado ou Em rota.");
      q('[data-role="modal-nfe-input"]')?.focus();
      return;
    }

    const payload = { status };
    if (precisaNota) {
      payload.chave_nf = chaveNfe;
    }
    if (obsTexto !== obsPedido(pedido)) {
      payload.obs = obsTexto;
    }

    const chaveLojaAberta = state.lojaSelecionadaChave;

    Dusono.setLoading(true, "Atualizando pedido");
    try {
      const resp = await Dusono.apiFetch(`${ENDPOINT}/${encodedId}/`, {
        method: "PATCH",
        body: payload,
      });

      const filtro = q('[data-role="filtro-status"]');
      if (filtro && filtro.value && normalizarStatus(filtro.value) !== normalizarStatus(status)) {
        filtro.value = "";
      }

      aplicarAtualizacaoLocal(id, {
        _snapshot: pedido,
        ...(resp && typeof resp === "object" ? { ...payload, ...resp } : payload),
      });

      fecharModal();
      await carregarDados();
      if (chaveLojaAberta) {
        abrirModalLoja(chaveLojaAberta);
      }
    } catch (err) {
      alert(`Falha ao atualizar status: ${err.message}`);
    } finally {
      Dusono.setLoading(false);
    }
  }

  async function carregarDados() {
    state.abortCtrl?.abort();
    state.abortCtrl = new AbortController();
    const grid = q('[data-role="cards-lojas"]');

    Dusono.setLoading(true, "Carregando pedidos");
    try {
      const [pedidosRes, parceirosRes] = await Promise.allSettled([
        Dusono.apiFetch(`${ENDPOINT}/`, { signal: state.abortCtrl.signal }),
        Dusono.apiFetch(PARCEIROS_ENDPOINT, { signal: state.abortCtrl.signal }),
      ]);

      if (pedidosRes.status === "rejected") {
        throw pedidosRes.reason;
      }

      const agora = Date.now();
      const listaServidor = normalizarLista(pedidosRes.value);

      state.items = listaServidor.map((p) => {
        const pid = String(p.id ?? p.numero);
        const rec = state.patchesRecentes.get(pid);
        if (!rec || rec.expiraEm < agora) return p;

        const { _snapshot, ...patchLimpo } = rec.patch || {};
        const merged = { ...p, ...patchLimpo };
        const statusOk =
          !patchLimpo.status ||
          normalizarStatus(p.status) === normalizarStatus(patchLimpo.status);
        const obsOk =
          patchLimpo.obs === undefined ||
          obsPedido(p) === String(patchLimpo.obs).trim();
        if (statusOk && obsOk) {
          state.patchesRecentes.delete(pid);
        }
        return merged;
      });

      for (const [pid, rec] of state.patchesRecentes.entries()) {
        if (rec.expiraEm < agora) {
          state.patchesRecentes.delete(pid);
          continue;
        }
        const existe = state.items.some((p) => String(p.id ?? p.numero) === pid);
        if (!existe && rec.patch?._snapshot) {
          const { _snapshot, ...patchLimpo } = rec.patch;
          state.items.unshift({ ..._snapshot, ...patchLimpo });
        }
      }

      state.lojas =
        parceirosRes.status === "fulfilled"
          ? normalizarLista(parceirosRes.value)
          : [];

      renderCardsEWidgets();
    } catch (err) {
      if (err?.name === "AbortError") return;
      if (grid) {
        grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">Erro ao carregar pedidos: ${Dusono.escapeHtml(err.message)}</div>`;
      }
    } finally {
      Dusono.setLoading(false);
    }
  }

  function mount({ container }) {
    unmount();
    state.container = container;
    state.lojaSelecionadaChave = null;

    bind(q('[data-action="atualizar"]'), "click", carregarDados);
    bind(q('[data-action="salvar-status"]'), "click", salvarStatus);
    bind(q('[data-action="imprimir-pedido"]'), "click", imprimirPedido);
    bind(q('[data-action="confirmar-entrega"]'), "click", confirmarEntrega);
    bind(q('[data-action="copiar-nfe"]'), "click", copiarChaveNfe);
    bind(q('[data-role="busca"]'), "input", renderCardsEWidgets);
    bind(q('[data-role="filtro-status"]'), "change", renderCardsEWidgets);
    bind(q('[data-role="modal-status"]'), "change", atualizarCampoNfeStatus);

    bind(q('[data-role="cards-lojas"]'), "click", (ev) => {
      const btn = ev.target.closest("[data-abrir-loja]");
      if (!btn) return;
      abrirModalLoja(btn.dataset.abrirLoja);
    });

    const modalLoja = q('[data-role="modal-loja"]');
    if (modalLoja) {
      bind(modalLoja, "click", (ev) => {
        if (ev.target === modalLoja) fecharModalLoja();
      });
    }
    bind(q('[data-action="fechar-modal-loja"]'), "click", fecharModalLoja);

    bind(q('[data-role="modal-loja-tbody"]'), "click", (ev) => {
      const btn = ev.target.closest("[data-ver]");
      if (!btn) return;
      const pedido = state.items.find(
        (p) => String(p.id ?? p.numero) === String(btn.dataset.ver)
      );
      if (pedido) abrirModal(pedido);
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
    state.lojaSelecionadaChave = null;
  }

  window.DusonoViews = window.DusonoViews || {};
  window.DusonoViews.pedidos = { mount, unmount, refresh: carregarDados };
})();