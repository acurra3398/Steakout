"use client";

import { useId, useRef, type PointerEvent } from "react";
import { game } from "@/game";
import type { FieldElement } from "@/game/types";
import { cn } from "@/lib/utils";

export interface FieldPoint {
  /** 0-1000 along the field from the scouted robot's own alliance wall. */
  x: number;
  /** 0-1000 across the field. */
  y: number;
}

export interface FieldMark extends FieldPoint {
  tone: "score" | "miss" | "neutral";
}

const ALLIANCE = {
  red: { solid: "var(--color-red)", soft: "var(--color-red-soft)" },
  blue: { solid: "var(--color-blue)", soft: "var(--color-blue-soft)" },
};

/**
 * The field from the stands: alliance walls at the left and right ends.
 * All points are stored relative to the scouted robot's own wall, so the
 * numbers mean the same thing whichever end its alliance was on.
 *
 * `redLeft` says which end red is on from where the scouts sit.
 */
export function FieldMap({
  alliance,
  redLeft = true,
  position,
  marks,
  onTap,
  className,
  labels = true,
}: {
  alliance: "red" | "blue";
  redLeft?: boolean;
  position?: FieldPoint | null;
  marks?: FieldMark[];
  onTap?: (p: FieldPoint) => void;
  className?: string;
  labels?: boolean;
}) {
  const { length: L, width: W, elements } = game.field;
  const clipId = `field-${useId()}`;
  const svg = useRef<SVGSVGElement>(null);
  const other = alliance === "red" ? "blue" : "red";
  const ownLeft = alliance === "red" ? redLeft : !redLeft;

  // Own-relative field units -> drawing units. Rotating 180 degrees keeps the field's symmetry.
  const tx = (x: number, w = 0) => (ownLeft ? x : L - x - w);
  // y runs from the driver's left; with our wall on the left of the screen, that's the top.
  const ty = (y: number, h = 0) => (ownLeft ? y : W - y - h);
  const fromPoint = (p: FieldPoint) => ({ x: tx((p.x / 1000) * L), y: ty((p.y / 1000) * W) });

  function tap(e: PointerEvent<SVGSVGElement>) {
    if (!onTap || !svg.current) return;
    const pt = svg.current.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const m = svg.current.getScreenCTM();
    if (!m) return;
    const p = pt.matrixTransform(m.inverse());
    const x = ownLeft ? p.x : L - p.x;
    const y = ownLeft ? p.y : W - p.y;
    const clamp = (v: number) => Math.max(0, Math.min(1000, Math.round(v)));
    onTap({ x: clamp((x / L) * 1000), y: clamp((y / W) * 1000) });
  }

  const color = (e: FieldElement) =>
    e.side === "own" ? ALLIANCE[alliance] : e.side === "opponent" ? ALLIANCE[other] : null;

  function draw(e: FieldElement) {
    const r = { x: tx(e.rect.x, e.rect.w), y: ty(e.rect.y, e.rect.h), width: e.rect.w, height: e.rect.h };
    const c = color(e);
    switch (e.kind) {
      case "zone":
        return <rect key={e.id} {...r} fill={c ? c.soft : "var(--color-carpet)"} />;
      case "goal":
        return <rect key={e.id} {...r} rx={6} fill={c?.solid ?? "var(--color-ink-2)"} />;
      case "obstacle":
        return e.label === "Trench" ? (
          <rect key={e.id} {...r} fill="var(--color-carpet-line)" opacity={0.55} />
        ) : (
          <rect key={e.id} {...r} rx={4} fill="var(--color-carpet-line)" />
        );
      case "structure":
        return <rect key={e.id} {...r} rx={3} fill="var(--color-ink)" opacity={e.label === "Tower" ? 0.85 : 0.18} />;
      case "station":
        return <rect key={e.id} {...r} rx={3} fill="none" stroke={c?.solid ?? "var(--color-ink-3)"} strokeWidth={3} />;
    }
  }

  const labelled = elements.filter((e) => e.side === "own" && ["goal", "structure", "station"].includes(e.kind));
  const robot = position ? fromPoint(position) : null;

  return (
    <svg
      ref={svg}
      viewBox={`0 0 ${L} ${W}`}
      className={cn("block w-full touch-none select-none", onTap && "cursor-crosshair", className)}
      onPointerDown={tap}
      role={onTap ? "button" : "img"}
      aria-label={onTap ? "Field map. Tap where the robot is" : "Field map"}
    >
      <rect x={0} y={0} width={L} height={W} rx={12} fill="var(--color-carpet)" />
      {game.field.image ? (
        <>
          <clipPath id={clipId}>
            <rect x={0} y={0} width={L} height={W} rx={12} />
          </clipPath>
          {/* The image has red on the left; turn it around when red is on the right. */}
          <image
            href={game.field.image}
            x={0}
            y={0}
            width={L}
            height={W}
            preserveAspectRatio="none"
            clipPath={`url(#${clipId})`}
            transform={redLeft ? undefined : `rotate(180 ${L / 2} ${W / 2})`}
          />
        </>
      ) : (
        <>
          {elements.filter((e) => e.kind === "zone").map(draw)}
          {elements.filter((e) => e.kind !== "zone").map(draw)}
        </>
      )}
      {/* Alliance walls */}
      <rect x={0} y={0} width={6} height={W} fill={ALLIANCE[redLeft ? "red" : "blue"].solid} />
      <rect x={L - 6} y={0} width={6} height={W} fill={ALLIANCE[redLeft ? "blue" : "red"].solid} />
      {labels && !game.field.image &&
        labelled.map((e) => {
          const left = tx(e.rect.x, e.rect.w);
          const y = ty(e.rect.y, e.rect.h) + e.rect.h / 2;
          // Things against the wall are too narrow for their name: label them beside it, toward the field.
          const wall = e.rect.x === 0;
          const onLeft = left < L / 2;
          const x = !wall ? left + e.rect.w / 2 : onLeft ? left + e.rect.w + 6 : left - 6;
          const dark = !wall && (e.kind === "goal" || e.label === "Tower");
          return (
            <text
              key={`l-${e.id}`}
              x={x}
              y={y}
              textAnchor={!wall ? "middle" : onLeft ? "start" : "end"}
              dominantBaseline="central"
              fontSize={17}
              fontFamily="var(--font-sans)"
              fill={dark ? "#ffffff" : "var(--color-ink-2)"}
              style={{ pointerEvents: "none" }}
            >
              {e.label}
            </text>
          );
        })}
      {marks?.map((m, i) => {
        const p = fromPoint(m);
        return (
          <circle
            key={i}
            cx={p.x}
            cy={p.y}
            r={7}
            fill={m.tone === "score" ? "var(--color-fuel)" : m.tone === "miss" ? "var(--color-bad)" : "var(--color-ink-3)"}
            stroke="var(--color-ink)"
            strokeOpacity={0.35}
            strokeWidth={1.5}
          />
        );
      })}
      {robot && (
        <g style={{ pointerEvents: "none" }}>
          <circle cx={robot.x} cy={robot.y} r={22} fill={ALLIANCE[alliance].solid} opacity={0.18} />
          <rect
            x={robot.x - 13}
            y={robot.y - 13}
            width={26}
            height={26}
            rx={5}
            fill={ALLIANCE[alliance].solid}
            stroke="#ffffff"
            strokeWidth={3}
          />
        </g>
      )}
    </svg>
  );
}
