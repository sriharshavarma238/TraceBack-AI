import {
  ArrowDownLeft,
  Check,
  ClipboardList,
  Compass,
  FolderSearch,
  KeyRound,
  Plus,
  ChevronRight,
} from "lucide-react";
import { CaseList } from "./ui.js";
import type { Demo, Workspace } from "./types.js";
export function Overview({
  data,
  demo,
  startReport,
  go,
  open,
}: {
  data: Workspace;
  demo: Demo | null;
  startReport: (kind: "lost" | "found") => void;
  go: (view: string) => void;
  open: (id: string) => void;
}) {
  const counts = [
    [
      "Active reports",
      data.reports.filter((r) => !r.closed && !r.withdrawnAt).length,
      ClipboardList,
    ],
    [
      "Open investigations",
      data.cases.filter((c) => !["rejected", "recovered"].includes(c.status))
        .length,
      FolderSearch,
    ],
    [
      "Awaiting verification",
      data.cases.filter((c) =>
        ["challenge", "ambiguous", "review"].includes(c.status),
      ).length,
      KeyRound,
    ],
    ["Recovered items", data.reports.filter((r) => r.closed).length, Check],
  ] as const;

  return (
    <>
      <div className="pagehead">
        <div>
          <p className="eyebrow">CASE DESK</p>
          <h1>Overview</h1>
          <p>Track your reports and move promising leads toward recovery.</p>
        </div>
        <div className="actions">
          <button className="ghost" onClick={() => startReport("found")}>
            <ArrowDownLeft size={16} /> Report found
          </button>
          <button className="primary" onClick={() => startReport("lost")}>
            <Plus size={17} /> Report lost
          </button>
        </div>
      </div>
      {demo && (
        <section className="demo-banner">
          <Compass size={22} />
          <div>
            <h2>Evaluator demo</h2>
            <p>
              {data.cases.some((item) => item.status === "recovered")
                ? "Handover complete. Review the closed investigation, recovery notification, or recorded agent activity."
                : demo.scenario === "custom"
                  ? "Submit reports as the owner and finder to start a case."
                  : demo.scenario === "unrelated"
                    ? "The reports describe different categories. Open Investigations to see why no candidate was created."
                    : demo.scenario === "missing"
                      ? "The lost report has no time or photo. Open the investigation to see how missing evidence affects the score."
                      : demo.scenario === "ambiguous"
                        ? "This synthetic case has conflicting location and color evidence. Submit an answer, then switch to Finder to review it."
                        : demo.scenario === "fraud"
                          ? "Try three incorrect answers, switch to Finder and decline the claim."
                          : "Open the synthetic investigation and answer “silver star under cap”. Generate a code, switch to Finder, then confirm handover."}
            </p>
          </div>
        </section>
      )}
      <div className="stats">
        {counts.map(([name, count, Icon]) => (
          <div className="stat" key={name}>
            <Icon size={19} />
            <strong>{count}</strong>
            <span>{name}</span>
          </div>
        ))}
      </div>
      <div className="overview-grid">
        <section className="panel">
          <div className="sectionhead">
            <h2>Recent investigations</h2>
            <button className="link" onClick={() => go("Investigations")}>
              View all <ChevronRight size={15} />
            </button>
          </div>
          <CaseList items={data.cases.slice(0, 4)} open={open} />
        </section>
        <section className="panel">
          <h2>Recent activity</h2>
          {data.events.slice(0, 4).map((e) => (
            <div className="activity" key={e.id}>
              <strong>{e.agent}</strong>
              <p>{e.summary}</p>
            </div>
          ))}
          {!data.events.length && (
            <p className="empty">
              Agent activity appears when a report is processed.
            </p>
          )}
        </section>
      </div>
    </>
  );
}
