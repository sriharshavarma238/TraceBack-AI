import type { ReactNode } from "react";
import { FolderSearch, ChevronRight } from "lucide-react";
import type { Case } from "./types.js";
export const stamp = (n: number) =>
  new Date(n).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
export function Brand() {
  return (
    <div className="brand">
      <img src="/mark.svg" alt="" />
      <span>
        TraceBack <strong>AI</strong>
        <small>CAMPUS LOST & FOUND</small>
      </span>
    </div>
  );
}
export function Chip({ children }: { children: ReactNode }) {
  return <span className="chip">{children}</span>;
}

export const labels: Record<string, string> = {
  challenge: "Ownership challenge",
  ambiguous: "Ambiguous lead",
  review: "Human review",
  verified: "Verified",
  rejected: "Declined",
  recovered: "Recovered",
};

export function CaseList({
  items,
  open,
}: {
  items: Case[];
  open: (id: string) => void;
}) {
  return items.length ? (
    items.map((c) => (
      <button className="row" key={c.id} onClick={() => open(c.id)}>
        <span className="row-icon">
          <FolderSearch size={20} />
        </span>
        <span className="row-main">
          <strong>
            {c.lostReport.name || c.foundReport.name || c.lostReport.category}
          </strong>
          <small>{labels[c.status]}</small>
        </span>
        <Chip>{c.score} / 100</Chip>
        <ChevronRight size={17} />
      </button>
    ))
  ) : (
    <p className="empty">
      No investigations to show. New reports are checked for leads
      automatically.
    </p>
  );
}
