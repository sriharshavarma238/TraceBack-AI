import { useState } from "react";
import type { ReactNode } from "react";
import type { Auth } from "firebase/auth";
import {
  ArrowRight,
  Compass,
  Package,
  Search,
  ShieldCheck,
} from "lucide-react";
import { Brand } from "./ui.js";
import { AuthDialog } from "./AuthDialog.js";
export function Landing({
  auth,
  sdk,
  busy,
  start,
  alert,
  onSuccess,
}: {
  auth: Auth | null;
  sdk: typeof import("firebase/auth") | null;
  busy: boolean;
  start: (scenario?: string) => Promise<void>;
  alert: ReactNode;
  onSuccess: () => void;
}) {
  const [showSignIn, setShowSignIn] = useState(false);
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="landing-header">
        <Brand />
        {auth && (
          <button className="ghost" onClick={() => setShowSignIn(true)}>
            Sign in
          </button>
        )}
      </header>
      <main id="main" className="landing">
        <div className="hero">
          <div>
            <p className="eyebrow">
              <Compass size={16} /> CAMPUS RECOVERY WORKSPACE
            </p>
            <h1>
              Lost.
              <br />
              Investigated.
              <br />
              <em>Found.</em>
            </h1>
            <p className="intro">
              TraceBack connects campus reports using item details, location,
              time and photo evidence. Verify ownership privately and arrange a
              safe handover.
            </p>
            <button
              className="primary"
              onClick={() => void start("success")}
              disabled={busy}
            >
              Try the guided demo <ArrowRight size={17} />
            </button>
            <p className="hero-note">
              No account required. Uses synthetic reports.
            </p>
          </div>
          <section className="workflow">
            <p className="eyebrow">FROM REPORT TO RETURN</p>
            <h2>Follow the evidence</h2>
            {[
              {
                icon: Package,
                title: "File a report",
                body: "Tell us what you lost or found.",
              },
              {
                icon: Search,
                title: "Investigate a lead",
                body: "See the evidence behind each match.",
              },
              {
                icon: ShieldCheck,
                title: "Verify and recover",
                body: "Answer a private question and confirm handover.",
              },
            ].map(({ icon: Icon, title, body }) => (
              <div className="step" key={title}>
                <span>
                  <Icon size={19} />
                </span>
                <div>
                  <h3>{title}</h3>
                  <p>{body}</p>
                </div>
              </div>
            ))}
          </section>
        </div>
        {alert}
        {busy && <p role="status">Preparing your isolated demo…</p>}
        <section className="demo-options">
          <h2>Explore another scenario</h2>
          <p>
            Each demo uses isolated synthetic data and offers both participant
            views.
          </p>
          <div className="actions">
            <button
              className="ghost"
              disabled={busy}
              onClick={() => void start("ambiguous")}
            >
              Ambiguous evidence
            </button>
            <button
              className="ghost"
              disabled={busy}
              onClick={() => void start("fraud")}
            >
              Incorrect ownership claim
            </button>
            <button
              className="ghost"
              disabled={busy}
              onClick={() => void start()}
            >
              Start with empty reports
            </button>
            <button
              className="ghost"
              disabled={busy}
              onClick={() => void start("missing")}
            >
              Missing evidence
            </button>
            <button
              className="ghost"
              disabled={busy}
              onClick={() => void start("unrelated")}
            >
              Unrelated reports
            </button>
          </div>
        </section>
      </main>
      {showSignIn && auth && sdk && (
        <AuthDialog
          auth={auth}
          sdk={sdk}
          onClose={() => setShowSignIn(false)}
          onSuccess={() => {
            setShowSignIn(false);
            onSuccess();
          }}
        />
      )}
      <footer className="landing-footer">
        <strong>TraceBack AI</strong>
        <p>
          Five agents handle perception, matching, investigation, verification
          and recovery. The public demo uses deterministic matching. Campus
          reports can opt into Gemini analysis.
        </p>
      </footer>
    </>
  );
}
