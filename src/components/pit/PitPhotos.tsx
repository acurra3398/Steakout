"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Camera, ImagePlus } from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";
import { buttonVariants } from "@/components/ui/button";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { db } from "@/lib/db";
import { relTime } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import type { Member, Photo } from "@/lib/model";
import { addPhoto, deletePhoto, PhotoError, photoStatus, setPhotoCaption } from "@/lib/photos";
import { cn } from "@/lib/utils";
import { Card, CardTitle, plural } from "./parts";
import { PhotoImg } from "./PhotoImg";

/** Robot photos for one team: take or pick them, see them, caption or delete your own. */
export function PitPhotos({
  eventKey,
  team,
  member,
  isLead,
}: {
  eventKey: string;
  team: number;
  member: Member;
  isLead: boolean;
}) {
  const photos = useLiveQuery(
    async () =>
      (await db.photos.where("[eventKey+team]").equals([eventKey, team]).toArray())
        .filter((p) => !p.deletedAt)
        .sort((a, b) => a.createdAt - b.createdAt),
    [eventKey, team],
  );
  const localIds = useLiveQuery(async () => new Set(await db.photoBlobs.toCollection().primaryKeys()), []);
  const [busy, setBusy] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = photos?.find((p) => p.id === openId) ?? null;

  async function onFiles(e: ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const files = [...(input.files ?? [])];
    input.value = "";
    if (!files.length) return;
    setBusy((n) => n + files.length);
    let saved = 0;
    // One at a time: a 12-megapixel photo takes a lot of memory to shrink.
    for (const file of files) {
      try {
        await addPhoto(file, { eventKey, team, scoutId: member.id, scoutName: member.name });
        saved++;
      } catch (err) {
        toast.error(err instanceof PhotoError ? err.message : "Couldn't save that photo. Try again");
      } finally {
        setBusy((n) => n - 1);
      }
    }
    if (saved > 1) toast.success(`Saved ${saved} photos`);
  }

  const count = photos?.length ?? 0;
  const waiting = photos?.filter((p) => !p.path && localIds?.has(p.id)).length ?? 0;

  return (
    <Card>
      <CardTitle aside={count ? plural(count, "photo") : undefined}>Photos</CardTitle>
      <p className="mt-1 text-[14px] text-ink-2">
        Drivetrain, intake, shooter, and anything they point out.
        {waiting > 0 && <span className="text-ink-3"> {plural(waiting, "photo")} upload when there&rsquo;s internet.</span>}
      </p>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <label className={cn(buttonVariants({ size: "lg" }), "cursor-pointer")}>
          <Camera className="size-[18px]" strokeWidth={1.5} />
          Take photo
          <input
            type="file"
            accept="image/*"
            capture="environment"
            multiple
            className="sr-only"
            onChange={onFiles}
          />
        </label>
        <label className={cn(buttonVariants({ size: "lg", variant: "secondary" }), "cursor-pointer")}>
          <ImagePlus className="size-[18px]" strokeWidth={1.5} />
          From library
          <input type="file" accept="image/*" multiple className="sr-only" onChange={onFiles} />
        </label>
      </div>

      {(count > 0 || busy > 0) && (
        <ul className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
          {photos?.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => setOpenId(p.id)}
                className="block aspect-square w-full overflow-hidden rounded-[10px] bg-sunken transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.97]"
                aria-label={p.caption ? `Photo: ${p.caption}` : `Photo by ${p.scoutName}`}
              >
                <PhotoImg photo={p} alt={p.caption ?? `Team ${team}`} />
              </button>
            </li>
          ))}
          {Array.from({ length: busy }, (_, i) => (
            <li
              key={`busy-${i}`}
              className="flex aspect-square items-center justify-center rounded-[10px] bg-sunken text-[12px] text-ink-3"
            >
              Shrinking
            </li>
          ))}
        </ul>
      )}

      <PhotoViewer
        photo={open}
        team={team}
        local={open ? Boolean(localIds?.has(open.id)) : false}
        canEdit={open ? isLead || open.scoutId === member.id : false}
        onClose={() => setOpenId(null)}
      />
    </Card>
  );
}

function PhotoViewer({
  photo,
  team,
  local,
  canEdit,
  onClose,
}: {
  photo: Photo | null;
  team: number;
  local: boolean;
  canEdit: boolean;
  onClose: () => void;
}) {
  const now = useNow();
  return (
    <Dialog open={photo != null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className="gap-0 overflow-hidden p-0 sm:max-w-2xl"
        showCloseButton={false}
        // Don't pop the keyboard just to look at a photo.
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        {photo && <ViewerBody key={photo.id} photo={photo} team={team} local={local} canEdit={canEdit} now={now} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function ViewerBody({
  photo,
  team,
  local,
  canEdit,
  now,
  onClose,
}: {
  photo: Photo;
  team: number;
  local: boolean;
  canEdit: boolean;
  now: number;
  onClose: () => void;
}) {
  const [caption, setCaption] = useState(photo.caption ?? "");
  const [confirm, setConfirm] = useState(false);
  const saving = useRef(false);

  async function saveCaption() {
    if (saving.current) return;
    saving.current = true;
    try {
      await setPhotoCaption(photo, caption);
    } finally {
      saving.current = false;
    }
  }

  async function remove() {
    if (!confirm) return setConfirm(true);
    await deletePhoto(photo);
    toast.success("Photo deleted");
    onClose();
  }

  return (
    <>
      <div className="flex max-h-[62dvh] min-h-48 items-center justify-center bg-ink">
        <PhotoImg photo={photo} alt={photo.caption ?? `Team ${team}`} fit="contain" className="max-h-[62dvh] bg-ink text-white/70" />
      </div>
      <div className="space-y-4 p-4">
        <div>
          <DialogTitle className="text-[15px] leading-6 font-medium">
            <span className="tabular font-mono">{team}</span>
            <span className="text-ink-2"> · {photo.scoutName}</span>
          </DialogTitle>
          <DialogDescription className="tabular text-[13px] text-ink-3">
            {relTime(photo.createdAt, now)} · {photoStatus(photo, local)}
          </DialogDescription>
        </div>
        {canEdit ? (
          <label className="block space-y-2">
            <span className="block text-[15px] font-medium">Caption</span>
            <input
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              onBlur={() => void saveCaption()}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              placeholder="Swerve modules, left side"
              className="h-11 w-full rounded-[10px] border border-line-strong bg-card px-3 text-[16px] placeholder:text-ink-3"
            />
          </label>
        ) : (
          photo.caption && <p className="text-[15px]">{photo.caption}</p>
        )}
        <div className="flex gap-2">
          {canEdit && (
            <Button variant="destructive" size="lg" className="flex-1" onClick={() => void remove()}>
              {confirm ? "Tap again to delete" : "Delete photo"}
            </Button>
          )}
          <Button
            variant="secondary"
            size="lg"
            className="flex-1"
            onClick={async () => {
              if (canEdit) await saveCaption();
              onClose();
            }}
          >
            Done
          </Button>
        </div>
      </div>
    </>
  );
}
