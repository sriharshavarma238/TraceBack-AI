import { Chip, stamp } from "./ui.js";
import type { Workspace } from "./types.js";
export function ActivityPage({ data }: { data: Workspace }) {
  return (
    <>
      <div className="pagehead">
        <div>
          <h1>Agent activity</h1>
          <p>Execution records from workflows involving your reports.</p>
        </div>
      </div>
      <ol className="agent-stages" aria-label="Latest recorded stage execution">
        {[
          "Perception",
          "Matching",
          "Investigation",
          "Verification",
          "Recovery",
        ].map((stage) => {
          const latest = data.events.find((event) => event.agent === stage);
          return (
            <li className="panel" key={stage}>
              <strong>{stage}</strong>
              <small>
                {latest ? stamp(latest.at) : "No recorded execution"}
              </small>
              {latest && <Chip>{latest.status}</Chip>}
            </li>
          );
        })}
      </ol>
      {data.reports.some(
        (r) => !r.withdrawnAt && r.processing && r.processing !== "completed",
      ) && (
        <section className="panel">
          <h2>Report processing</h2>
          {data.reports
            .filter(
              (r) =>
                !r.withdrawnAt && r.processing && r.processing !== "completed",
            )
            .map((r) => (
              <p key={r.id}>
                {r.name} · <Chip>{r.processing}</Chip>
              </p>
            ))}
        </section>
      )}
      <section className="panel">
        {data.events.map((e) => (
          <div className="activity" key={e.id}>
            <strong>
              {e.agent} <Chip>{e.status}</Chip>
            </strong>
            <p>{e.summary}</p>
            <small>
              {e.tool} · {stamp(e.at)} · {e.at - e.start} ms
            </small>
          </div>
        ))}
        {!data.events.length && <p className="empty">No executions to show.</p>}
      </section>
    </>
  );
}
