"use client";

import { useId, useRef, type MouseEvent, type PointerEvent } from "react";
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
  /** score: a made shot. miss: a missed one. neutral: anything else located (a pass). */
  tone: "score" | "miss" | "neutral";
  /** Size in field units (inches). Default 7. */
  r?: number;
}

/** How each kind of mark looks, so legends match the map. Shape and color both differ. */
export const MARK_COLOR = { score: "var(--color-fuel)", miss: "var(--color-bad)", neutral: "var(--color-ink-3)" } as const;

/** One mark: made shots are dots, misses are crosses, passes are diamonds. */
function Mark({ x, y, r, tone }: { x: number; y: number; r: number; tone: FieldMark["tone"] }) {
  if (tone === "miss") {
    const d = r * 0.9;
    const path = `M${x - d} ${y - d}L${x + d} ${y + d}M${x + d} ${y - d}L${x - d} ${y + d}`;
    return (
      <g style={{ pointerEvents: "none" }}>
        <path d={path} stroke="#ffffff" strokeWidth={r * 0.85} strokeLinecap="round" opacity={0.9} />
        <path d={path} stroke={MARK_COLOR.miss} strokeWidth={r * 0.45} strokeLinecap="round" />
      </g>
    );
  }
  if (tone === "neutral") {
    const d = r * 1.05;
    return (
      <path
        d={`M${x} ${y - d}L${x + d} ${y}L${x} ${y + d}L${x - d} ${y}Z`}
        fill={MARK_COLOR.neutral}
        stroke="#ffffff"
        strokeWidth={r * 0.3}
        style={{ pointerEvents: "none" }}
      />
    );
  }
  return (
    <circle cx={x} cy={y} r={r} fill={MARK_COLOR.score} fillOpacity={0.85} stroke="var(--color-ink)" strokeOpacity={0.5} strokeWidth={Math.max(1.2, r * 0.2)} style={{ pointerEvents: "none" }} />
  );
}

/** A mark on its own, for legends. */
export function MarkSwatch({ tone, className }: { tone: FieldMark["tone"]; className?: string }) {
  return (
    <svg viewBox="-10 -10 20 20" className={cn("size-3.5 shrink-0", className)} aria-hidden>
      <rect x={-10} y={-10} width={20} height={20} rx={4} fill="var(--color-carpet)" />
      <Mark x={0} y={0} r={6} tone={tone} />
    </svg>
  );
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
  route,
  onTap,
  className,
  labels = true,
  show,
  tapMode = "down",
  label,
  plain = false,
}: {
  alliance: "red" | "blue";
  redLeft?: boolean;
  position?: FieldPoint | null;
  marks?: FieldMark[];
  route?: FieldPoint[];
  onTap?: (p: FieldPoint) => void;
  className?: string;
  /** Name the own side's structures. "goals": only the goals (they sit clear of where robots usually are). */
  labels?: boolean | "goals";
  /** Draw only this much of the field from the robot's own wall, 0-1000. Default: all of it. */
  show?: number;
  /** down: place the robot as soon as a finger lands (scouting). click: a tap that still lets the page scroll (viewing). */
  tapMode?: "down" | "click";
  /** The map's accessible name. */
  label?: string;
  /** Draw the simple schematic even when the game has a field image: calmer under lots of marks. */
  plain?: boolean;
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

  function tap(e: PointerEvent<SVGSVGElement> | MouseEvent<SVGSVGElement>) {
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

  const labelled = elements.filter(
    (e) => e.side === "own" && (labels === "goals" ? e.kind === "goal" : ["goal", "structure", "station"].includes(e.kind)),
  );
  const robot = position ? fromPoint(position) : null;
  const shown = show != null && show > 0 && show < 1000 ? (show / 1000) * L : L;
  const viewX = ownLeft ? 0 : L - shown;

  return (
    <svg
      ref={svg}
      viewBox={`${viewX} 0 ${shown} ${W}`}
      className={cn(
        "block w-full select-none",
        tapMode === "down" && "touch-none",
        onTap && (tapMode === "down" ? "cursor-crosshair" : "cursor-pointer"),
        className,
      )}
      onPointerDown={tapMode === "down" ? tap : undefined}
      onClick={tapMode === "click" ? tap : undefined}
      role={onTap && tapMode === "down" ? "button" : "img"}
      aria-label={label ?? (onTap ? "Field map. Tap where the robot is" : "Field map")}
    >
      <rect x={0} y={0} width={L} height={W} rx={12} fill="var(--color-carpet)" />
      {game.field.image && !plain ? (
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
      {labels && (!game.field.image || plain) &&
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
      {route && route.length > 0 && <g pointerEvents="none">
        <polyline points={route.map(fromPoint).map(p => p.x + "," + p.y).join(" ")}
          stroke="white" strokeWidth={6} fill="none" strokeLinejoin="round" strokeDasharray="12 5" />
        {route.map(fromPoint).map((p,i) => <g key={i}>
          <circle cx={p.x} cy={p.y} r={15} fill="#172947" stroke="white" strokeWidth={2} />
          <text x={p.x} y={p.y+6} fontSize={18} textAnchor="middle" fill="white">{i+1}</text>
        </g>)}
      </g>}
      {/* Misses and passes underneath, made shots on top: at one spot, the cross's arms still show around the dot. */}
      {marks
        ?.map((m, i) => ({ m, i }))
        .sort((a, b) => Number(a.m.tone === "score") - Number(b.m.tone === "score") || a.i - b.i)
        .map(({ m, i }) => {
          const p = fromPoint(m);
          return <Mark key={i} x={p.x} y={p.y} r={m.r ?? 7} tone={m.tone} />;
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
