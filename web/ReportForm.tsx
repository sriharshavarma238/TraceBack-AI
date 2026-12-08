import type { FormEvent } from "react";
export function ReportForm({
  form,
  requestKey,
  submitReport,
  busy,
  demo,
  cancel,
}: {
  form: "lost" | "found";
  requestKey: string;
  submitReport: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  busy: boolean;
  demo: boolean;
  cancel: () => void;
}) {
  const categories = [
    "Backpack",
    "Electronics",
    "Keys",
    "Bottle",
    "Clothing",
    "Other",
    "Sensitive",
  ];

  return (
    <section className="panel">
      <form key={requestKey} onSubmit={(e) => void submitReport(e)}>
        <div className="fields">
          <label>
            Item name
            <input name="name" required minLength={2} maxLength={80} />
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
            <input name="place" required minLength={2} maxLength={100} />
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
          <textarea name="description" required minLength={5} maxLength={600} />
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
            Use synthetic information. Custom demo reports use deterministic
            matching.
          </p>
        ) : (
          <>
            <label className="checkbox">
              <input type="checkbox" name="consent" /> Allow Gemini to process
              this item photo. Use photos without personal or sensitive details.
            </label>
            <label className="checkbox">
              <input type="checkbox" name="semanticConsent" /> Allow Gemini to
              compare the item name and description. Leave out personal
              information.
            </label>
          </>
        )}
        <details>
          <summary>Optional coordinates</summary>
          <div className="fields">
            <label>
              Latitude
              <input name="lat" type="number" min="-90" max="90" step="any" />
            </label>
            <label>
              Longitude
              <input name="lng" type="number" min="-180" max="180" step="any" />
            </label>
          </div>
        </details>
        <div className="actions">
          <button className="primary" disabled={busy}>
            {busy ? "Submitting…" : "Submit report"}
          </button>
          <button type="button" className="ghost" onClick={cancel}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}
