"use client";

import { useEffect, useRef, useState } from "react";
import { createAssembler, type QrItem, type RejectedRecord } from "@/lib/qr/codec";
import { cn } from "@/lib/utils";

type Detector = { detect(source: CanvasImageSource): Promise<{ rawValue: string }[]> };

/** Load the polyfilled detector with the decoder served from our own origin, so it works offline. */
async function makeDetector(): Promise<Detector> {
  const { BarcodeDetector, prepareZXingModule } = await import("barcode-detector/ponyfill");
  prepareZXingModule({
    overrides: {
      locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? `/zxing/${path}` : prefix + path),
    },
  });
  return new BarcodeDetector({ formats: ["qr_code"] }) as unknown as Detector;
}

export interface ScanResult {
  records: QrItem[];
  rejected: RejectedRecord[];
}

/**
 * Camera QR reader for the head scout. Feeds every code to the assembler;
 * calls onRecords once per complete message. Rescanning a finished code does nothing.
 * Has a paste box for laptops without a camera.
 */
export function QrScanner({ onRecords, className }: { onRecords: (r: ScanResult) => Promise<number>; className?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const assembler = useRef(createAssembler());
  const onRecordsRef = useRef(onRecords);
  useEffect(() => {
    onRecordsRef.current = onRecords;
  });
  const [status, setStatus] = useState<{ tone: "idle" | "good" | "bad"; text: string }>({
    tone: "idle",
    text: "Point the camera at a code",
  });
  const [camera, setCamera] = useState<"starting" | "on" | "denied" | "none">("starting");
  const [paste, setPaste] = useState("");

  const saving = useRef(false);
  async function handle(text: string) {
    if (saving.current) return false;
    const r = assembler.current.add(text);
    switch (r.status) {
      case "part":
        if (!r.duplicate) setStatus({ tone: "idle", text: `Got ${r.got} of ${r.total} codes` });
        break;
      case "complete":
        saving.current = true;
        setStatus({ tone: "idle", text: "Saving…" });
        try {
          const skipped = await onRecordsRef.current({ records: r.records, rejected: r.rejected });
          setStatus(skipped ? { tone: "bad", text: skipped + " records skipped. Check the list below." }
            : { tone: "good", text: "Saved on this device" });
        } catch {
          assembler.current = createAssembler();
          setStatus({ tone: "bad", text: "Couldn’t save. Check storage and scan again." });
          return false;
        } finally { saving.current = false; }
        break;
      case "repeat":
        setStatus({ tone: "idle", text: "Already scanned" });
        break;
      case "error":
        setStatus({ tone: "bad", text: r.message });
        break;
    }
  }

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    let last = "";

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCamera("none");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      } catch (e) {
        setCamera((e as DOMException).name === "NotAllowedError" ? "denied" : "none");
        return;
      }
      if (stopped || !video.current) return;
      video.current.srcObject = stream;
      await video.current.play().catch(() => {});
      setCamera("on");
      const detector = await makeDetector();

      const tick = async () => {
        if (stopped) return;
        const v = video.current;
        if (v && v.readyState >= 2 && ctx) {
          canvas.width = v.videoWidth;
          canvas.height = v.videoHeight;
          ctx.drawImage(v, 0, 0);
          try {
            for (const code of await detector.detect(canvas)) {
              // The same frame content shows up many times a second; only handle changes.
              if (code.rawValue && code.rawValue !== last) {
                last = code.rawValue;
                if (await handle(code.rawValue) === false) last = "";
              }
            }
          } catch {
            // A frame that can't be read is normal; try the next one.
          }
        }
        timer = setTimeout(tick, 125);
      };
      void tick();
    })();

    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className={cn("space-y-3", className)}>
      <div className="relative overflow-hidden rounded-[var(--radius-card)] bg-ink">
        <video ref={video} playsInline muted className="block aspect-[4/3] w-full object-cover" />
        {camera === "on" && (
          <div className="pointer-events-none absolute inset-[18%] rounded-[12px] border-2 border-white/70" />
        )}
        {camera !== "on" && (
          <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-[14px] text-white/80">
            {camera === "starting" && "Starting the camera"}
            {camera === "denied" &&
              "Camera access is off. On iPhone: Settings, then Safari (or Steakout), then Camera, then Allow. Then reopen this page."}
            {camera === "none" && "No camera found. Paste a code below instead."}
          </div>
        )}
      </div>
      <p
        className={cn(
          "tabular text-[15px]",
          status.tone === "good" && "text-good-ink",
          status.tone === "bad" && "text-bad-ink",
          status.tone === "idle" && "text-ink-2",
        )}
        aria-live="polite"
      >
        {status.text}
      </p>
      <details className="text-[14px] text-ink-2">
        <summary className="cursor-pointer text-ink-3">Paste instead</summary>
        <form
          className="mt-2 flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            for (const line of paste.split(/\n+/).filter(Boolean)) if (await handle(line) === false) return;
            setPaste("");
          }}
        >
          <textarea
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            rows={2}
            className="min-w-0 flex-1 rounded-[12px] border border-line-strong bg-card px-3 py-2 font-mono text-[13px]"
            placeholder="SK1…"
          />
          <button type="submit" className="h-11 rounded-[12px] bg-ink px-4 text-[14px] text-white">
            Read
          </button>
        </form>
      </details>
    </div>
  );
}
