(() => {
  const ENDPOINT_PRODUTOS = "api/v1/produtos";
  const ENDPOINT_TIPOS = "api/v1/produtos/tipos";
  const POR_PAGINA = 20;

  let state = {
    container: null,
    items: [],
    tipos: [],
    pagina: 1,
    imagemDataUrl: "",
    abortCtrl: null,
    cleanups: [],
  };

  const q = (sel) => state.container?.querySelector(sel);

  function bind(el, evt, fn) {
    if (!el) return;
    el.addEventListener(evt, fn);
    state.cleanups.push(() => el.removeEventListener(evt, fn));
  }

  function normalizarLista(data, chaveAlternativa) {
    if (Array.isArray(data)) return data;
    if (Array.isArray(data?.produtos)) return data.produtos;
    if (chaveAlternativa && Array.isArray(data?.[chaveAlternativa])) return data[chaveAlternativa];
    if (Array.isArray(data?.items)) return data.items;
    return [];
  }

  function normCat(v) {
    const s = String(v || "PRATA").trim().toUpperCase();
    if (s === "BROZE" || s === "BRONZE") return "BRONZE";
    return ["OURO", "PRATA"].includes(s) ? s : "PRATA";
  }

  function isAtivo(p) {
    if (typeof p?.ativo === "boolean") return p.ativo;
    if (typeof p?.status === "string") return p.status.trim().toLowerCase() === "ativo";
    return true;
  }

  function resolverImagemUrl(p) {
    const raw = String(p?.imagem_url || p?.imagem || "").trim();
    if (!raw) return "imgs/logo_dusono.png";
    if (/^(https?:\/\/|data:image\/)/i.test(raw)) return raw;

    let base = "";
    try {
      base = JSON.parse(sessionStorage.getItem("dusono_session") || "{}")?.base_url || "";
    } catch (_) {}
    base = base || localStorage.getItem("dusono_api_base") || "";

    return base ? `${base.replace(/\/+$/, "")}/${raw.replace(/^\/+/, "")}` : raw;
  }

  function getEstoqueInfo(p) {
    const raw = p?.estoque ?? p?.estoque_qtd ?? p?.quantidade ?? p?.qtd ?? p?.saldo ?? p?.estoque_atual;
    const num = Number(raw);
    if (Number.isFinite(num)) {
      return num > 0
        ? { qtd: num, texto: `Estoque: ${num}`, ok: true }
        : { qtd: 0, texto: "Sem estoque", ok: false };
    }
    if (typeof raw === "string" && raw.trim()) {
      return { qtd: 0, texto: raw.trim(), ok: true };
    }
    return { qtd: 0, texto: "Sob consulta", ok: true };
  }

  function getFiltrados() {
    const termo = (q('[data-role="busca"]')?.value || "").trim().toLowerCase();
    const tipo = (q('[data-role="filtro-tipo"]')?.value || "").trim().toLowerCase();
    const cat = (q('[data-role="filtro-categoria"]')?.value || "").trim().toUpperCase();
    const st = (q('[data-role="filtro-status"]')?.value || "").trim().toLowerCase();

    return state.items.filter((p) => {
      const ativo = isAtivo(p);
      if (st && (ativo ? "ativo" : "inativo") !== st) return false;
      if (cat && normCat(p.categoria) !== cat) return false;
      const pTipo = String(p.tipo || p.tipo_nome || "").trim().toLowerCase();
      if (tipo && pTipo !== tipo) return false;
      if (!termo) return true;
      return [p.id, p.codigo, p.sku, p.nome, p.descricao, p.tipo, p.tipo_nome, p.categoria]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(termo);
    });
  }

  function repopularTipos() {
    const nomes = [...new Set([
      ...state.tipos.map((t) => String(t.nome || t.tipo || "").trim()).filter(Boolean),
      ...state.items.map((p) => String(p.tipo || p.tipo_nome || "").trim()).filter(Boolean),
    ])].sort((a, b) => a.localeCompare(b, "pt-BR"));

    const filtro = q('[data-role="filtro-tipo"]');
    const formSel = q('[data-role="form-produto"]')?.elements?.tipo;
    const atualFiltro = filtro?.value || "";
    const atualForm = formSel?.value || "";

    if (filtro) {
      filtro.innerHTML = `<option value="">Todos os tipos</option>` +
        nomes.map((n) => `<option value="${Dusono.escapeHtml(n)}">${Dusono.escapeHtml(n)}</option>`).join("");
      filtro.value = atualFiltro;
    }
    if (formSel) {
      formSel.innerHTML = `<option value="">Sem tipo</option>` +
        nomes.map((n) => `<option value="${Dusono.escapeHtml(n)}">${Dusono.escapeHtml(n)}</option>`).join("");
      formSel.value = atualForm;
    }
  }

  function renderCards() {
    const grid = q('[data-role="cards-grid"]');
    const contador = q('[data-role="contador"]');
    const pagInfo = q('[data-role="pag-info"]');
    if (!grid) return;

    const filtrados = getFiltrados();
    const totalPag = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
    state.pagina = Math.min(Math.max(1, state.pagina), totalPag);
    const slice = filtrados.slice((state.pagina - 1) * POR_PAGINA, state.pagina * POR_PAGINA);

    if (contador) contador.textContent = `${filtrados.length} produto(s)`;
    if (pagInfo) pagInfo.textContent = `Página ${state.pagina} de ${totalPag}`;
    if (q('[data-action="pag-prev"]')) q('[data-action="pag-prev"]').disabled = state.pagina <= 1;
    if (q('[data-action="pag-next"]')) q('[data-action="pag-next"]').disabled = state.pagina >= totalPag;

    if (!slice.length) {
      grid.innerHTML = `<div class="produtos-empty">Nenhum produto encontrado.</div>`;
      return;
    }

    grid.innerHTML = slice.map((p) => {
      const id = p.id ?? p.codigo ?? p.sku ?? "";
      const cod = p.codigo || p.sku || id || "-";
      const nome = p.nome || p.descricao || "Produto";
      const tipo = String(p.tipo || p.tipo_nome || "").trim();
      const cat = normCat(p.categoria);
      const ativo = isAtivo(p);
      const estoque = getEstoqueInfo(p);
      const preco = p.preco_unitario ?? p.preco ?? p.valor ?? 0;
      const img = resolverImagemUrl(p);

      return `
        <article class="produto-card" data-id="${Dusono.escapeHtml(id)}">
          <div class="produto-card-top">
            <span>${Dusono.escapeHtml(cod)}</span>
            <span class="badge ${ativo ? "badge-success" : "badge-danger"}">${ativo ? "ATIVO" : "INATIVO"}</span>
          </div>
          <img class="produto-card-thumb" src="${Dusono.escapeHtml(img)}" alt="${Dusono.escapeHtml(nome)}"
               onerror="this.onerror=null;this.src='imgs/logo_dusono.png';" />
          <div class="produto-card-preco">${Dusono.escapeHtml(Dusono.formatMoney(preco))}</div>
          <div class="produto-card-nome">${Dusono.escapeHtml(nome)}</div>
          <div class="produto-card-foot">
            <span style="color:${estoque.ok ? "#15803D" : "#B91C1C"};font-weight:700;">${Dusono.escapeHtml(estoque.texto)}</span>
            <span style="color:var(--text-muted);">${Dusono.escapeHtml(tipo ? `${tipo} • ${cat}` : cat)}</span>
          </div>
        </article>
      `;
    }).join("");
  }

  function renderTipos() {
    const tbody = q('[data-role="tbody-tipos"]');
    if (!tbody) return;
    if (!state.tipos.length) {
      tbody.innerHTML = `<tr><td colspan="4" class="empty-state">Nenhum tipo cadastrado.</td></tr>`;
      return;
    }
    tbody.innerHTML = state.tipos.map((t, i) => {
      const id = t.id ?? i + 1;
      const nome = t.nome || t.tipo || "-";
      const ativo = t.ativo !== false;
      return `
        <tr>
          <td>${Dusono.escapeHtml(id)}</td>
          <td>${Dusono.escapeHtml(nome)}</td>
          <td>${ativo ? "Ativo" : "Inativo"}</td>
          <td><button type="button" class="btn btn-outline" data-del-tipo="${Dusono.escapeHtml(id)}">Deletar</button></td>
        </tr>
      `;
    }).join("");
  }

  function imprimirPdf() {
    const lista = getFiltrados().length ? getFiltrados() : state.items;
    if (!lista.length) {
      alert("Não há produtos para imprimir.");
      return;
    }

    const estiloCategoria = {
      OURO:   { bg: "#FEF08A", border: "#CA8A04", text: "#713F12" },
      PRATA:  { bg: "#E2E8F0", border: "#64748B", text: "#1E293B" },
      BRONZE: { bg: "#EED2B8", border: "#B45309", text: "#451A03" },
    };

    const mapaTipos = new Map();
    for (const p of lista) {
      const tipoNome = String(p.tipo || p.tipo_nome || "").trim().toUpperCase() || "SEM TIPO";
      if (!mapaTipos.has(tipoNome)) mapaTipos.set(tipoNome, []);
      mapaTipos.get(tipoNome).push(p);
    }

    const tiposOrdenados = [...mapaTipos.keys()].sort((a, b) => a.localeCompare(b, "pt-BR"));
    const agora = new Date();
    const dataImpressao = agora.toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

    const grupos = tiposOrdenados.map((tipoNome) => {
      const itens = mapaTipos.get(tipoNome) || [];
      const linhas = itens.map((p) => {
        const cat = normCat(p.categoria);
        const paleta = estiloCategoria[cat] || estiloCategoria.PRATA;
        const precoBase = Number(p.preco_unitario ?? p.preco ?? p.valor ?? 0);
        const concessao = precoBase * 1.5;
        const nomeProd = p.nome || p.descricao || "-";
        const descricao = p.descricao || p.detalhes || p.observacoes || "-";

        return `
          <tr style="background:${paleta.bg};color:${paleta.text};">
            <td style="border:1px solid #CBD5E1;padding:6px;">${Dusono.escapeHtml(p.codigo || p.sku || "-")}</td>
            <td style="border:1px solid #CBD5E1;padding:6px;">${Dusono.escapeHtml(nomeProd)}</td>
            <td style="border:1px solid #CBD5E1;padding:6px;text-align:center;font-weight:700;">${Dusono.escapeHtml(cat)}</td>
            <td style="border:1px solid #CBD5E1;padding:6px;">${Dusono.escapeHtml(descricao)}</td>
            <td style="border:1px solid #CBD5E1;padding:6px;text-align:right;">${Dusono.escapeHtml(Dusono.formatMoney(precoBase))}</td>
            <td style="border:1px solid #CBD5E1;padding:6px;text-align:right;font-weight:700;">${Dusono.escapeHtml(Dusono.formatMoney(concessao))}</td>
          </tr>
        `;
      }).join("");

      return `
        <h3 style="margin:16px 0 6px;padding:6px 10px;background:#E8EAF6;color:#1B2380;border-left:4px solid #1B2380;">
          ${Dusono.escapeHtml(tipoNome)} (${itens.length})
        </h3>
        <table style="width:100%;border-collapse:collapse;font-size:11.5px;">
          <thead>
            <tr style="background:#F8FAFC;color:#1E293B;">
              <th style="border:1px solid #CBD5E1;padding:6px;text-align:left;width:9%;">SKU</th>
              <th style="border:1px solid #CBD5E1;padding:6px;text-align:left;width:22%;">Produto</th>
              <th style="border:1px solid #CBD5E1;padding:6px;text-align:center;width:11%;">Categoria</th>
              <th style="border:1px solid #CBD5E1;padding:6px;text-align:left;width:34%;">Descrição</th>
              <th style="border:1px solid #CBD5E1;padding:6px;text-align:right;width:12%;">Preço</th>
              <th style="border:1px solid #CBD5E1;padding:6px;text-align:right;width:12%;">Concessão</th>
            </tr>
          </thead>
          <tbody>${linhas}</tbody>
        </table>
      `;
    }).join("");

    const win = window.open("", "_blank", "width=980,height=720");
    if (!win) {
      alert("Permita pop-ups para gerar a impressão em PDF.");
      return;
    }

    const logoUrl = new URL("imgs/logo_dusono.png", location.href).href;
    win.document.write(`
      <html>
        <head>
          <title>Relatório de Produtos — Du'sono</title>
          <style>
            @page { size: A4 landscape; margin: 12mm; }
            body {
              font-family: Arial, sans-serif;
              padding: 12px;
              color: #1E293B;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            .report-header {
              display: flex;
              justify-content: space-between;
              align-items: center;
              border-bottom: 2px solid #1B2380;
              padding-bottom: 10px;
              margin-bottom: 12px;
            }
            .report-meta { text-align: right; font-size: 12px; line-height: 1.45; }
            .report-footer {
              margin-top: 16px;
              padding-top: 8px;
              border-top: 1px solid #CBD5E1;
              display: flex;
              justify-content: space-between;
              font-size: 11px;
              color: #64748B;
            }
            @media print { .noprint { display: none; } }
          </style>
        </head>
        <body>
          <div class="report-header">
            <img src="${logoUrl}" height="52" onerror="this.style.display='none'" />
            <div class="report-meta">
              <strong>Du'sono Colchões e Estofados</strong><br/>
              <span>Relatório de Produtos</span><br/>
              <small>Emitido em: ${Dusono.escapeHtml(dataImpressao)} • Concessão = Preço × 1,5</small>
            </div>
          </div>
          ${grupos}
          <div class="report-footer">
            <span>Total de itens: ${lista.length}</span>
            <span>Impresso em ${Dusono.escapeHtml(dataImpressao)}</span>
          </div>
          <script>window.onload = () => setTimeout(() => window.print(), 150);</script>
        </body>
      </html>
    `);
    win.document.close();
  }

  function abrirModalProduto(p = null) {
    const modal = q('[data-role="modal-produto"]');
    const form = q('[data-role="form-produto"]');
    if (!modal || !form) return;

    form.reset();
    repopularTipos();
    state.imagemDataUrl = "";

    const f = form.elements;
    f.id.value = p?.id ?? "";
    f.codigo.value = p?.codigo || p?.sku || "";
    f.nome.value = p?.nome || p?.descricao || "";
    f.tipo.value = p?.tipo || p?.tipo_nome || "";
    f.categoria.value = normCat(p?.categoria);
    f.preco.value = p?.preco_unitario ?? p?.preco ?? p?.valor ?? "";
    f.estoque.value = getEstoqueInfo(p).qtd;
    f.ativo.checked = isAtivo(p);
    f.descricao.value = p?.descricao || "";

    q('[data-role="preview-img"]').src = resolverImagemUrl(p);
    q('[data-role="arquivo-nome"]').textContent = p?.imagem ? String(p.imagem) : "Sem ficheiro selecionado";
    q('[data-role="modal-produto-titulo"]').textContent = p ? `Editar produto #${p.codigo || p.id}` : "Cadastrar novo produto";
    modal.style.display = "flex";
  }

  async function carregarDados() {
    state.abortCtrl?.abort();
    state.abortCtrl = new AbortController();
    Dusono.setLoading(true, "Carregando produtos");

    try {
      const [prodData, tiposData] = await Promise.all([
        Dusono.apiFetch(`${ENDPOINT_PRODUTOS}?todos=1`, { signal: state.abortCtrl.signal }),
        Dusono.apiFetch(`${ENDPOINT_TIPOS}?todos=1`, { signal: state.abortCtrl.signal }).catch(() => []),
      ]);
      state.items = normalizarLista(prodData, "produtos");
      state.tipos = normalizarLista(tiposData, "tipos");
      repopularTipos();
      renderCards();
      renderTipos();
    } catch (err) {
      if (err.name !== "AbortError") {
        const grid = q('[data-role="cards-grid"]');
        if (grid) grid.innerHTML = `<div class="produtos-empty">Erro: ${Dusono.escapeHtml(err.message)}</div>`;
      }
    } finally {
      Dusono.setLoading(false);
    }
  }

 async function salvarProduto(ev) {
  ev.preventDefault();
  const f = ev.currentTarget.elements;
  const id = f.id.value.trim();
  const codigo = f.codigo.value.trim();
  const nome = f.nome.value.trim();
  const ativo = f.ativo.checked;
  const precoNum = Number(f.preco.value || 0);
  const tipoNome = f.tipo.value;
  const tipoObj = state.tipos.find(
    (t) => String(t.nome || t.tipo || "").trim().toLowerCase() === tipoNome.trim().toLowerCase()
  );

  const url = id ? `${ENDPOINT_PRODUTOS}/${encodeURIComponent(id)}` : ENDPOINT_PRODUTOS;
  const method = id ? "PUT" : "POST";

  Dusono.setLoading(true, "Salvando produto");
  try {
    if (state.imagemFile) {
      const fd = new FormData();
      fd.append("codigo", codigo);
      fd.append("sku", codigo);
      fd.append("nome", nome);
      fd.append("tipo", tipoNome);
      if (tipoObj?.id != null) fd.append("tipo_id", String(tipoObj.id));
      fd.append("categoria", normCat(f.categoria.value));
      fd.append("preco_unitario", String(precoNum));
      fd.append("estoque", String(Number(f.estoque.value || 0)));
      fd.append("ativo", String(ativo));
      fd.append("status", ativo ? "ativo" : "inativo");
      fd.append("descricao", f.descricao.value.trim() || nome);
      fd.append("imagem", state.imagemFile);

      await Dusono.apiFetch(url, { method, body: fd });
    } else {
      const payload = {
        codigo,
        sku: codigo,
        nome,
        tipo: tipoNome,
        ...(tipoObj?.id != null ? { tipo_id: tipoObj.id } : {}),
        categoria: normCat(f.categoria.value),
        preco_unitario: precoNum,
        estoque: Number(f.estoque.value || 0),
        ativo,
        status: ativo ? "ativo" : "inativo",
        descricao: f.descricao.value.trim() || nome,
      };
      await Dusono.apiFetch(url, { method, body: payload });
    }

    state.imagemFile = null;
    state.imagemDataUrl = "";
    q('[data-role="modal-produto"]').style.display = "none";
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

    bind(q('[data-action="novo-produto"]'), "click", () => abrirModalProduto(null));
    bind(q('[data-action="atualizar"]'), "click", carregarDados);
    bind(q('[data-action="imprimir-pdf"]'), "click", imprimirPdf);
    bind(q('[data-action="abrir-tipos"]'), "click", () => {
      renderTipos();
      q('[data-role="modal-tipos"]').style.display = "flex";
    });
    bind(q('[data-action="fechar-produto"]'), "click", () => {
      q('[data-role="modal-produto"]').style.display = "none";
    });
    bind(q('[data-action="fechar-tipos"]'), "click", () => {
      q('[data-role="modal-tipos"]').style.display = "none";
      repopularTipos();
    });
    bind(q('[data-action="pag-prev"]'), "click", () => {
      state.pagina = Math.max(1, state.pagina - 1);
      renderCards();
    });
    bind(q('[data-action="pag-next"]'), "click", () => {
      state.pagina += 1;
      renderCards();
    });

    ["busca", "filtro-tipo", "filtro-categoria", "filtro-status"].forEach((role) => {
      bind(q(`[data-role="${role}"]`), role === "busca" ? "input" : "change", () => {
        state.pagina = 1;
        renderCards();
      });
    });

    bind(q('[data-role="input-imagem"]'), "change", (ev) => {
      const file = ev.target.files?.[0];
      if (!file) return;
      q('[data-role="arquivo-nome"]').textContent = file.name;
      const reader = new FileReader();
      reader.onload = () => {
        state.imagemDataUrl = String(reader.result || "");
        q('[data-role="preview-img"]').src = state.imagemDataUrl;
      };
      reader.readAsDataURL(file);
    });

    bind(q('[data-action="limpar-imagem"]'), "click", () => {
      state.imagemDataUrl = "";
      q('[data-role="input-imagem"]').value = "";
      q('[data-role="arquivo-nome"]').textContent = "Sem ficheiro selecionado";
      q('[data-role="preview-img"]').src = "imgs/logo_dusono.png";
    });

    bind(q('[data-role="form-produto"]'), "submit", (ev) => salvarProduto(ev));

    bind(q('[data-role="form-tipo"]'), "submit", async (ev) => {
      ev.preventDefault();
      const f = ev.currentTarget.elements;
      const nome = f.nome_tipo.value.trim();
      if (!nome) return;
      try {
        await Dusono.apiFetch(ENDPOINT_TIPOS, {
          method: "POST",
          body: { nome, ativo: f.ativo_tipo.checked },
        });
        ev.currentTarget.reset();
        await carregarDados();
      } catch (err) {
        alert(`Falha ao adicionar tipo: ${err.message}`);
      }
    });

    bind(q('[data-role="tbody-tipos"]'), "click", async (ev) => {
      const btn = ev.target.closest("[data-del-tipo]");
      if (!btn || !confirm("Excluir este tipo?")) return;
      try {
        await Dusono.apiFetch(`${ENDPOINT_TIPOS}/${encodeURIComponent(btn.dataset.delTipo)}`, {
          method: "DELETE",
        });
        await carregarDados();
      } catch (err) {
        alert(`Falha ao excluir tipo: ${err.message}`);
      }
    });

    bind(q('[data-role="cards-grid"]'), "click", (ev) => {
      const card = ev.target.closest("[data-id]");
      if (!card) return;
      const prod = state.items.find((p) => String(p.id ?? p.codigo ?? p.sku) === String(card.dataset.id));
      if (prod) abrirModalProduto(prod);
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