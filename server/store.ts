import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { Firestore } from "firebase-admin/firestore";
import { empty, type State } from "./domain.js";

export interface Store {
  update<T>(scope: string, change: (state: State) => T): Promise<T>;
  read(scope: string): Promise<State>;
  readCore(scope: string): Promise<Omit<State, "privateEvidence">>;
  scopes(): Promise<string[]>;
  photo(scope: string, id: string): Promise<string>;
  prune(now: number): Promise<void>;
}

export class LocalStore implements Store {
  private tail: Promise<unknown> = Promise.resolve();
  constructor(private readonly path?: string) {}
  private states: Record<string, State> = {};
  private loaded?: Promise<void>;
  private load() {
    this.loaded ??= (async () => {
      if (this.path)
        try {
          this.states = JSON.parse(await readFile(this.path, "utf8"));
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        }
    })();
    return this.loaded;
  }
  private async persist(states: Record<string, State>) {
    if (this.path) {
      await mkdir(dirname(this.path), { recursive: true });
      await writeFile(this.path + ".tmp", JSON.stringify(states), {
        mode: 0o600,
      });
      await rename(this.path + ".tmp", this.path);
    }
    this.states = states;
  }
  async read(scope: string) {
    await this.tail;
    await this.load();
    return structuredClone(this.states[scope] ?? empty());
  }
  async readCore(scope: string) {
    await this.tail;
    await this.load();
    const { privateEvidence, ...core } = this.states[scope] ?? empty();
    void privateEvidence;
    return structuredClone(core);
  }
  async scopes() {
    await this.tail;
    await this.load();
    return Object.keys(this.states);
  }
  async photo(scope: string, id: string) {
    return (await this.read(scope)).privateEvidence[id]?.image ?? "";
  }
  update<T>(scope: string, change: (state: State) => T): Promise<T> {
    const next = this.tail.then(async () => {
      await this.load();
      const state = structuredClone(this.states[scope] ?? empty());
      const result = change(state);
      const updated = { ...this.states, [scope]: state };
      await this.persist(updated);
      return result;
    });
    this.tail = next.catch(() => {});
    return next;
  }
  prune(now: number) {
    const next = this.tail.then(async () => {
      await this.load();
      const kept = Object.fromEntries(
        Object.entries(this.states).filter(
          ([, state]) => !state.expiresAt || state.expiresAt > now,
        ),
      );
      if (Object.keys(kept).length !== Object.keys(this.states).length)
        await this.persist(kept);
    });
    this.tail = next.catch(() => {});
    return next;
  }
}

export class FirestoreStore implements Store {
  constructor(private readonly db: Firestore) {}
  private ref(scope: string) {
    return this.db.collection("workspaces").doc(scope);
  }
  private async readParts(
    scope: string,
    get: (
      refs: FirebaseFirestore.DocumentReference[],
    ) => Promise<FirebaseFirestore.DocumentSnapshot[]>,
  ) {
    const ref = this.ref(scope);
    const docs = await get([ref, ref.collection("restricted").doc("evidence")]);
    const core = docs[0].data();
    if (core) delete core.nextSweep;
    return {
      ...empty(),
      ...core,
      privateEvidence: docs[1].data()?.records ?? {},
    } as State;
  }
  async read(scope: string) {
    return this.db.runTransaction(
      (tx) => this.readParts(scope, (refs) => tx.getAll(...refs)),
      { readOnly: true },
    );
  }
  async readCore(scope: string) {
    const core = (await this.ref(scope).get()).data();
    return { ...empty(), ...core } as Omit<State, "privateEvidence">;
  }
  async scopes() {
    const active = await this.db
      .collection("workspaces")
      .where("nextSweep", "<=", Date.now())
      .limit(5)
      .get();
    return active.docs.map((doc) => doc.id);
  }
  async photo(scope: string, id: string) {
    return (
      ((await this.ref(scope).collection("photos").doc(id).get()).data()
        ?.jpeg as string | undefined) ?? ""
    );
  }
  async prune(now: number) {
    const expired = await this.db
      .collection("workspaces")
      .where("expiresAt", "<=", now)
      .limit(8)
      .get();
    for (const doc of expired.docs) await this.db.recursiveDelete(doc.ref);
  }
  update<T>(scope: string, change: (state: State) => T) {
    return this.db.runTransaction(async (tx) => {
      const state = await this.readParts(scope, (refs) => tx.getAll(...refs));
      const previous = JSON.stringify(state.privateEvidence);
      const result = change(state);
      const { privateEvidence, ...core } = state;
      const ref = this.ref(scope);
      for (const [id, proof] of Object.entries(privateEvidence)) {
        if (proof.image) {
          tx.set(ref.collection("photos").doc(id), { jpeg: proof.image });
          proof.image = "";
        }
      }
      if (
        Buffer.byteLength(JSON.stringify(core)) > 650000 ||
        Buffer.byteLength(JSON.stringify(privateEvidence)) > 650000
      )
        throw new Error("Workspace storage limit");
      const pending = Object.values(state.reports).filter(
        (r) => r.job === "pending" && !r.withdrawnAt && r.attempts < 3,
      );
      const nextSweep = pending.length
        ? Math.min(
            ...pending.map((r) => Math.max(r.nextRun, r.lease?.until ?? 0)),
          )
        : null;
      tx.set(ref, nextSweep === null ? core : { ...core, nextSweep });
      if (previous !== JSON.stringify(privateEvidence))
        tx.set(ref.collection("restricted").doc("evidence"), {
          records: privateEvidence,
        });
      return result;
    });
  }
}
