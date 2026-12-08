import { useFirebaseAuth } from "./useFirebaseAuth.js";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  Bell,
  ChevronRight,
  ClipboardList,
  FolderSearch,
  LayoutGrid,
  LogOut,
  ShieldCheck,
} from "lucide-react";
import { Brand, labels } from "./ui.js";
import { api, ApiError } from "./api.js";
import type { Demo, Workspace } from "./types.js";
import { ActivityPage } from "./ActivityPage.js";
import { Investigation } from "./Investigation.js";
import { Investigations } from "./Investigations.js";
import { Landing } from "./Landing.js";
import { Notifications } from "./Notifications.js";
import { Overview } from "./Overview.js";
import { ReportForm } from "./ReportForm.js";
import { ReportList, useReportFilters } from "./ReportList.js";
import "./style.css";

const nav = [
  { title: "Overview", icon: LayoutGrid },
  { title: "Reports", icon: ClipboardList },
  { title: "Investigations", icon: FolderSearch },
  { title: "Notifications", icon: Bell },
  { title: "Activity", icon: Activity },
  { title: "Settings", icon: ShieldCheck },
];
const initial: Workspace = { reports: [], cases: [], notices: [], events: [] };
function readRoute(): {
  page: string;
  selected: string;
  form: "lost" | "found" | null;
} {
  const params = new URLSearchParams(location.search);
  const page =
    nav.find(({ title }) => title.toLowerCase() === params.get("view"))
      ?.title ?? "Overview";
  const report = params.get("report");
  return {
    page,
    selected: page === "Investigations" ? (params.get("case") ?? "") : "",
    form:
      page === "Reports" && (report === "lost" || report === "found")
        ? report
        : null,
  };
}
function readDemo() {
  try {
    return JSON.parse(
      sessionStorage.getItem("traceback-demo") || "null",
    ) as Demo | null;
  } catch {
    return null;
  }
}
async function compress(file: File) {
  if (
    !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
    file.size > 10 * 1024 * 1024
  )
    throw new Error("Choose a PNG, JPEG, or WebP photo under 10 MB.");
  const image = await createImageBitmap(file);
  try {
    const ratio = Math.min(1, 900 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * ratio));
    canvas.height = Math.max(1, Math.round(image.height * ratio));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Photo compression is unavailable.");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.75);
  } finally {
    image.close();
  }
}
function App() {
  const [demo, setDemo] = useState(readDemo),
    [role, setRole] = useState<"owner" | "finder">(() =>
      sessionStorage.getItem("traceback-role") === "finder"
        ? "finder"
        : "owner",
    );
  const { client, user } = useFirebaseAuth();
  const [{ page, selected, form }, setRoute] = useState(readRoute),
    [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [data, setData] = useState(initial),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState(""),
    [error, setError] = useState(""),
    [code, setCode] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const reportFilters = useReportFilters();
  const [caseFilter, setCaseFilter] = useState("All");
  const running = useRef(false);
  const revision = useRef(0);
  const tokenFor = () =>
    demo
      ? Promise.resolve(demo.tokens[role])
      : (user?.getIdToken() ?? Promise.resolve(""));
  const active = !!demo || !!user?.emailVerified;
  useEffect(() => {
    function restore() {
      setRoute(readRoute());
      setCode("");
      setError("");
      setStatus("");
      setRequestKey(crypto.randomUUID());
    }
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  useEffect(() => {
    if (!demo && !user?.emailVerified) return;
    let cancel = false;
    const update = async () => {
      const readRevision = revision.current;
      try {
        const token = demo ? demo.tokens[role] : await user?.getIdToken();
        const result = await api<Workspace>("/workspace", token);
        if (!cancel && readRevision === revision.current) setData(result);
      } catch (e) {
        if (cancel || readRevision !== revision.current) return;
        if (demo && e instanceof ApiError && e.status === 401) {
          sessionStorage.removeItem("traceback-demo");
          setDemo(null);
          setData(initial);
          setError("Your demo expired. Start a new session to continue.");
        } else
          setError(
            e instanceof Error
              ? e.message
              : "The workspace could not be loaded.",
          );
      }
    };
    void update();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && !running.current)
        void update();
    }, 25000);
    return () => {
      cancel = true;
      clearInterval(timer);
    };
  }, [demo, role, user]);
  function go(
    view: string,
    id = "",
    kind: "lost" | "found" | null = null,
    replace = false,
  ) {
    const url = new URL(location.href);
    url.searchParams.delete("view");
    url.searchParams.delete("case");
    url.searchParams.delete("report");
    url.hash = "";
    if (view !== "Overview") url.searchParams.set("view", view.toLowerCase());
    if (id) url.searchParams.set("case", id);
    if (kind) url.searchParams.set("report", kind);
    if (url.href !== location.href) {
      if (replace) history.replaceState(null, "", url);
      else history.pushState(null, "", url);
      window.scrollTo(0, 0);
    }
    setRoute({ page: view, selected: id, form: kind });
    setMenuOpen(false);
    setCode("");
    setError("");
    setStatus("");
  }
  function open(id: string) {
    go("Investigations", id);
  }
  async function run(task: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    revision.current++;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The operation failed.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  async function refresh() {
    setData(await api<Workspace>("/workspace", await tokenFor()));
  }
  async function start(scenario?: string) {
    await run(async () => {
      const result = await api<Demo>("/demo", "", { scenario });
      sessionStorage.setItem("traceback-demo", JSON.stringify(result));
      setData(initial);
      setDemo(result);
      setRole("owner");
      sessionStorage.setItem("traceback-role", "owner");
      go("Overview");
    });
  }
  function startReport(kind: "lost" | "found") {
    go("Reports", "", kind);
    setRequestKey(crypto.randomUUID());
  }
  function switchRole() {
    setData(initial);
    setCode("");
    setError("");
    setStatus("");
    const next = role === "owner" ? "finder" : "owner";
    sessionStorage.setItem("traceback-role", next);
    setRole(next);
  }
  async function signOut() {
    await run(async () => {
      if (demo) {
        sessionStorage.removeItem("traceback-demo");
        setDemo(null);
      } else if (client) await client.sdk.signOut(client.auth);
      setData(initial);
      go("Overview");
    });
  }
  async function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    await run(async () => {
      const {
        name,
        category,
        description,
        place,
        secret,
        instructions,
        occurred,
        lat,
        lng,
        brand,
      } = Object.fromEntries(values);
      const file = values.get("photo");
      if (Boolean(lat) !== Boolean(lng))
        throw new Error("Enter both latitude and longitude.");
      const id = await api<{ id: string }>(
        "/reports",
        await tokenFor(),
        {
          kind: form,
          name,
          category,
          description,
          place,
          secret,
          brand,
          semanticConsent: values.get("semanticConsent") === "on",
          instructions: instructions || undefined,
          occurred: occurred
            ? new Date(String(occurred)).toISOString()
            : undefined,
          point:
            lat && lng ? { lat: Number(lat), lng: Number(lng) } : undefined,
          image:
            file instanceof File && file.size
              ? await compress(file)
              : undefined,
          aiConsent: values.get("consent") === "on",
        },
        { "Idempotency-Key": requestKey },
      );
      await refresh();
      go("Reports", "", null, true);
      setStatus(
        "Report saved. Matching has started for case reference " +
          id.id.slice(0, 8) +
          ".",
      );
    });
  }
  const match = data.cases.find((c) => c.id === selected);
  const unread = data.notices.filter((n) => !n.read).length;
  async function action(name: string, body: object) {
    if (!match) return;
    await run(async () => {
      const result = await api<{ status?: string; code?: string }>(
        "/cases/" + match.id + "/" + name,
        await tokenFor(),
        body,
      );
      if (result.code) setCode(result.code);
      else
        setStatus(
          result.status === "challenge"
            ? "The answer did not match. You can try again."
            : labels[result.status || ""] || "Case updated.",
        );
      await refresh();
    });
  }
  async function withdraw(id: string) {
    if (!window.confirm("Withdraw this report from future matching?")) return;
    await run(async () => {
      await api("/reports/" + id + "/withdraw", await tokenFor(), {});
      await refresh();
      setStatus("Report withdrawn.");
    });
  }
  async function markRead(id?: string) {
    await run(async () => {
      await api(
        id ? "/notices/" + id + "/read" : "/notices/read-all",
        await tokenFor(),
        {},
      );
      await refresh();
    });
  }
  const alert = (
    <>
      <div role="alert">
        {error && <p className="feedback error">{error}</p>}
      </div>
      <div role="status">{status && <p className="feedback">{status}</p>}</div>
    </>
  );
  if (!active)
    return (
      <Landing
        auth={client?.auth ?? null}
        sdk={client?.sdk ?? null}
        busy={busy}
        start={start}
        alert={alert}
        onSuccess={() => go("Overview")}
      />
    );
  return (
    <div className="shell">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <aside className={"sidebar" + (menuOpen ? " sidebar-open" : "")}>
        <Brand />
        <button
          type="button"
          className="mobile-nav-toggle ghost"
          aria-expanded={menuOpen}
          aria-controls="workspace-nav"
          onClick={() => setMenuOpen(!menuOpen)}
        >
          Menu
        </button>
        <nav id="workspace-nav" aria-label="Workspace">
          {nav.map(({ title, icon: Icon }) => (
            <button
              key={title}
              aria-current={page === title ? "page" : undefined}
              onClick={() => go(title)}
            >
              <Icon size={18} />
              {title}
              {title === "Notifications" && unread > 0 && (
                <span className="nav-count" aria-label={unread + " unread"}>
                  {unread}
                </span>
              )}
            </button>
          ))}
        </nav>
        <button className="leave" onClick={() => void signOut()}>
          <LogOut size={17} />
          {demo ? "Exit demo" : "Sign out"}
        </button>
      </aside>
      <main id="main" className="workspace">
        <header className="top">
          <span>
            Campus workspace <ChevronRight size={14} /> {page}
          </span>
          {demo && (
            <button
              className="ghost compact"
              onClick={switchRole}
              disabled={busy}
            >
              Demo · {role === "owner" ? "Owner" : "Finder"}{" "}
              <span aria-hidden="true">⇄</span>
              <span className="sr-only">, switch role</span>
            </button>
          )}
        </header>
        <div className="content">
          {alert}
          {page === "Overview" && (
            <Overview {...{ data, demo, startReport, go, open }} />
          )}
          {page === "Reports" && (
            <>
              <div className="pagehead">
                <div>
                  <h1>{form ? "Report an item " + form : "Reports"}</h1>
                  <p>
                    {form
                      ? "Private evidence stays accessible only to the verification workflow."
                      : "View the reports you have filed."}
                  </p>
                </div>
                <div className="actions">
                  <button
                    className="ghost"
                    onClick={() => startReport("found")}
                  >
                    Report found
                  </button>
                  <button
                    className="primary"
                    onClick={() => startReport("lost")}
                  >
                    Report lost
                  </button>
                </div>
              </div>
              {form ? (
                <ReportForm
                  {...{ form, requestKey, submitReport, busy }}
                  demo={!!demo}
                  cancel={() => go("Reports")}
                />
              ) : (
                <ReportList
                  filters={reportFilters}
                  reports={data.reports}
                  busy={busy}
                  tokenFor={tokenFor}
                  withdraw={withdraw}
                />
              )}
            </>
          )}
          {page === "Investigations" && !match && (
            <Investigations
              cases={data.cases}
              open={open}
              filter={caseFilter}
              setFilter={setCaseFilter}
            />
          )}
          {page === "Investigations" && match && (
            <Investigation {...{ match, go, tokenFor, busy, action, code }} />
          )}
          {page === "Notifications" && (
            <Notifications
              notices={data.notices}
              {...{ unread, busy, open, markRead }}
            />
          )}
          {page === "Activity" && <ActivityPage data={data} />}
          {page === "Settings" && (
            <>
              <div className="pagehead">
                <div>
                  <h1>Settings and help</h1>
                  <p>{demo ? "Isolated evaluator session" : user?.email}</p>
                </div>
              </div>
              <section className="panel">
                <h2>Privacy and evidence</h2>
                <p>
                  Gemini processing is opt-in for photos and item descriptions.
                  Photo analysis can be incomplete, and the workspace can
                  continue with deterministic matching when it is unavailable.
                </p>
                <p>
                  Use a staffed location for recovery. Only provide the handover
                  code when the item is ready to be exchanged.
                </p>
                {demo && (
                  <button className="ghost" onClick={() => go("Overview")}>
                    Open the guided walkthrough
                  </button>
                )}
              </section>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
