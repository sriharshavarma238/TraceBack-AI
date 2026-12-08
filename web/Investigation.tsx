import { Check, MapPin } from "lucide-react";
import { Chip, labels, stamp } from "./ui.js";
import type { Case } from "./types.js";
import { ReportPhoto } from "./ReportPhoto.js";
export function Investigation({
  match,
  go,
  tokenFor,
  busy,
  action,
  code,
}: {
  match: Case;
  go: (view: string) => void;
  tokenFor: () => Promise<string>;
  busy: boolean;
  action: (name: string, body: object) => Promise<void>;
  code: string;
}) {
  return (
    <>
      <button className="link back" onClick={() => go("Investigations")}>
        ← All investigations
      </button>
      <div className="pagehead">
        <div>
          <h1>
            {match.lostReport.name ||
              match.foundReport.name ||
              match.lostReport.category}
          </h1>
          <p>
            <Chip>{labels[match.status]}</Chip>
          </p>
        </div>
        <div className="score">
          <strong>{match.score}</strong>
          <span>Evidence strength / 100</span>
        </div>
      </div>
      <EvidenceComparison match={match} tokenFor={tokenFor} />
      <section className="panel case-panel">
        <h2>
          {match.status === "verified" || match.status === "recovered"
            ? "Recovery coordination"
            : "Ownership verification"}
        </h2>
        <OwnershipActions match={match} busy={busy} action={action} />
        <RecoveryActions
          match={match}
          busy={busy}
          action={action}
          code={code}
        />
      </section>
    </>
  );
}
type CaseActions = {
  match: Case;
  busy: boolean;
  action: (name: string, body: object) => Promise<void>;
};

function EvidenceComparison({
  match,
  tokenFor,
}: {
  match: Case;
  tokenFor: () => Promise<string>;
}) {
  return (
    <>
      <div className="fields evidence">
        {[match.lostReport, match.foundReport].map((r, i) => (
          <section className="panel" key={r.kind}>
            <h2>{i === 0 ? "Lost report" : "Found report"}</h2>
            <p>{r.name || r.category}</p>
            {r.description && <p>{r.description}</p>}
            {r.hasPhoto && (
              <ReportPhoto key={r.id} id={r.id} tokenFor={tokenFor} />
            )}
            {!r.description && (
              <p className="muted">
                The other participant’s report details and photo are private.
              </p>
            )}
            {r.place && (
              <p>
                <MapPin size={15} /> {r.place}
              </p>
            )}
            <small>
              {r.occurred ? stamp(Date.parse(r.occurred)) : "Time unavailable"}{" "}
              ·{" "}
              {r.evidenceMode === "gemini"
                ? "Gemini analyzed"
                : "Deterministic processing"}
            </small>
          </section>
        ))}
      </div>
      <section className="panel case-panel">
        <h2>Evidence breakdown</h2>
        <p>
          <strong>
            {Math.round(match.completeness * 100)}% evidence coverage.
          </strong>{" "}
          The overall score starts with the weighted average of the rows below,
          discounts incomplete coverage, and subtracts 20 points per
          contradiction.
        </p>
        {["Appearance", "Brand and model", "Timeline"]
          .filter((label) => !match.factors.some((f) => f.label === label))
          .map((label) => (
            <p className="muted" key={label}>
              {label}: insufficient comparable evidence.
            </p>
          ))}
        {match.factors.map((f) => (
          <div className="factor" key={f.label}>
            <span>
              <strong>{f.label}</strong>
              <small>
                {f.detail} · weight {f.weight}
              </small>
            </span>
            <meter aria-label={f.label} min={0} max={1} value={f.value} />
            <span>{Math.round(f.value * 100)}%</span>
          </div>
        ))}
        {match.contradictions.map((c) => (
          <p className="warning" key={c}>
            {c}
          </p>
        ))}
        <p className="muted">
          The score measures available evidence. Ownership requires separate
          verification.
        </p>
        <p className="muted">Investigation opened {stamp(match.created)}.</p>
        {match.status === "ambiguous" && (
          <p>
            Next step: submit a private identifying feature for the finder to
            review.
          </p>
        )}
        {match.status === "review" && (
          <p>
            Awaiting finder review. Evidence strength alone cannot confirm
            ownership.
          </p>
        )}
      </section>
    </>
  );
}

function OwnershipActions({ match, busy, action }: CaseActions) {
  return (
    <>
      {match.question && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void action("answer", {
              answer: new FormData(e.currentTarget).get("answer"),
            });
          }}
        >
          <label>
            {match.question}
            <input
              name="answer"
              required
              minLength={2}
              maxLength={100}
              autoComplete="off"
            />
          </label>
          <small>
            {match.status === "ambiguous"
              ? "Your answer will go to human review."
              : match.automaticAttemptsLeft > 0
                ? match.automaticAttemptsLeft +
                  " automatic attempts remaining before human review."
                : "Your answer will be reviewed by the finder."}
          </small>
          <button className="primary" disabled={busy}>
            Submit ownership answer
          </button>
        </form>
      )}
      {match.status === "review" &&
        (match.role === "finder" ? (
          <>
            <p>Claimant’s submitted evidence: {match.submittedAnswer}</p>
            <p>
              Compare it with the private feature you recorded and verify the
              claim in person if needed.
            </p>
            <div className="actions">
              <button
                className="primary"
                disabled={busy}
                onClick={() => void action("review", { approve: true })}
              >
                Approve claim
              </button>
              <button
                className="ghost"
                disabled={busy}
                onClick={() => void action("review", { approve: false })}
              >
                Decline claim
              </button>
            </div>
          </>
        ) : (
          <p>The finder will review your submitted evidence.</p>
        ))}
      {match.status === "challenge" && match.role === "finder" && (
        <p>
          Waiting for the claimant to answer the private ownership question.
        </p>
      )}
      {match.status === "ambiguous" && match.role === "finder" && (
        <p>
          The evidence is ambiguous. A claimant response will open human review.
        </p>
      )}
      {match.status === "rejected" && <p>This claim was declined.</p>}
    </>
  );
}

function RecoveryActions({
  match,
  busy,
  action,
  code,
}: CaseActions & { code: string }) {
  return (
    <>
      {match.instructions && <p>{match.instructions}</p>}
      {match.status === "verified" &&
        (match.role === "owner" ? (
          <>
            <p>Share your code with the finder at the handover.</p>
            {code && (
              <p role="status" className="handover">
                {code}
              </p>
            )}
            <button
              className="primary"
              disabled={
                busy || (!!match.codeExpires && match.codeExpires > Date.now())
              }
              onClick={() => void action("code", {})}
            >
              Generate handover code
            </button>
            {match.codeExpires && (
              <p className="muted">Code expires {stamp(match.codeExpires)}.</p>
            )}
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void action("handover", {
                code: new FormData(e.currentTarget).get("code"),
              });
            }}
          >
            <label>
              Owner’s handover code
              <input
                name="code"
                inputMode="numeric"
                pattern="[0-9]{8}"
                maxLength={8}
                required
                autoComplete="off"
              />
            </label>
            <button className="primary" disabled={busy}>
              Confirm handover
            </button>
          </form>
        ))}
      {match.status === "recovered" && (
        <div className="recovery-summary">
          <p>
            <Check size={17} /> Handover confirmed. This case is closed.
          </p>
          {match.recoveredAt && (
            <p>
              Item returned {stamp(match.recoveredAt)}. Both reports are marked
              recovered.
            </p>
          )}
        </div>
      )}
    </>
  );
}
