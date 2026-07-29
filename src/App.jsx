import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowDownUp,
  BarChart3,
  ChevronDown,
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
};

const visibleColumns = [
  "date",
  "campaign_name",
  "agent_name",
  "calling_agent_name",
  "comment",
  "dispo",
  "notes",
  "email_status",
  "tenure",
  "first_name",
  "last_name",
  "business_email",
  "prospect_linkedin_link",
  "job_title",
  "job_level",
  "job_function",
  "company_name",
  "company_website",
  "sub_industry",
  "industry",
  "company_size",
  "see_all_company_size",
  "industry_link",
  "address",
  "city",
  "state",
  "zip_code",
  "address_link",
  "country",
  "phone_number",
  "phone_number_link",
  "revenue",
  "revenue_link",
  "sic_code",
  "naics_code",
  "sic_naics_code_link",
  "audited_date",
  "qa_name",
  "qa_status",
  "primary_reason",
  "description",
  "bounce_email_status",
  "source_file_name",
];

const statsColumns = ["campaign_name", "job_level", "job_function", "qa_status", "primary_reason"];

function isQaQualifiedValue(value) {
  const text = String(value || "").trim().toLowerCase().replace(/[_-]+/g, " ");
  if (!text) return false;
  if (text.includes("not qualified") || text.includes("unqualified") || text.includes("disqualified")) return false;
  return text.includes("qualified");
}

function getQaQualifiedTotal(data) {
  if (data.qaQualifiedTotal !== undefined && data.qaQualifiedTotal !== null) {
    return Number(data.qaQualifiedTotal || 0);
  }

  return (data.stats?.qa_status || []).reduce((sum, row) => {
    return isQaQualifiedValue(row.value) ? sum + Number(row.count || 0) : sum;
  }, 0);
}

const monthShortNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function buildCalendarMonthlyRows(rows) {
  const parsedRows = rows
    .map((row) => {
      const [year, monthNumber] = String(row.month || "").split("-").map(Number);
      if (!year || !monthNumber) return null;

      return {
        month: `${year}-${String(monthNumber).padStart(2, "0")}`,
        year,
        monthNumber,
        label: row.label || `${monthShortNames[monthNumber - 1]} ${year}`,
        total: Number(row.total || 0),
        qaQualified: Number(row.qaQualified || 0),
      };
    })
    .filter(Boolean);

  if (parsedRows.length === 0) return [];

  const rowsByMonth = new Map(parsedRows.map((row) => [row.month, row]));
  const years = [...new Set(parsedRows.map((row) => row.year))].sort((a, b) => a - b);

  return years.flatMap((year) =>
    monthShortNames.map((monthName, index) => {
      const monthNumber = index + 1;
      const month = `${year}-${String(monthNumber).padStart(2, "0")}`;
      const existing = rowsByMonth.get(month);

      return {
        month,
        year,
        monthNumber,
        label: existing?.label || `${monthName} ${year}`,
        total: existing?.total || 0,
        qaQualified: existing?.qaQualified || 0,
      };
    })
  );
}

function chartPath(points) {
  return points.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join(" ");
}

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

function CampaignFilter({ token, values, onChange }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [options, setOptions] = useState([]);

  useEffect(() => {
    if (!token) return;
    const handle = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ limit: "1000" });
        if (text) params.set("search", text);
        const data = await apiJson(`/leads/options/campaign_name?${params}`, token);
        setOptions(data.options || []);
      } catch {
        setOptions([]);
      }
    }, 200);
    return () => clearTimeout(handle);
  }, [text, token]);

  const optionValues = options.map((option) => String(option.value || "").trim()).filter(Boolean);
  const selectedVisibleCount = optionValues.filter((value) => values.includes(value)).length;
  const allVisibleSelected = optionValues.length > 0 && selectedVisibleCount === optionValues.length;
  const previewValues = values.slice(0, 3);

  function toggleValue(value, checked) {
    if (checked) {
      onChange(values.includes(value) ? values : [...values, value]);
      return;
    }

    onChange(values.filter((item) => item !== value));
  }

  function toggleVisible(checked) {
    if (checked) {
      onChange([...new Set([...values, ...optionValues])]);
      return;
    }

    onChange(values.filter((item) => !optionValues.includes(item)));
  }

  return (
    <div className="filter-block campaign-filter">
      <label>campaign_name</label>
      <button type="button" className="filter-dropdown-button" onClick={() => setOpen((current) => !current)}>
        <span>{values.length ? `${values.length} selected` : "Select campaigns"}</span>
        <ChevronDown size={16} />
      </button>

      {open && (
        <div className="checkbox-menu">
          <div className="search-box compact-search">
            <Search size={15} />
            <input value={text} onChange={(event) => setText(event.target.value)} placeholder="Search campaigns" />
          </div>

          <label className="checkbox-row select-all-row">
            <input type="checkbox" checked={allVisibleSelected} onChange={(event) => toggleVisible(event.target.checked)} />
            <span>Select all visible</span>
            <small>{optionValues.length}</small>
          </label>

          <div className="checkbox-options">
            {options.map((option) => {
              const value = String(option.value || "").trim();
              if (!value) return null;

              return (
                <label className="checkbox-row" key={value} title={value}>
                  <input
                    type="checkbox"
                    checked={values.includes(value)}
                    onChange={(event) => toggleValue(value, event.target.checked)}
                  />
                  <span>{value}</span>
                  <small>{option.count}</small>
                </label>
              );
            })}
            {options.length === 0 && <div className="empty-options">No campaigns found</div>}
          </div>
        </div>
      )}

      {values.length > 0 && (
        <div className="chips">
          {previewValues.map((value) => (
            <button type="button" className="chip" key={value} onClick={() => toggleValue(value, false)}>
              {value}
              <X size={13} />
            </button>
          ))}
          {values.length > previewValues.length && <span className="chip passive-chip">+{values.length - previewValues.length} more</span>}
        </div>
      )}
    </div>
  );
}

function StatsBoards({ labels, data, loading }) {
  const total = Number(data.total || 0);
  const [activeColumn, setActiveColumn] = useState(statsColumns[0]);
  const [open, setOpen] = useState(true);
  const activeRows = data.stats?.[activeColumn] || [];
  const activeMaxCount = Math.max(...activeRows.map((row) => Number(row.count || 0)), 1);
  const activeLabel = labels[activeColumn] || activeColumn;

  return (
    <section className="stats-section">
      <div className="stats-panel">
        <div className="stats-topline">
          <div className="section-heading">
            <div className="section-icon">
              <BarChart3 size={18} />
            </div>
            <div>
              <h2>Statistics</h2>
              <p>{loading ? "Loading counts..." : `${total.toLocaleString("en-IN")} matching leads`}</p>
            </div>
          </div>
          <button type="button" className="stats-toggle-button" onClick={() => setOpen((current) => !current)}>
            <span>{open ? "Hide details" : "Show details"}</span>
            <ChevronDown size={16} className={open ? "chevron-open" : ""} />
          </button>
        </div>

        <div className="stat-circle-row">
          {statsColumns.map((column) => {
            const rows = data.stats?.[column] || [];
            const topRow = rows[0];
            const topCount = Number(topRow?.count || 0);
            const progress = total > 0 ? Math.min((topCount / total) * 360, 360) : 0;
            const isActive = activeColumn === column;

            return (
              <button
                type="button"
                className={`stat-circle-option${isActive ? " is-active" : ""}`}
                key={column}
                onClick={() => {
                  setActiveColumn(column);
                  setOpen(true);
                }}
                style={{ "--stat-progress": `${progress}deg` }}
                title={labels[column] || column}
              >
                <span className="stat-circle-ring">
                  <span className="stat-circle-core">
                    <strong>{topCount.toLocaleString("en-IN")}</strong>
                    <small>{rows.length} values</small>
                  </span>
                </span>
                <span className="stat-circle-label">{labels[column] || column}</span>
              </button>
            );
          })}
        </div>

        {open && (
          <div className="stats-dropdown">
            <div className="stats-dropdown-header">
              <div>
                <span>{activeLabel}</span>
                <strong>{total.toLocaleString("en-IN")} total matching leads</strong>
              </div>
              {activeRows[0] && (
                <p>
                  Top value: <strong>{activeRows[0].value || "-"}</strong>
                </p>
              )}
            </div>

            <div className="stats-breakdown">
              {activeRows.map((row) => {
                const count = Number(row.count || 0);
                const width = `${Math.max((count / activeMaxCount) * 100, 4)}%`;
                const share = total ? Math.round((count / total) * 100) : 0;

                return (
                  <div className="stat-row" key={`${activeColumn}-${row.value || "blank"}`} title={String(row.value || "-")}>
                    <div className="stat-row-main">
                      <span>{row.value || "-"}</span>
                      <strong>{count.toLocaleString("en-IN")} ({share}%)</strong>
                    </div>
                    <div className="stat-bar-track">
                      <div className="stat-bar-fill" style={{ width }} />
                    </div>
                  </div>
                );
              })}
              {!loading && activeRows.length === 0 && <div className="empty-options">No data found</div>}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function MonthlyQaChartCard({ data, loading }) {
  const total = Number(data.total || 0);
  const qualified = getQaQualifiedTotal(data);
  const rows = buildCalendarMonthlyRows(data.monthlyTrend || []);
  const width = 560;
  const height = 220;
  const padding = { top: 18, right: 28, bottom: 46, left: 62 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const axisY = padding.top + plotHeight;
  const maxValue = Math.max(1, ...rows.map((row) => row.qaQualified));
  const xForIndex = (index) => padding.left + (rows.length <= 1 ? plotWidth / 2 : (index / (rows.length - 1)) * plotWidth);
  const yForValue = (value) => axisY - (value / maxValue) * plotHeight;
  const qaPoints = rows.map((row, index) => ({ ...row, x: xForIndex(index), y: yForValue(row.qaQualified) }));
  const yTicks = [...new Set([0, Math.round(maxValue * 0.25), Math.round(maxValue * 0.5), Math.round(maxValue * 0.75), maxValue])];
  const years = new Set(rows.map((row) => row.year));
  const monthLabelFor = (row) => years.size <= 1 ? monthShortNames[row.monthNumber - 1] : `${monthShortNames[row.monthNumber - 1]} '${String(row.year).slice(-2)}`;

  return (
    <div className="metric-card monthly-chart-card">
      <div className="monthly-chart-header">
        <div>
          <span>Monthly QA Qualified Leads</span>
          <strong>{loading ? "-" : qualified.toLocaleString("en-IN")}</strong>
        </div>
        <div className="monthly-chart-meta">
          <b>{loading ? "-" : total.toLocaleString("en-IN")}</b>
          <small>Total leads</small>
        </div>
      </div>
      <div className="monthly-chart-body">
        {rows.length > 0 ? (
          <svg
            className="monthly-chart-svg"
            style={{ "--monthly-chart-ratio": `${width} / ${height}` }}
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label="Monthly QA qualified leads"
          >
            <rect className="chart-plot-bg" x={padding.left} y={padding.top} width={plotWidth} height={plotHeight} />
            {yTicks.map((tick) => {
              const y = yForValue(tick);
              return (
                <g key={tick}>
                  <line className="chart-grid-line" x1={padding.left} y1={y} x2={width - padding.right} y2={y} />
                  <text className="chart-y-label" x={padding.left - 10} y={y + 4} textAnchor="end">
                    {tick.toLocaleString("en-IN")}
                  </text>
                </g>
              );
            })}
            {rows.map((row, index) => {
              const x = xForIndex(index);
              return <line className="chart-grid-line chart-month-grid-line" key={`grid-${row.month}`} x1={x} y1={padding.top} x2={x} y2={axisY} />;
            })}
            <line className="chart-axis-line" x1={padding.left} y1={axisY} x2={width - padding.right} y2={axisY} />
            <line className="chart-axis-line" x1={padding.left} y1={padding.top} x2={padding.left} y2={axisY} />
            <text className="chart-axis-title" x={padding.left + plotWidth / 2} y={height - 5} textAnchor="middle">
              Months
            </text>
            <text className="chart-y-title" x={16} y={padding.top + plotHeight / 2} textAnchor="middle" transform={`rotate(-90 16 ${padding.top + plotHeight / 2})`}>
              QA qualified leads
            </text>
            <path className="chart-qa-line" d={chartPath(qaPoints)} />
            {rows.map((row, index) => {
              return (
                <text className="chart-month-label" key={row.month} x={xForIndex(index)} y={height - 22} textAnchor="middle">
                  {monthLabelFor(row)}
                </text>
              );
            })}
            {qaPoints.map((point) => (
              <circle className="chart-qa-point" key={`qa-${point.month}`} cx={point.x} cy={point.y} r="4">
                <title>{`${point.label}: ${point.qaQualified.toLocaleString("en-IN")} QA qualified leads`}</title>
              </circle>
            ))}
            {qaPoints.map((point) => {
              if (point.qaQualified === 0) return null;
              const labelY = point.y < padding.top + 14 ? point.y + 17 : point.y - 7;

              return (
                <text className="chart-point-label" key={`label-${point.month}`} x={point.x + 7} y={labelY}>
                  {point.qaQualified.toLocaleString("en-IN")}
                </text>
              );
            })}
          </svg>
        ) : (
          <div className="monthly-chart-empty">
            <BarChart3 size={20} />
            <span>No monthly date data</span>
          </div>
        )}
      </div>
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
      if (data.alreadyUploaded) {
        window.alert(data.message || "This file is already uploaded with the same data.");
      }
      setSummary(data);
      if (!data.alreadyUploaded) onImported();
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
          <p>Upload up to 20,000 leads from `.xlsx` or `.csv` files directly into MySQL.</p>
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
          {summary.message && <strong>{summary.message}</strong>}
          {!summary.message && summary.errors?.length > 0 && <strong>{summary.errors[0]}</strong>}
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
  const [statsData, setStatsData] = useState({ total: 0, stats: {} });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [sortBy, setSortBy] = useState("date");
  const [sortDir, setSortDir] = useState("desc");
  const [loading, setLoading] = useState(false);
  const [statsLoading, setStatsLoading] = useState(false);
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

  async function loadStats() {
    setStatsLoading(true);
    try {
      const data = await apiJson("/leads/stats", token, {
        method: "POST",
        body: JSON.stringify({ filters }),
      });
      setStatsData(data);
    } catch (err) {
      if (isAuthError(err)) {
        onLogout();
        return;
      }

      setError(err.message);
    } finally {
      setStatsLoading(false);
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
    loadStats();
  }, [filters, pageSize, sortBy, sortDir]);

  function refreshDashboard() {
    loadRows(1);
    loadStats();
  }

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
        <MonthlyQaChartCard data={statsData} loading={statsLoading} />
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

      <StatsBoards labels={meta.labels} data={statsData} loading={statsLoading} />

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
              Date From
              <input type="date" value={filters.dateFrom} onChange={(event) => updateFilter("dateFrom", event.target.value)} />
            </label>
            <label>
              Date To
              <input type="date" value={filters.dateTo} onChange={(event) => updateFilter("dateTo", event.target.value)} />
            </label>
          </div>
          <CampaignFilter token={token} values={filters.campaign_name || []} onChange={(value) => updateFilter("campaign_name", value)} />
          <div className="multi-filters">
            {meta.filterColumns
              .filter((column) => !["date", "campaign_name"].includes(column))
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
          <UploadPanel token={token} onImported={refreshDashboard} onSessionExpired={onLogout} />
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
