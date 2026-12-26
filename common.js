
const Dusono = (() => {
  const DEFAULT_API_BASE_URL = "http://127.0.0.1:8000";

  function normalizarBaseUrl(url) {
    let clean = (url || "").trim().replace(/\/+$/, "");
    for (const suf of ["/api/v1/login", "/api/v1"]) {
      if (clean.endsWith(suf)) {
        clean = clean.slice(0, -suf.length).replace(/\/+$/, "");
        break;
      }
    }
    return clean || DEFAULT_API_BASE_URL;
  }

  function getSession() {
    try {
      const raw = localStorage.getItem("dusono_session");
      if (raw) {
        const s = JSON.parse(raw);
        s.base_url = normalizarBaseUrl(s.base_url || s.api_url || localStorage.getItem("dusono_api_url"));
        s.papel = String(s.papel || (s.perfil === "fabrica" ? "gerente" : "logista")).trim().toLowerCase();
        return s;
      }
    } catch {}
    return {
      username: "Administrador",
      token: "",
      api_key: localStorage.getItem("dusono_api_key_fabrica") || localStorage.getItem("dusono_api_key") || "",
      base_url: normalizarBaseUrl(localStorage.getItem("dusono_api_url_fabrica") || localStorage.getItem("dusono_api_url")),
      perfil: "fabrica",
      papel: "gerente",
    };
  }

  function getHeaders(includeJson = true) {
    const s = getSession();
    const h = {};
    if (includeJson) h["Content-Type"] = "application/json";
    if (s.api_key) h["X-API-KEY"] = String(s.api_key).trim();
    if (s.token) h["Authorization"] = `Bearer ${String(s.token).trim()}`;
    return h;
  }

  function apiUrl(endpoint) {
    const s = getSession();
    const base = normalizarBaseUrl(s.base_url).replace(/\/+$/, "");
    const ep = String(endpoint || "").replace(/^\/+/, "");
    return `${base}/${ep}`;
  }

  function toFloat(valor, padrao = 0.0) {
    if (valor === null || valor === undefined || valor === "") return padrao;
    if (typeof valor === "number") return Number.isFinite(valor) ? valor : padrao;
    let txt = String(valor).trim().replace(/R\$/g, "").replace(/\s+/g, "");
    if (txt.includes(",") && txt.includes(".")) {
      txt = txt.replace(/\./g, "").replace(",", ".");
    } else if (txt.includes(",")) {
      txt = txt.replace(",", ".");
    }
    const n = parseFloat(txt);
    return Number.isFinite(n) ? n : padrao;
  }

  function fmtBRL(valor) {
    return toFloat(valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }

  function fmtNumBRL(valor) {
    return toFloat(valor).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function somenteDigitos(v) {
    return String(v || "").replace(/\D/g, "");
  }

  function fmtCNPJ(v) {
    const d = somenteDigitos(v);
    if (d.length !== 14) return v || "—";
    return `${d.slice(0,2)}.${d.slice(2,5)}.${d.slice(5,8)}/${d.slice(8,12)}-${d.slice(12)}`;
  }

  function fmtDataBR(iso) {
    if (!iso) return "—";
    const s = String(iso).trim().slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      const [y, m, d] = s.split("-");
      return `${d}/${m}/${y}`;
    }
    return s;
  }

  function fmtDtBR(raw) {
    if (!raw) return "—";
    const d = new Date(raw);
    if (isNaN(d.getTime())) return fmtDataBR(raw);
    return d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
  }

  function extrairLista(payload, keys = ["resultados", "results", "produtos", "parceiros", "tipos"]) {
    if (Array.isArray(payload)) return payload;
    if (payload && typeof payload === "object") {
      for (const k of keys) {
        if (Array.isArray(payload[k])) return payload[k];
      }
    }
    return [];
  }

  function saudacaoPorHora(h) {
    if (h < 6) return "Boa madrugada";
    if (h < 12) return "Bom dia";
    if (h < 18) return "Boa tarde";
    return "Boa noite";
  }

  function formatarDataExtenso(dt = new Date()) {
    return dt.toLocaleDateString("pt-BR", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  }

  function hojeISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function periodoAtual() {
    const d = new Date();
    return `${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
  }

  function escapeHtml(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function setLoading(active, msg = "Carregando") {
    const el = document.getElementById("zzzzLoader");
    const txt = document.getElementById("zzzzText");
    if (!el) return;
    if (txt) txt.textContent = msg;
    el.classList.toggle("active", !!active);
  }

  function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add("open");
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove("open");
  }

  return {
    getSession,
    getHeaders,
    apiUrl,
    toFloat,
    fmtBRL,
    fmtNumBRL,
    somenteDigitos,
    fmtCNPJ,
    fmtDataBR,
    fmtDtBR,
    extrairLista,
    saudacaoPorHora,
    formatarDataExtenso,
    hojeISO,
    periodoAtual,
    escapeHtml,
    setLoading,
    openModal,
    closeModal,
  };
})();
