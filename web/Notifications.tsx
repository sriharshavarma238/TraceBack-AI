import { Bell } from "lucide-react";
import { stamp } from "./ui.js";
import type { Notice } from "./types.js";
export function Notifications({
  notices,
  unread,
  busy,
  open,
  markRead,
}: {
  notices: Notice[];
  unread: number;
  busy: boolean;
  open: (id: string) => void;
  markRead: (id?: string) => Promise<void>;
}) {
  return (
    <>
      <div className="pagehead">
        <div>
          <h1>Notifications</h1>
          <p>
            {unread} unread · Updates about your reports, claims and handovers.
          </p>
        </div>
        <button
          className="ghost"
          disabled={busy || !unread}
          onClick={() => void markRead()}
        >
          Mark all as read
        </button>
      </div>
      <section className="panel">
        {notices.map((n) => (
          <div className="plain-row" key={n.id}>
            <Bell size={18} />
            <div className="row-main">
              <button className="link" onClick={() => open(n.caseId)}>
                {n.text}
              </button>
              <small>
                {stamp(n.at)} · {n.read ? "Read" : "Unread"}
              </small>
            </div>
            {!n.read && (
              <button
                className="ghost compact"
                disabled={busy}
                onClick={() => void markRead(n.id)}
              >
                Mark read
              </button>
            )}
          </div>
        ))}
        {!notices.length && <p className="empty">No notifications yet.</p>}
      </section>
    </>
  );
}
