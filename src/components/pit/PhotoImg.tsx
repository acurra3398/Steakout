"use client";

import type { Photo } from "@/lib/model";
import { usePhotoSource, type PhotoSourceState } from "@/lib/photos";
import { cn } from "@/lib/utils";

const WAITING: Partial<Record<PhotoSourceState, string>> = {
  offline: "Shows when online",
  elsewhere: "Not uploaded yet",
};

/** A robot photo from this phone, its cache or Supabase, with a quiet placeholder while it can't show. */
export function PhotoImg({
  photo,
  alt,
  fit = "cover",
  className,
}: {
  photo: Pick<Photo, "id" | "path">;
  alt: string;
  fit?: "cover" | "contain";
  className?: string;
}) {
  const { url, state } = usePhotoSource(photo);
  if (url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- object URLs from the device; next/image can't optimize them
      <img
        src={url}
        alt={alt}
        draggable={false}
        className={cn("size-full", fit === "cover" ? "object-cover" : "object-contain", className)}
      />
    );
  }
  return (
    <div
      role="img"
      aria-label={alt}
      className={cn("flex size-full items-center justify-center bg-sunken p-2 text-center text-[12px] leading-4 text-ink-3", className)}
    >
      {WAITING[state] ?? ""}
    </div>
  );
}
