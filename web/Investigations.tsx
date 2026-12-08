import { CaseList, labels } from "./ui.js";
import type { Case } from "./types.js";
export function Investigations({
  cases,
  open,
  filter,
  setFilter,
}: {
  cases: Case[];
  open: (id: string) => void;
  filter: string;
  setFilter: (filter: string) => void;
}) {
  return (
    <>
      <div className="pagehead">
        <div>
          <h1>Investigations</h1>
          <p>
            Review leads and compare the evidence behind each recommendation.
          </p>
        </div>
        <label className="inline">
          Status
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option>All</option>
            {Object.entries(labels).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>
      <section className="panel">
        <CaseList
          items={cases.filter((c) => filter === "All" || c.status === filter)}
          open={open}
        />
      </section>
    </>
  );
}
