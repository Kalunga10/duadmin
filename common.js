(() => {
  const SESSION_KEY = "dusono_session";
  const LOGGED_OUT_KEY = "dusono_session_logged_out";
  const API_KEY_STORAGE = "dusono_api_key_fabrica";
  const API_BASE_STORAGE = "dusono_api_base";
  const API_URL_STORAGE = "dusono_api_url";
  const DEFAULT_API_BASE = "http://127.0.0.1:8000";

  const ALLOWED_ROLES = new Set(["gerente", "conferente"]);

  function isLoginPage() {
    const p = (location.pathname || "").toLowerCase();
    return p.endsWith("/index.html") || p.endsWith("index.html") || p === "/";
  }

  function normalizeRole(raw) {
    const role = String(raw || "").trim().toLowerCase();
    return ALLOWED_ROLES.has(role) ? role : "";
  }

  function wasLoggedOut() {
    try {
      return sessionStorage.getItem(LOGGED_OUT_KEY) === "1";
    } catch (_) {
      return false;
    }
  }

  function markLoggedOut() {
    try {
      sessionStorage.setItem(LOGGED_OUT_KEY, "1");
    } catch (_) {}
  }

  function clearLoggedOutFlag() {
    try {
      sessionStorage.removeItem(LOGGED_OUT_KEY);
    } catch (_) {}
  }

  function clearSession({ redirect = false, keepApiKey = false } = {}) {
    try {
      localStorage.removeItem(SESSION_KEY);
      if (!keepApiKey) {
        localStorage.removeItem(API_KEY_STORAGE);
      }
    } catch (_) {}
    markLoggedOut();

    if (redirect && !isLoginPage()) {
      location.replace("index.html");
    }
  }

  function saveSession(sessionData, { apiKey } = {}) {
    if (!sessionData || typeof sessionData !== "object") return false;
    const papel = normalizeRole(sessionData.papel || sessionData.role);
    const token = String(sessionData.token || sessionData.access_token || "").trim();
    const resolvedKey = String(apiKey ?? sessionData.api_key ?? "").trim();

    if (!papel || !token) {
      clearSession({ redirect: false });
      return false;
    }

    const payload = {
      ...sessionData,
      token,
      papel,
      api_key: resolvedKey,
    };

    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(payload));
      if (resolvedKey) {
        localStorage.setItem(API_KEY_STORAGE, resolvedKey);
      }
    } catch (_) {
      return false;
    }

    clearLoggedOutFlag();
    return true;
  }

  function readSessionRaw() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function getSession() {
    if (wasLoggedOut() && !readSessionRaw()) {
      return {
        token: "",
        apiKey: "",
        baseUrl: "",
        username: "Visitante",
        papel: "",
        authorized: false,
      };
    }

    const parsed = readSessionRaw();
    const fallbackApiKey = (localStorage.getItem(API_KEY_STORAGE) || "").trim();

    if (parsed) {
      const token = String(parsed.token || parsed.access_token || "").trim();
      const papel = normalizeRole(parsed.papel || parsed.role);
      const authorized = Boolean(token && papel);

      return {
        token: authorized ? token : "",
        apiKey: authorized ? String(parsed.api_key || fallbackApiKey || "").trim() : "",
        baseUrl: String(parsed.base_url || "").trim(),
        username: String(parsed.username || parsed.nome || "Usuário").trim(),
        papel,
        authorized,
      };
    }

    return {
      token: "",
      apiKey: "",
      baseUrl: "",
      username: "Visitante",
      papel: "",
      authorized: false,
    };
  }

  function hasValidSession() {
    return getSession().authorized;
  }

  function enforceSessionGuard() {
    if (isLoginPage()) return true;
    if (wasLoggedOut() || !hasValidSession()) {
      clearSession({ redirect: true });
      return false;
    }
    return true;
  }

  function getHeaders(extra = {}) {
    const { token, apiKey, authorized } = getSession();
    return {
      "Content-Type": "application/json",
      ...(authorized && token ? { Authorization: `Bearer ${token}` } : {}),
      ...(authorized && apiKey ? { "X-API-KEY": apiKey } : {}),
      ...extra,
    };
  }

  function normalizeBaseUrl(raw) {
    let clean = String(raw || "").trim().replace(/\/+$/, "");
    if (!clean) return "";
    clean = clean.replace(/\/api\/v1\/login$/i, "").replace(/\/api\/v1$/i, "").replace(/\/+$/, "");
    return clean;
  }

  function apiUrl(path) {
    if (/^https?:\/\//i.test(path)) return path;

    const session = getSession();
    const storageBase =
      localStorage.getItem(API_BASE_STORAGE) ||
      localStorage.getItem(API_URL_STORAGE) ||
      session.baseUrl ||
      DEFAULT_API_BASE;

    const base = normalizeBaseUrl(storageBase) || DEFAULT_API_BASE;
    return `${base}/${String(path || "").replace(/^\/+/, "")}`;
  }

  function extractErrorMessage(rawText, status) {
    const text = String(rawText || "").trim();
    if (!text) return `Erro HTTP ${status}`;

    try {
      const json = JSON.parse(text);
      return json.message || json.detail || json.error || `Erro HTTP ${status}`;
    } catch (_) {}

    if (/<!doctype html>|<html[\s>]/i.test(text)) {
      const titleMatch = text.match(/<title[^>]*>([^<]+)<\/title>/i);
      const title = titleMatch ? titleMatch[1].trim() : `Erro HTTP ${status}`;
      return `${title} (status ${status})`;
    }

    return text.length > 300 ? `${text.slice(0, 300)}...` : text;
  }

  async function apiFetch(path, { method = "GET", body, headers, signal, timeoutMs = 45000 } = {}) {
    const isLoginRequest = /\/api\/v1\/login\/?$/i.test(String(path || ""));
    if (!isLoginRequest && !enforceSessionGuard()) {
      throw new Error("Acesso restrito a gerente ou conferente.");
    }

    const ctrl = new AbortController();
    let timedOut = false;

    const onAbort = () =>
      ctrl.abort(signal?.reason ?? new DOMException("Cancelado", "AbortError"));

    if (signal) {
      if (signal.aborted) throw new DOMException("Aborted", "AbortError");
      signal.addEventListener("abort", onAbort, { once: true });
    }

    const timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort(new DOMException(`Tempo limite esgotado (${timeoutMs}ms)`, "TimeoutError"));
    }, timeoutMs);

    try {
      const resp = await fetch(apiUrl(path), {
        method,
        headers: getHeaders(headers),
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: ctrl.signal,
      });

      if (resp.status === 401 || resp.status === 403) {
        const hasSession = Boolean(readSessionRaw());
        if (resp.status === 401 || !isLoginRequest) {
          clearSession({ redirect: hasSession && !isLoginRequest });
        }
        throw new Error(
          resp.status === 401
            ? "Sessão expirada ou não autorizada (401)."
            : "Acesso negado (403)."
        );
      }

      if (!resp.ok) {
        const txt = await resp.text().catch(() => "");
        throw new Error(extractErrorMessage(txt, resp.status));
      }

      if (resp.status === 204) return null;

      const ct = (resp.headers.get("content-type") || "").toLowerCase();
      if (ct.includes("application/json")) {
        return await resp.json();
      }

      const text = await resp.text();
      try {
        return JSON.parse(text);
      } catch (_) {
        return text;
      }
    } catch (err) {
      if (timedOut) {
        throw new Error(`Tempo limite esgotado ao comunicar com a API (${Math.round(timeoutMs / 1000)}s).`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", onAbort);
    }
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatMoney(value) {
    const num = Number(value);
    return (Number.isFinite(num) ? num : 0).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });
  }

  function setLoading(active, text = "Carregando") {
    const el = document.getElementById("zzzzLoader");
    const txt = document.getElementById("zzzzText");
    if (!el) return;
    if (txt) txt.textContent = text;
    el.classList.toggle("active", Boolean(active));
  }

  function saudacaoPorHora(hora) {
    if (hora < 12) return "Bom dia";
    if (hora < 18) return "Boa tarde";
    return "Boa noite";
  }

  function formatarDataExtenso(date) {
    return date.toLocaleDateString("pt-BR", {
      weekday: "long",
      day: "2-digit",
      month: "long",
      year: "numeric",
    });
  }

  // Bloqueia retorno via bfcache (botão Voltar) após encerrar sessão
  window.addEventListener("pageshow", (event) => {
    if (event.persisted || wasLoggedOut()) {
      enforceSessionGuard();
    }
  });

  window.addEventListener("popstate", () => {
    enforceSessionGuard();
  });

  enforceSessionGuard();

  window.Dusono = {
    ALLOWED_ROLES,
    getSession,
    hasValidSession,
    saveSession,
    clearSession,
    enforceSessionGuard,
    getHeaders,
    apiUrl,
    apiFetch,
    escapeHtml,
    formatMoney,
    setLoading,
    saudacaoPorHora,
    formatarDataExtenso,
  };
})();