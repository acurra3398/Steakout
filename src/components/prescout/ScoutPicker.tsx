"use client";

import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import type { Member } from "@/lib/model";
import { cn } from "@/lib/utils";

/** A bottom sheet to hand something to one scout, or to nobody. */
export function ScoutPicker({
  open,
  onOpenChange,
  title,
  description,
  members,
  current,
  detail,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  members: Member[];
  current: string | null;
  /** Extra words after a name, like "9 teams". */
  detail?: (id: string) => string | null;
  onPick: (scoutId: string | null) => void;
}) {
  const choose = (id: string | null) => {
    onOpenChange(false);
    if (id !== current) onPick(id);
  };
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        <DrawerHeader className="text-left">
          <DrawerTitle className="text-[17px]">{title}</DrawerTitle>
          {description && <DrawerDescription className="text-[14px] text-ink-2">{description}</DrawerDescription>}
        </DrawerHeader>
        <ul className="max-h-[60dvh] overflow-y-auto px-2 pb-[calc(16px+env(safe-area-inset-bottom))]">
          {members.map((m) => (
            <li key={m.id}>
              <PickRow selected={current === m.id} onClick={() => choose(m.id)} detail={detail?.(m.id)}>
                {m.name}
              </PickRow>
            </li>
          ))}
          <li>
            <PickRow selected={current == null} onClick={() => choose(null)} muted>
              Nobody
            </PickRow>
          </li>
        </ul>
      </DrawerContent>
    </Drawer>
  );
}

function PickRow({
  children,
  selected,
  detail,
  muted,
  onClick,
}: {
  children: ReactNode;
  selected: boolean;
  detail?: string | null;
  muted?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        "flex h-12 w-full items-center gap-3 rounded-[10px] px-3 text-left text-[15px] transition-colors hover:bg-raised",
        muted && "text-ink-2",
      )}
    >
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {detail && <span className="tabular shrink-0 text-[13px] text-ink-3">{detail}</span>}
      <Check className={cn("size-[18px] shrink-0", selected ? "text-ink" : "invisible")} strokeWidth={2} aria-hidden />
    </button>
  );
}
