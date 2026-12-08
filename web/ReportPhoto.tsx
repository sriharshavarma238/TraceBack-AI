import { useEffect, useRef, useState } from "react";

export function ReportPhoto({
  id,
  tokenFor,
}: {
  id: string;
  tokenFor: () => Promise<string>;
}) {
  const [photo, setPhoto] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(
    () => () => {
      if (photo) URL.revokeObjectURL(photo);
    },
    [photo],
  );

  async function load() {
    setPending(true);
    setMessage("");
    const controller = new AbortController();
    request.current = controller;
    try {
      const response = await fetch(
        "/api/reports/" + encodeURIComponent(id) + "/photo",
        {
          headers: { Authorization: "Bearer " + (await tokenFor()) },
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(15000),
          ]),
        },
      );
      if (
        !response.ok ||
        !response.headers.get("content-type")?.startsWith("image/jpeg")
      )
        throw new Error(
          response.status === 404
            ? "No photo is available for this report."
            : "The photo could not be loaded.",
        );
      const blob = await response.blob();
      if (!controller.signal.aborted) setPhoto(URL.createObjectURL(blob));
    } catch (error) {
      setMessage(
        error instanceof Error && error.message.startsWith("No photo")
          ? error.message
          : "The photo could not be loaded. Try again.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="report-photo">
      {photo ? (
        <>
          <img src={photo} alt="Item photo attached to your report" />
          <button className="link" onClick={() => setPhoto("")}>
            Hide photo
          </button>
        </>
      ) : (
        <button className="link" disabled={pending} onClick={() => void load()}>
          {pending ? "Loading photo…" : "View my report photo"}
        </button>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
