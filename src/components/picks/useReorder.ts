"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

/**
 * Drag to reorder by a handle, with pointer events, for touch and mouse.
 *
 * Only the handle has `touch-action: none`, so the rest of the list scrolls as
 * usual and a drag never fights the page. While dragging, rows move by inline
 * transforms (no React renders per frame), the page scrolls when the finger
 * nears the top or bottom edge, and the order shown is frozen, so a change that
 * arrives from another phone mid-drag can't pull rows out from under the finger.
 *
 * Every committed change to row positions slides (FLIP), whether it came from
 * this drag, the menu, or someone else's phone, so people can see what moved.
 */

interface Drag {
  team: number;
  from: number;
  to: number;
  order: number[];
  els: HTMLElement[];
  tops: number[];
  heights: number[];
  shift: number;
  startY: number;
  lastClientY: number;
  raf: number;
}

const SLIDE = "transform 150ms var(--ease-out)";

export function useReorder({
  onDrop,
  onKeyMove,
}: {
  /** The dragged team, and the team it now sits under (null: the top). Called only when it moved. */
  onDrop: (team: number, after: number | null) => void;
  /** Arrow keys on a handle: -1 up, +1 down. */
  onKeyMove: (team: number, delta: -1 | 1) => void;
}) {
  const rows = useRef(new Map<number, HTMLElement>());
  const refs = useRef(new Map<number, (el: HTMLElement | null) => void>());
  const drag = useRef<Drag | null>(null);
  const [dragging, setDragging] = useState<{ team: number; order: number[] } | null>(null);

  // FLIP: where each row was after the last commit (page coordinates), or where
  // it was on screen when a drag ended.
  const last = useRef(new Map<number, number>());
  const snapshot = useRef<Map<number, number> | null>(null);
  const refocus = useRef<number | null>(null);

  /** A stable ref callback per team. */
  const rowRef = useCallback((team: number) => {
    let fn = refs.current.get(team);
    if (!fn) {
      fn = (el) => {
        if (el) rows.current.set(team, el);
        else rows.current.delete(team);
      };
      refs.current.set(team, fn);
    }
    return fn;
  }, []);

  // Runs after every commit: slide rows from where they were to where they are.
  useLayoutEffect(() => {
    if (drag.current) return;
    const prev = snapshot.current ?? last.current;
    snapshot.current = null;
    const entries = [...rows.current];
    for (const [, el] of entries) {
      el.style.transition = "";
      el.style.transform = "";
    }
    const next = new Map<number, number>();
    const moved: [HTMLElement, number][] = [];
    for (const [team, el] of entries) {
      const top = el.getBoundingClientRect().top + window.scrollY;
      next.set(team, top);
      const before = prev.get(team);
      if (before !== undefined && Math.abs(before - top) > 1) moved.push([el, before - top]);
    }
    last.current = next;
    if (refocus.current !== null) {
      rows.current.get(refocus.current)?.querySelector<HTMLElement>("[data-handle]")?.focus({ preventScroll: true });
      refocus.current = null;
    }
    if (!moved.length) return;
    for (const [el, dy] of moved) el.style.transform = `translate3d(0, ${dy}px, 0)`;
    const raf = requestAnimationFrame(() => {
      for (const [el] of moved) {
        el.style.transition = SLIDE;
        el.style.transform = "";
      }
    });
    return () => cancelAnimationFrame(raf);
  });

  const layout = useCallback((clientY: number) => {
    const d = drag.current;
    if (!d) return;
    d.lastClientY = clientY;
    const first = d.tops[0];
    const lastBottom = d.tops[d.tops.length - 1] + d.heights[d.heights.length - 1];
    const raw = clientY + window.scrollY - d.startY;
    const dy = Math.min(Math.max(raw, first - d.tops[d.from]), lastBottom - d.heights[d.from] - d.tops[d.from]);
    // Clamp only the visual translation. At either end of an equal-height list
    // a clamped center can never cross the last row's midpoint.
    const center = d.tops[d.from] + d.heights[d.from] / 2 + raw;
    let to = 0;
    for (let i = 0; i < d.order.length; i++) {
      if (i !== d.from && d.tops[i] + d.heights[i] / 2 < center) to++;
    }
    d.to = to;
    for (let i = 0; i < d.els.length; i++) {
      const el = d.els[i];
      if (i === d.from) {
        el.style.transform = `translate3d(0, ${dy}px, 0)`;
        continue;
      }
      const s = i < d.from && i >= to ? d.shift : i > d.from && i <= to ? -d.shift : 0;
      el.style.transition = SLIDE;
      el.style.transform = s ? `translate3d(0, ${s}px, 0)` : "";
    }
  }, []);

  const finish = useCallback(
    (commit: boolean) => {
      const d = drag.current;
      if (!d) return;
      cancelAnimationFrame(d.raf);
      // Remember where everything is on screen now, so the drop slides from here.
      const shot = new Map<number, number>();
      d.order.forEach((team, i) => shot.set(team, d.els[i].getBoundingClientRect().top + window.scrollY));
      snapshot.current = shot;
      drag.current = null;
      setDragging(null);
      if (commit && d.to !== d.from) {
        const others = d.order.filter((t) => t !== d.team);
        onDrop(d.team, d.to === 0 ? null : others[d.to - 1]);
      }
    },
    [onDrop],
  );

  /** Spread onto the handle of the row for `team`. `order` is the list as shown. */
  const handleProps = useCallback(
    (team: number, order: number[]) => ({
      "data-handle": "",
      onPointerDown(e: PointerEvent<HTMLElement>) {
        if (drag.current || (e.pointerType === "mouse" && e.button !== 0)) return;
        const els = order.map((t) => rows.current.get(t));
        if (els.some((el) => !el)) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        const list = els as HTMLElement[];
        const tops = list.map((el) => el.getBoundingClientRect().top + window.scrollY);
        const heights = list.map((el) => el.offsetHeight);
        const from = order.indexOf(team);
        const gap = tops.length > 1 ? Math.max(0, tops[1] - tops[0] - heights[0]) : 0;
        drag.current = {
          team,
          from,
          to: from,
          order,
          els: list,
          tops,
          heights,
          shift: heights[from] + gap,
          startY: e.clientY + window.scrollY,
          lastClientY: e.clientY,
          raf: 0,
        };
        setDragging({ team, order });
        // Scroll the page while the finger is near the top or bottom edge.
        const tick = () => {
          const d = drag.current;
          if (!d) return;
          const wide = window.matchMedia("(min-width: 1024px)").matches;
          const top = 72;
          const bottom = window.innerHeight - (wide ? 72 : 140); // the phone tab bar sits at the bottom
          const v =
            d.lastClientY < top
              ? -Math.ceil((top - d.lastClientY) / 4)
              : d.lastClientY > bottom
                ? Math.ceil((d.lastClientY - bottom) / 4)
                : 0;
          if (v) {
            const before = window.scrollY;
            window.scrollBy(0, Math.max(-24, Math.min(24, v)));
            if (window.scrollY !== before) layout(d.lastClientY);
          }
          d.raf = requestAnimationFrame(tick);
        };
        drag.current.raf = requestAnimationFrame(tick);
      },
      onPointerMove(e: PointerEvent<HTMLElement>) {
        if (drag.current?.team === team) layout(e.clientY);
      },
      onPointerUp(e: PointerEvent<HTMLElement>) {
        if (drag.current?.team === team) {
          layout(e.clientY);
          finish(true);
        }
      },
      onPointerCancel() {
        if (drag.current?.team === team) finish(false);
      },
      onLostPointerCapture() {
        if (drag.current?.team === team) finish(false);
      },
      onKeyDown(e: KeyboardEvent<HTMLElement>) {
        if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
        e.preventDefault();
        refocus.current = team;
        onKeyMove(team, e.key === "ArrowUp" ? -1 : 1);
      },
    }),
    [finish, layout, onKeyMove],
  );

  return { rowRef, handleProps, dragging };
}

/** Drag a team into the ranked list without moving the source list until drop. */
export function useAddDrag(onDrop: (team: number, after: number | null) => void) {
  const [preview, setPreview] = useState<{ team: number; y: number; x: number; line: number | null } | null>(null);
  const pointer = useRef<{ id: number; x: number; y: number; origin: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);

  function target(y: number) {
    const zone = document.querySelector<HTMLElement>("[data-rank-target]");
    if (!zone) return null;
    const rect = zone.getBoundingClientRect();
    if (y < rect.top - 32 || y > rect.bottom + 36) return null;
    let after: number | null = null;
    for (const row of zone.querySelectorAll<HTMLElement>("[data-team]")) {
      const r = row.getBoundingClientRect();
      if (y < r.top + r.height / 2) return { after, line: r.top };
      after = Number(row.dataset.team);
    }
    return { after, line: rect.bottom };
  }

  const team = preview?.team;
  useEffect(() => {
    if (team === undefined) return;
    let frame = 0;
    function scroll() {
      const p = pointer.current;
      if (!p) return;
      const dy = p.y < 80 ? p.y - 80 : Math.max(0, p.y - window.innerHeight + 120);
      if (dy) {
        window.scrollBy(0, Math.max(-24, Math.min(24, dy / 3)));
        const line = target(p.y)?.line ?? null;
        setPreview((prev) => prev && prev.line !== line ? { ...prev, line } : prev);
      }
      frame = requestAnimationFrame(scroll);
    }
    frame = requestAnimationFrame(scroll);
    return () => cancelAnimationFrame(frame);
  }, [team]);

  function clear() {
    pointer.current = null;
    setPreview(null);
  }

  function bind(team: number, add: () => void) {
    return {
      onPointerDown(e: PointerEvent<HTMLButtonElement>) {
        if (e.button !== 0 || pointer.current) return;
        suppressClick.current = false;
        pointer.current = { id: e.pointerId, origin: e.clientY, x: e.clientX, y: e.clientY, moved: false };
        e.currentTarget.setPointerCapture(e.pointerId);
      },
      onPointerMove(e: PointerEvent<HTMLButtonElement>) {
        const p = pointer.current;
        if (!p || p.id !== e.pointerId) return;
        if (!p.moved && Math.abs(e.clientY - p.origin) < 6) return;
        p.moved = true;
        p.y = e.clientY;
        suppressClick.current = true;
        setPreview({ team, x: e.clientX, y: p.y, line: target(p.y)?.line ?? null });
      },
      onPointerUp(e: PointerEvent<HTMLButtonElement>) {
        const p = pointer.current;
        if (!p || p.id !== e.pointerId) return;
        const drop = p.moved ? target(e.clientY) : null;
        clear();
        if (drop) onDrop(team, drop.after);
      },
      onPointerCancel: clear,
      onLostPointerCapture: clear,
      onClick(e: React.MouseEvent<HTMLButtonElement>) {
        if (!suppressClick.current || e.detail === 0) add();
        suppressClick.current = false;
      },
    };
  }
  return { preview, bind };
}
