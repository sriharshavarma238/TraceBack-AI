import { useState } from "react";
import { Package } from "lucide-react";
import { Chip, stamp } from "./ui.js";
import { ReportPhoto } from "./ReportPhoto.js";
import type { Report } from "./types.js";
const initialReportFilters = {
  reportSearch: "",
  reportKind: "",
  reportStatus: "",
  reportDate: "",
  oldestFirst: false,
};

export function useReportFilters() {
  const [values, setValues] = useState(initialReportFilters);
  const update = (changes: Partial<typeof initialReportFilters>) =>
    setValues((current) => ({ ...current, ...changes }));
  return { values, update };
}

export function ReportList({
  reports,
  filters,
  busy,
  tokenFor,
  withdraw,
}: {
  reports: Report[];
  filters: ReturnType<typeof useReportFilters>;
  busy: boolean;
  tokenFor: () => Promise<string>;
  withdraw: (id: string) => Promise<void>;
}) {
  const { values, update } = filters;
  const { reportSearch, reportKind, reportStatus, reportDate, oldestFirst } =
    values;
  const statusOf = (r: Report) =>
    r.withdrawnAt ? "Withdrawn" : r.closed ? "Recovered" : "Active";
  const reportResults = reports.filter(
    (r) =>
      (!reportKind || r.kind === reportKind) &&
      (!reportStatus || statusOf(r) === reportStatus) &&
      (!reportDate || r.occurred?.slice(0, 10) === reportDate) &&
      ((r.name ?? "") + " " + r.category)
        .toLowerCase()
        .includes(reportSearch.trim().toLowerCase()),
  );
  if (oldestFirst) reportResults.reverse();

  return (
    <section className="panel">
      {reports.length > 0 && (
        <div className="report-filters">
          <label>
            Search reports
            <input
              type="search"
              placeholder="Item name or category"
              value={reportSearch}
              onChange={(e) => update({ reportSearch: e.target.value })}
            />
          </label>
          <label>
            Report type
            <select
              value={reportKind}
              onChange={(e) => update({ reportKind: e.target.value })}
            >
              <option value="">All types</option>
              <option value="lost">Lost</option>
              <option value="found">Found</option>
            </select>
          </label>
          <label>
            Report status
            <select
              value={reportStatus}
              onChange={(e) => update({ reportStatus: e.target.value })}
            >
              <option value="">All statuses</option>
              <option>Active</option>
              <option>Recovered</option>
              <option>Withdrawn</option>
            </select>
          </label>
          <label>
            Item date (UTC)
            <input
              type="date"
              value={reportDate}
              onChange={(e) => update({ reportDate: e.target.value })}
            />
          </label>
          <label>
            Sort order
            <select
              value={oldestFirst ? "old" : "new"}
              onChange={(e) =>
                update({ oldestFirst: e.target.value === "old" })
              }
            >
              <option value="new">Newest first</option>
              <option value="old">Oldest first</option>
            </select>
          </label>
        </div>
      )}
      {reportResults.map((r) => (
        <div className="plain-row" key={r.id}>
          <span className="row-icon">
            <Package size={19} />
          </span>
          <div className="row-main">
            <strong>{r.name}</strong>
            <small>
              {r.kind === "lost" ? "Lost" : "Found"} · {r.category} · {r.place}
            </small>
            {r.evidence && (
              <details className="report-evidence">
                <summary>Photo analysis</summary>
                <p>{r.evidence.reason}</p>
                {r.evidence.observed.length > 0 && (
                  <p>Observed attributes: {r.evidence.observed.join(", ")}.</p>
                )}
                {r.evidence.uncertain.length > 0 && (
                  <p>Uncertain: {r.evidence.uncertain.join(", ")}.</p>
                )}
              </details>
            )}
            <details className="report-evidence">
              <summary>Report details</summary>
              <p>{r.description}</p>
              {r.hasPhoto && <ReportPhoto id={r.id} tokenFor={tokenFor} />}
              {r.occurred && <p>Item date {stamp(Date.parse(r.occurred))}</p>}
              {r.canWithdraw && (
                <button
                  className="link"
                  disabled={busy}
                  onClick={() => void withdraw(r.id)}
                >
                  Withdraw report
                </button>
              )}
            </details>
          </div>
          <Chip>
            {r.withdrawnAt
              ? "Withdrawn"
              : r.closed
                ? "Recovered"
                : r.job === "pending"
                  ? r.processing === "failed"
                    ? "Processing interrupted"
                    : "Processing"
                  : r.evidenceMode === "gemini"
                    ? "Gemini analyzed"
                    : "Deterministic processing"}
          </Chip>
        </div>
      ))}
      {reports.length > 0 && !reportResults.length && (
        <p className="empty">No reports match these filters.</p>
      )}
      {!reports.length && (
        <p className="empty">
          You have no reports. Add a lost or found item to get started.
        </p>
      )}
    </section>
  );
}
