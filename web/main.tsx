import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  ArrowDownLeft,
  ArrowRight,
  Bell,
  Check,
  ChevronRight,
  ClipboardList,
  Compass,
  FolderSearch,
  KeyRound,
  LayoutGrid,
  LogOut,
  MapPin,
  Package,
  Plus,
  Search,
  ShieldCheck,
} from "lucide-react";
import "./style.css";

type Report = {
  id: string;
  kind: string;
  name?: string;
  category: string;
  description?: string;
  place?: string;
  occurred?: string;
  evidenceMode?: string;
  evidence?: { reason: string; observed: string[]; uncertain: string[] };
  job?: string;
  attempts?: number;
  closed?: boolean;
};
type Case = {
  id: string;
  role: "owner" | "finder";
  score: number;
  status: string;
  attempts: number;
  question: string | null;
  submittedAnswer?: string;
  instructions: string | null;
  codeExpires: number | null;
  lostReport: Report;
  foundReport: Report;
  factors: { label: string; value: number; detail: string }[];
  contradictions: string[];
};
type Notice = {
  id: string;
  caseId: string;
  text: string;
  read: boolean;
  at: number;
};
type Event = {
  id: string;
  agent: string;
  status: string;
  summary: string;
  tool: string;
  start: number;
  at: number;
};
type Workspace = {
  reports: Report[];
  cases: Case[];
  notices: Notice[];
  events: Event[];
};
type Demo = { tokens: { owner: string; finder: string }; scenario: string };
type AuthUser = import("firebase/auth").User;
const nav = [
  { title: "Overview", icon: LayoutGrid },
  { title: "Reports", icon: ClipboardList },
  { title: "Investigations", icon: FolderSearch },
  { title: "Notifications", icon: Bell },
  { title: "Activity", icon: Activity },
  { title: "Settings", icon: ShieldCheck },
];
const categories = [
  "Backpack",
  "Electronics",
  "Keys",
  "Bottle",
  "Clothing",
  "Other",
  "Sensitive",
];
const labels: Record<string, string> = {
  challenge: "Ownership challenge",
  ambiguous: "Ambiguous lead",
  review: "Human review",
  verified: "Verified",
  rejected: "Declined",
  recovered: "Recovered",
};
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
class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
const stamp = (n: number) =>
  new Date(n).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
async function api<T>(
  path: string,
  token = "",
  body?: object,
  headers: Record<string, string> = {},
): Promise<T> {
  const response = await fetch("/api" + path, {
    method: body ? "POST" : "GET",
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(90000),
  });
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok || !data)
    throw new ApiError(
      response.status,
      data?.error || "The service is unavailable. Please try again.",
    );
  return data as T;
}
function Brand() {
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
function Chip({ children }: { children: ReactNode }) {
  return <span className="chip">{children}</span>;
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
    ),
    [user, setUser] = useState<AuthUser | null>(null),
    [auth, setAuth] = useState<import("firebase/auth").Auth | null>(null);
  const [{ page, selected, form }, setRoute] = useState(readRoute),
    [filter, setFilter] = useState("All"),
    [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [data, setData] = useState(initial),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState(""),
    [error, setError] = useState(""),
    [code, setCode] = useState("");
  const [showSignIn, setShowSignIn] = useState(false);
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
    let cancel = false,
      dispose: (() => void) | undefined;
    void api<{ firebase: Record<string, string> | null }>("/config")
      .then(async ({ firebase }) => {
        if (!firebase || cancel) return;
        const [{ initializeApp }, { getAuth, onAuthStateChanged }] =
          await Promise.all([import("firebase/app"), import("firebase/auth")]);
        if (cancel) return;
        const instance = getAuth(initializeApp(firebase));
        setAuth(instance);
        dispose = onAuthStateChanged(instance, setUser);
      })
      .catch(() => {});
    return () => {
      cancel = true;
      dispose?.();
    };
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
        } else setError((e as Error).message);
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
      } else if (auth) {
        const firebase = await import("firebase/auth");
        await firebase.signOut(auth);
      }
      setData(initial);
      go("Overview");
    });
  }
  async function signIn(event: FormEvent<HTMLFormElement>, register: boolean) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    if (!auth) return;
    await run(async () => {
      const firebase = await import("firebase/auth"),
        email = String(fields.get("email")),
        password = String(fields.get("password"));
      if (register) {
        const created = await firebase.createUserWithEmailAndPassword(
          auth,
          email,
          password,
        );
        await firebase.sendEmailVerification(created.user);
        await firebase.signOut(auth);
        setStatus("Check your inbox to verify your address, then sign in.");
      } else {
        const result = await firebase.signInWithEmailAndPassword(
          auth,
          email,
          password,
        );
        if (!result.user.emailVerified) {
          await firebase.signOut(auth);
          throw new Error("Verify your email before signing in.");
        }
        go("Overview");
      }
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
      <>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <header className="landing-header">
          <Brand />
          {auth && (
            <button
              className="ghost"
              onClick={() => setShowSignIn(!showSignIn)}
            >
              {showSignIn ? "Close sign-in" : "Sign in"}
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
                time and photo evidence. Verify ownership privately and arrange
                a safe handover.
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
          {showSignIn && auth && (
            <section className="panel">
              <h2>Campus account</h2>
              <form
                onSubmit={(e) =>
                  void signIn(
                    e,
                    (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                      "value",
                    ) === "register",
                  )
                }
              >
                <label>
                  Email
                  <input
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                  />
                </label>
                <label>
                  Password
                  <input
                    name="password"
                    type="password"
                    minLength={6}
                    autoComplete="current-password"
                    required
                  />
                </label>
                <div className="actions">
                  <button className="primary" disabled={busy}>
                    Sign in
                  </button>
                  <button className="ghost" value="register" disabled={busy}>
                    Create account
                  </button>
                </div>
              </form>
            </section>
          )}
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
            </div>
          </section>
        </main>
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
  const counts = [
    [
      "Active reports",
      data.reports.filter((r) => !r.closed).length,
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
  const listCases = (items: Case[]) =>
    items.length ? (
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
  return (
    <div className="shell">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <aside className="sidebar">
        <Brand />
        <nav aria-label="Workspace">
          {nav.map(({ title, icon: Icon }) => (
            <button
              key={title}
              aria-current={page === title ? "page" : undefined}
              onClick={() => go(title)}
            >
              <Icon size={18} />
              {title}
              {title === "Notifications" &&
                data.notices.some((n) => !n.read) && (
                  <span className="dot" aria-label="Unread notifications" />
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
            <>
              <div className="pagehead">
                <div>
                  <p className="eyebrow">CASE DESK</p>
                  <h1>Overview</h1>
                  <p>
                    Track your reports and move promising leads toward recovery.
                  </p>
                </div>
                <div className="actions">
                  <button
                    className="ghost"
                    onClick={() => startReport("found")}
                  >
                    <ArrowDownLeft size={16} /> Report found
                  </button>
                  <button
                    className="primary"
                    onClick={() => startReport("lost")}
                  >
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
                      {demo.scenario === "custom"
                        ? "Submit reports as the owner and finder to start a case."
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
                    <button
                      className="link"
                      onClick={() => go("Investigations")}
                    >
                      View all <ChevronRight size={15} />
                    </button>
                  </div>
                  {listCases(data.cases.slice(0, 4))}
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
                <section className="panel">
                  <form key={requestKey} onSubmit={(e) => void submitReport(e)}>
                    <div className="fields">
                      <label>
                        Item name
                        <input
                          name="name"
                          required
                          minLength={2}
                          maxLength={80}
                        />
                      </label>
                      <label>
                        Category
                        <select name="category">
                          {categories.map((c) => (
                            <option key={c}>{c}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Location
                        <input
                          name="place"
                          required
                          minLength={2}
                          maxLength={100}
                        />
                      </label>
                      <label>
                        Date and time
                        <input name="occurred" type="datetime-local" required />
                      </label>
                    </div>
                    <label>
                      Brand and model (optional)
                      <input name="brand" maxLength={70} />
                    </label>
                    <label>
                      Description
                      <textarea
                        name="description"
                        required
                        minLength={5}
                        maxLength={600}
                      />
                    </label>
                    <label>
                      Private identifying feature
                      <input
                        name="secret"
                        required
                        minLength={3}
                        maxLength={100}
                        autoComplete="off"
                      />
                    </label>
                    {form === "found" && (
                      <label>
                        Safe handover instructions
                        <input
                          name="instructions"
                          maxLength={300}
                          placeholder="Staffed campus desk"
                        />
                      </label>
                    )}
                    <label>
                      Item photo {form === "lost" ? "(optional)" : ""}
                      <input
                        type="file"
                        name="photo"
                        required={form === "found"}
                        accept="image/png,image/jpeg,image/webp"
                      />
                    </label>
                    {demo ? (
                      <p className="muted">
                        Use synthetic information. Custom demo reports use
                        deterministic matching.
                      </p>
                    ) : (
                      <>
                        <label className="checkbox">
                          <input type="checkbox" name="consent" /> Allow Gemini
                          to process this item photo. Use photos without
                          personal or sensitive details.
                        </label>
                        <label className="checkbox">
                          <input type="checkbox" name="semanticConsent" /> Allow
                          Gemini to compare the item name and description. Leave
                          out personal information.
                        </label>
                      </>
                    )}
                    <details>
                      <summary>Optional coordinates</summary>
                      <div className="fields">
                        <label>
                          Latitude
                          <input
                            name="lat"
                            type="number"
                            min="-90"
                            max="90"
                            step="any"
                          />
                        </label>
                        <label>
                          Longitude
                          <input
                            name="lng"
                            type="number"
                            min="-180"
                            max="180"
                            step="any"
                          />
                        </label>
                      </div>
                    </details>
                    <div className="actions">
                      <button className="primary" disabled={busy}>
                        {busy ? "Submitting…" : "Submit report"}
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => go("Reports")}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                </section>
              ) : (
                <section className="panel">
                  {data.reports.map((r) => (
                    <div className="plain-row" key={r.id}>
                      <span className="row-icon">
                        <Package size={19} />
                      </span>
                      <div className="row-main">
                        <strong>{r.name}</strong>
                        <small>
                          {r.kind === "lost" ? "Lost" : "Found"} · {r.category}{" "}
                          · {r.place}
                        </small>
                        {r.evidence && (
                          <details className="report-evidence">
                            <summary>Photo analysis</summary>
                            <p>{r.evidence.reason}</p>
                            {r.evidence.observed.length > 0 && (
                              <p>
                                Observed attributes:{" "}
                                {r.evidence.observed.join(", ")}.
                              </p>
                            )}
                            {r.evidence.uncertain.length > 0 && (
                              <p>
                                Uncertain: {r.evidence.uncertain.join(", ")}.
                              </p>
                            )}
                          </details>
                        )}
                      </div>
                      <Chip>
                        {r.closed
                          ? "Recovered"
                          : r.job === "pending"
                            ? r.attempts === 3
                              ? "Processing interrupted"
                              : "Processing"
                            : r.evidenceMode === "gemini"
                              ? "Gemini analyzed"
                              : "Deterministic processing"}
                      </Chip>
                    </div>
                  ))}
                  {!data.reports.length && (
                    <p className="empty">
                      You have no reports. Add a lost or found item to get
                      started.
                    </p>
                  )}
                </section>
              )}
            </>
          )}
          {page === "Investigations" && !match && (
            <>
              <div className="pagehead">
                <div>
                  <h1>Investigations</h1>
                  <p>
                    Review leads and compare the evidence behind each
                    recommendation.
                  </p>
                </div>
                <label className="inline">
                  Status
                  <select
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                  >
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
                {listCases(
                  data.cases.filter(
                    (c) => filter === "All" || c.status === filter,
                  ),
                )}
              </section>
            </>
          )}
          {page === "Investigations" && match && (
            <>
              <button
                className="link back"
                onClick={() => go("Investigations")}
              >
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
              <div className="fields evidence">
                {[match.lostReport, match.foundReport].map((r, i) => (
                  <section className="panel" key={r.kind}>
                    <h2>{i === 0 ? "Lost report" : "Found report"}</h2>
                    <p>{r.name || r.category}</p>
                    {r.description && <p>{r.description}</p>}
                    {r.place && (
                      <p>
                        <MapPin size={15} /> {r.place}
                      </p>
                    )}
                    <small>
                      {r.occurred
                        ? stamp(Date.parse(r.occurred))
                        : "Time unavailable"}{" "}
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
                {match.factors.map((f) => (
                  <div className="factor" key={f.label}>
                    <span>
                      <strong>{f.label}</strong>
                      <small>{f.detail}</small>
                    </span>
                    <meter
                      aria-label={f.label}
                      min={0}
                      max={1}
                      value={f.value}
                    />
                    <span>{Math.round(f.value * 100)}%</span>
                  </div>
                ))}
                {match.contradictions.map((c) => (
                  <p className="warning" key={c}>
                    {c}
                  </p>
                ))}
                <p className="muted">
                  The score measures available evidence. Ownership requires
                  separate verification.
                </p>
              </section>
              <section className="panel case-panel">
                <h2>
                  {match.status === "verified" || match.status === "recovered"
                    ? "Recovery coordination"
                    : "Ownership verification"}
                </h2>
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
                        : 3 - match.attempts + " attempts before human review."}
                    </small>
                    <button className="primary" disabled={busy}>
                      Submit ownership answer
                    </button>
                  </form>
                )}
                {match.status === "review" &&
                  (match.role === "finder" ? (
                    <>
                      <p>
                        Claimant’s submitted evidence: {match.submittedAnswer}
                      </p>
                      <p>
                        Compare it with the private feature you recorded and
                        verify the claim in person if needed.
                      </p>
                      <div className="actions">
                        <button
                          className="primary"
                          disabled={busy}
                          onClick={() =>
                            void action("review", { approve: true })
                          }
                        >
                          Approve claim
                        </button>
                        <button
                          className="ghost"
                          disabled={busy}
                          onClick={() =>
                            void action("review", { approve: false })
                          }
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
                    Waiting for the claimant to answer the private ownership
                    question.
                  </p>
                )}
                {match.status === "ambiguous" && match.role === "finder" && (
                  <p>
                    The evidence is ambiguous. A claimant response will open
                    human review.
                  </p>
                )}
                {match.status === "rejected" && <p>This claim was declined.</p>}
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
                          busy ||
                          (!!match.codeExpires &&
                            match.codeExpires > Date.now())
                        }
                        onClick={() => void action("code", {})}
                      >
                        Generate handover code
                      </button>
                      {match.codeExpires && (
                        <p className="muted">
                          Code expires {stamp(match.codeExpires)}.
                        </p>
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
                  <p>
                    <Check size={17} /> Handover confirmed. This case is closed.
                  </p>
                )}
              </section>
            </>
          )}
          {page === "Notifications" && (
            <>
              <div className="pagehead">
                <div>
                  <h1>Notifications</h1>
                  <p>Updates about your reports, claims and handovers.</p>
                </div>
              </div>
              <section className="panel">
                {data.notices.map((n) => (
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
                        onClick={() =>
                          void run(async () => {
                            await api(
                              "/notices/" + n.id + "/read",
                              await tokenFor(),
                              {},
                            );
                            await refresh();
                          })
                        }
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                ))}
                {!data.notices.length && (
                  <p className="empty">No notifications yet.</p>
                )}
              </section>
            </>
          )}
          {page === "Activity" && (
            <>
              <div className="pagehead">
                <div>
                  <h1>Agent activity</h1>
                  <p>
                    Execution records from workflows involving your reports.
                  </p>
                </div>
              </div>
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
                {!data.events.length && (
                  <p className="empty">No executions to show.</p>
                )}
              </section>
            </>
          )}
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
