"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Shows one or more QR codes for the head scout to scan. Several parts cycle
 * every 900 ms; tap to pause on one. Works offline: the codes are drawn here.
 */
export function QrShow({ parts, className }: { parts: string[]; className?: string }) {
  const [svgs, setSvgs] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all(
      parts.map((p) =>
        // Alphanumeric mode (Base45) keeps codes small; M survives a scuffed screen.
        QRCode.toString([{ data: p, mode: "alphanumeric" }], { type: "svg", errorCorrectionLevel: "M", margin: 4 }),
      ),
    ).then((s) => !cancelled && setSvgs(s));
    return () => {
      cancelled = true;
    };
  }, [parts]);

  useEffect(() => {
    if (paused || parts.length < 2) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % parts.length), 900);
    return () => clearInterval(id);
  }, [paused, parts.length]);

  const many = parts.length > 1;
  const shown = parts.length ? index % parts.length : 0;

  return (
    <div className={cn("flex flex-col items-center", className)}>
      <button
        type="button"
        onClick={() => many && setPaused((p) => !p)}
        aria-label={many ? (paused ? "Play codes" : "Pause on this code") : "QR code"}
        className="w-full max-w-[min(92vw,420px)] rounded-[var(--radius-card)] border border-line bg-white p-2"
      >
        {svgs[shown] ? (
          <span className="block w-full [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svgs[shown] }} />
        ) : (
          <span className="block aspect-square w-full" />
        )}
      </button>
      {many && (
        <div className="mt-3 flex items-center gap-3">
          <div className="flex gap-1">
            {parts.map((_, i) => (
              <span key={i} className={cn("h-1 w-5 rounded-full", i === shown ? "bg-ink" : "bg-sunken")} />
            ))}
          </div>
          <span className="tabular text-[13px] text-ink-2">
            Code {shown + 1} of {parts.length}
            {paused ? " · paused" : ""}
          </span>
        </div>
      )}
      <p className="mt-3 text-center text-[13px] text-ink-3">Hold steady. The head scout scans this</p>
    </div>
  );
}
