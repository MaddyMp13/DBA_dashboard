import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowDownUp,
  BarChart3,
  CalendarDays,
  Database,
  Download,
  Filter,
  Layers3,
  LogOut,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Upload,
  X,
} from "lucide-react";
import "./styles.css";

const API_BASE = "http://127.0.0.1:4000/api";
const SESSION_STORAGE_KEY = "lead-dashboard-session";

const defaultFilters = {
  search: "",
  dateFrom: "",
  dateTo: "",
  auditedDateFrom: "",
  auditedDateTo: "",
};

const visibleColumns = [
  "date",
  "campaign_name",
  "agent_name",
  "dispo",
  "first_name",
  "last_name",
  "business_email",
  "job_title",
  "company_name",
  "industry",
  "city",
  "state",
  "country",
  "phone_number",
  "qa_status",
  "source_file_name",
];

function authHeaders(token) {
  return { Authorization: `Bearer ${token}` };
}

function isAuthError(error) {
  return error?.status === 401 || error?.message === "Invalid or expired session.";
}

async function apiJson(path, token, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? authHeaders(token) : {}),
      ...(options.headers || {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || "Request failed.");
    error.status = response.status;
    throw error;
  }
  return data;
}

function Login({ onLogin }) {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data = await apiJson("/auth/login", null, {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      onLogin(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-hero">
        <div className="brand-mark">
          <BarChart3 size={30} />
        </div>
        <p className="eyebrow">Lead Analytics</p>
        <h1>DBA Dashboard</h1>
        <p className="login-copy">
          Search, filter, import, and export large MySQL lead datasets from one secure internal workspace.
        </p>
        <div className="login-metrics">
          <span>MySQL backed</span>
          <span>Server-side filters</span>
          <span>CSV exports</span>
        </div>
      </section>
      <form className="login-panel" onSubmit={submit}>
        <div>
          <p className="eyebrow">Secure Access</p>
          <h2>Sign in to continue</h2>
        </div>
        <label>
          Username
          <input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
          />
        </label>
        {error && <div className="error">{error}</div>}
        <button className="primary-button" type="submit" disabled={loading}>
          {loading ? "Signing in..." : "Sign in"}
        </button>
      </form>
    </main>
  );
}

function MultiValueFilter({ column, label, token, values, onChange }) {
  const [text, setText] = useState("");
  const [options, setOptions] = useState([]);

  useEffect(() => {
    if (!token) return;
    const handle = setTimeout(async () => {
      try {
        const params = new URLSearchParams();
        if (text) params.set("search", text);
        const data = await apiJson(`/leads/options/${column}?${params}`, token);
        setOptions(data.options || []);
      } catch {
        setOptions([]);
      }
    }, 250);
    return () => clearTimeout(handle);
  }, [column, text, token]);

  function addValue(value) {
    const clean = String(value || "").trim();
    if (!clean || values.includes(clean)) return;
    onChange([...values, clean]);
    setText("");
  }

  return (
    <div className="filter-block">
      <label>{label}</label>
      <div className="combo-row">
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              addValue(text);
            }
          }}
          list={`${column}-options`}
          placeholder="Add value"
        />
        <button type="button" className="icon-button" onClick={() => addValue(text)} title="Add filter value">
          <Filter size={16} />
        </button>
      </div>
      <datalist id={`${column}-options`}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.count}
          </option>
        ))}
      </datalist>
      {values.length > 0 && (
        <div className="chips">
          {values.map((value) => (
            <button type="button" className="chip" key={value} onClick={() => onChange(values.filter((item) => item !== value))}>
              {value}
              <X size={13} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function UploadPanel({ token, onImported, onSessionExpired }) {
  const [file, setFile] = useState(null);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);

  async function uploadFile() {
    if (!file) return;
    setLoading(true);
    setSummary(null);
    const form = new FormData();
    form.append("file", file);

    try {
      const response = await fetch(`${API_BASE}/leads/import`, {
        method: "POST",
        headers: authHeaders(token),
        body: form,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const error = new Error(data.error || "Upload failed.");
        error.status = response.status;
        throw error;
      }
      setSummary(data);
      onImported();
    } catch (err) {
      if (isAuthError(err)) {
        onSessionExpired();
        return;
      }

      setSummary({ errors: [err.message], totalRows: 0, insertedRows: 0, duplicateRows: 0, failedRows: 0 });
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="upload-panel">
      <div className="section-heading">
        <div className="section-icon">
          <Upload size={18} />
        </div>
        <div>
          <h2>Lead Import</h2>
          <p>Upload `.xlsx` or `.csv` files directly into MySQL.</p>
        </div>
      </div>
      <div className="upload-controls">
        <input type="file" accept=".xlsx,.csv" onChange={(event) => setFile(event.target.files?.[0] || null)} />
        <button type="button" className="secondary-button" onClick={uploadFile} disabled={!file || loading}>
          <Upload size={16} />
          {loading ? "Uploading..." : "Upload"}
        </button>
      </div>
      {summary && (
        <div className="import-summary">
          <span>Total: {summary.totalRows}</span>
          <span>Inserted: {summary.insertedRows}</span>
          <span>Duplicates: {summary.duplicateRows}</span>
          <span>Failed: {summary.failedRows}</span>
          {summary.errors?.length > 0 && <strong>{summary.errors[0]}</strong>}
        </div>
      )}
    </section>
  );
}

function Dashboard({ session, onLogout }) {
  const token = session.token;
  const [meta, setMeta] = useState({ labels: {}, filterColumns: [] });
  const [filters, setFilters] = useState(defaultFilters);
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [sortBy, setSortBy] = useState("date");
  const [sortDir, setSortDir] = useState("desc");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const totalPages = Math.max(Math.ceil(total / pageSize), 1);
  const activeFilterCount = useMemo(
    () =>
      Object.entries(filters).filter(([, value]) => {
        if (Array.isArray(value)) return value.length > 0;
        return Boolean(value);
      }).length,
    [filters]
  );

  async function loadMeta() {
    const data = await apiJson("/meta", token);
    setMeta(data);
  }

  async function loadRows(nextPage = page) {
    setLoading(true);
    setError("");
    try {
      const data = await apiJson("/leads/search", token, {
        method: "POST",
        body: JSON.stringify({ filters, page: nextPage, pageSize, sortBy, sortDir }),
      });
      setRows(data.rows);
      setTotal(data.total);
      setPage(data.page);
    } catch (err) {
      if (isAuthError(err)) {
        onLogout();
        return;
      }

      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadMeta().catch((err) => {
      if (isAuthError(err)) {
        onLogout();
        return;
      }

      setError(err.message);
    });
  }, []);

  useEffect(() => {
    loadRows(1);
  }, [filters, pageSize, sortBy, sortDir]);

  function updateFilter(key, value) {
    setFilters((current) => ({ ...current, [key]: value }));
  }

  async function exportCsv() {
    try {
      const response = await fetch(`${API_BASE}/leads/export`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders(token) },
        body: JSON.stringify({ filters, sortBy, sortDir }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        const error = new Error(data.error || "Export failed.");
        error.status = response.status;
        throw error;
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `filtered-leads-${Date.now()}.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      if (isAuthError(err)) {
        onLogout();
        return;
      }

      setError(err.message);
    }
  }

  function toggleSort(column) {
    if (sortBy === column) {
      setSortDir((current) => (current === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(column);
      setSortDir("asc");
    }
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-row">
          <div className="brand-mark compact">
            <Database size={24} />
          </div>
          <div>
            <p className="eyebrow">MySQL Lead Operations</p>
            <h1>DBA Dashboard</h1>
          </div>
        </div>
        <div className="topbar-actions">
          <div className="user-pill">
            <ShieldCheck size={16} />
            {session.user?.username || "User"}
          </div>
          <button type="button" className="secondary-button" onClick={exportCsv}>
            <Download size={16} />
            Export CSV
          </button>
          <button type="button" className="icon-button" onClick={onLogout} title="Sign out">
            <LogOut size={18} />
          </button>
        </div>
      </header>

      <section className="summary-strip">
        <div className="metric-card primary-metric">
          <BarChart3 size={20} />
          <span>Total Matches</span>
          <strong>{total.toLocaleString("en-IN")}</strong>
        </div>
        <div className="metric-card">
          <SlidersHorizontal size={20} />
          <span>Active Filters</span>
          <strong>{activeFilterCount}</strong>
        </div>
        <div className="metric-card">
          <CalendarDays size={20} />
          <span>Sort Order</span>
          <strong>{sortDir === "asc" ? "Oldest" : "Newest"}</strong>
        </div>
        <div className="metric-card page-size-card">
          <Layers3 size={20} />
          <span>Page Size</span>
          <select value={pageSize} onChange={(event) => setPageSize(Number(event.target.value))}>
            <option value={25}>25</option>
            <option value={50}>50</option>
            <option value={100}>100</option>
            <option value={200}>200</option>
          </select>
        </div>
      </section>

      <section className="workspace">
        <aside className="filters-panel">
          <div className="panel-title">
            <div className="section-heading">
              <div className="section-icon">
                <Filter size={17} />
              </div>
              <h2>Filters</h2>
            </div>
            <button type="button" className="text-button" onClick={() => setFilters(defaultFilters)}>
              Clear
            </button>
          </div>
          <label>
            Search
            <div className="search-box">
              <Search size={16} />
              <input value={filters.search} onChange={(event) => updateFilter("search", event.target.value)} />
            </div>
          </label>
          <div className="date-grid">
            <label>
              Lead From
              <input type="date" value={filters.dateFrom} onChange={(event) => updateFilter("dateFrom", event.target.value)} />
            </label>
            <label>
              Lead To
              <input type="date" value={filters.dateTo} onChange={(event) => updateFilter("dateTo", event.target.value)} />
            </label>
          </div>
          <div className="date-grid">
            <label>
              Audit From
              <input
                type="date"
                value={filters.auditedDateFrom}
                onChange={(event) => updateFilter("auditedDateFrom", event.target.value)}
              />
            </label>
            <label>
              Audit To
              <input
                type="date"
                value={filters.auditedDateTo}
                onChange={(event) => updateFilter("auditedDateTo", event.target.value)}
              />
            </label>
          </div>
          <div className="multi-filters">
            {meta.filterColumns
              .filter((column) => !["date"].includes(column))
              .map((column) => (
                <MultiValueFilter
                  key={column}
                  column={column}
                  label={meta.labels[column] || column}
                  token={token}
                  values={filters[column] || []}
                  onChange={(value) => updateFilter(column, value)}
                />
              ))}
          </div>
        </aside>

        <section className="content-panel">
          <UploadPanel token={token} onImported={() => loadRows(1)} onSessionExpired={onLogout} />
          <div className="table-toolbar">
            <div className="section-heading">
              <div className="section-icon">
                <Database size={18} />
              </div>
              <div>
                <h2>Filtered Leads</h2>
                <p>{loading ? "Loading records..." : `${rows.length.toLocaleString("en-IN")} rows visible`}</p>
              </div>
              {error && <span className="error-inline">{error}</span>}
            </div>
            <button type="button" className="secondary-button" onClick={() => loadRows(page)} disabled={loading}>
              <RefreshCw size={16} />
              Refresh
            </button>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {visibleColumns.map((column) => (
                    <th key={column}>
                      <button type="button" onClick={() => toggleSort(column)}>
                        {meta.labels[column] || column}
                        <ArrowDownUp size={13} />
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    {visibleColumns.map((column) => (
                      <td key={column}>{row[column]}</td>
                    ))}
                  </tr>
                ))}
                {!loading && rows.length === 0 && (
                  <tr>
                    <td colSpan={visibleColumns.length} className="empty-cell">
                      No leads found
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <footer className="pagination">
            <button type="button" onClick={() => loadRows(page - 1)} disabled={page <= 1 || loading}>
              Previous
            </button>
            <span>
              Page {page} of {totalPages}
            </span>
            <button type="button" onClick={() => loadRows(page + 1)} disabled={page >= totalPages || loading}>
              Next
            </button>
          </footer>
        </section>
      </section>
    </main>
  );
}

function App() {
  const [session, setSession] = useState(() => {
    const saved = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!saved) return null;

    try {
      return JSON.parse(saved);
    } catch {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
  });

  function handleLogin(data) {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(data));
    setSession(data);
  }

  function handleLogout() {
    localStorage.removeItem(SESSION_STORAGE_KEY);
    setSession(null);
  }

  if (!session) return <Login onLogin={handleLogin} />;
  return <Dashboard session={session} onLogout={handleLogout} />;
}

createRoot(document.getElementById("root")).render(<App />);
