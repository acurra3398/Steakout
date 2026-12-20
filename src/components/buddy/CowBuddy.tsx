"use client";

import { useEffect, useState } from "react";
import type { BuddyLine } from "@/lib/buddy";
import { cn } from "@/lib/utils";

/** Bessie, the scouting buddy: a cow for Bovine Intervention. Drawn here so it works offline. */
export function Cow({ mood = "cheer", className }: { mood?: BuddyLine["mood"]; className?: string }) {
  return (
    <svg
      viewBox="0 0 100 100"
      className={cn("shrink-0 overflow-visible", mood === "party" ? "buddy-hop" : "buddy-bob", className)}
      aria-hidden
    >
      {mood === "party" && (
        <g className="buddy-sparkle" fill="var(--color-gold-fill)">
          <path d="M8 18l2.5 5 5 2.5-5 2.5L8 33l-2.5-5-5-2.5 5-2.5z" />
          <path d="M90 10l2 4 4 2-4 2-2 4-2-4-4-2 4-2z" />
          <path d="M94 56l1.6 3.2 3.2 1.6-3.2 1.6L94 66l-1.6-3.2-3.2-1.6 3.2-1.6z" />
        </g>
      )}
      {/* Horns */}
      <path d="M30 22c-6-4-8-11-5-15 2 6 6 9 11 10z" fill="#f3e8cf" stroke="#1f2333" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M70 22c6-4 8-11 5-15-2 6-6 9-11 10z" fill="#f3e8cf" stroke="#1f2333" strokeWidth="2.5" strokeLinejoin="round" />
      {/* Ears */}
      <ellipse cx="14" cy="38" rx="13" ry="7" transform="rotate(-20 14 38)" fill="#fff" stroke="#1f2333" strokeWidth="2.5" />
      <ellipse cx="15" cy="38" rx="7" ry="3.5" transform="rotate(-20 15 38)" fill="#f9b8c9" />
      <ellipse cx="86" cy="38" rx="13" ry="7" transform="rotate(20 86 38)" fill="#fff" stroke="#1f2333" strokeWidth="2.5" />
      <ellipse cx="85" cy="38" rx="7" ry="3.5" transform="rotate(20 85 38)" fill="#f9b8c9" />
      {/* Bandana in the team's purple */}
      <path d="M24 82c14 8 38 8 52 0l-4 12c-12 5-32 5-44 0z" fill="var(--color-brand)" stroke="#1f2333" strokeWidth="2.5" strokeLinejoin="round" />
      {/* Head */}
      <path d="M50 16c20 0 30 12 30 30 0 12-4 22-8 28H28c-4-6-8-16-8-28 0-18 10-30 30-30z" fill="#fff" stroke="#1f2333" strokeWidth="2.5" strokeLinejoin="round" />
      {/* Spots */}
      <path d="M58 18c10 1 18 7 20 17-6 2-13 0-17-5-3-4-4-8-3-12z" fill="#1f2333" />
      <path d="M24 50c4-3 9-1 9 4s-5 7-9 5c-1-3-1-6 0-9z" fill="#1f2333" />
      {/* Eyes */}
      <g className="buddy-blink">
        <circle cx="38" cy="44" r="5" fill="#1f2333" />
        <circle cx="62" cy="44" r="5" fill="#1f2333" />
        <circle cx="39.6" cy="42.4" r="1.6" fill="#fff" />
        <circle cx="63.6" cy="42.4" r="1.6" fill="#fff" />
      </g>
      {/* Cheeks */}
      <ellipse cx="29" cy="56" rx="4" ry="2.5" fill="#f9b8c9" opacity="0.8" />
      <ellipse cx="71" cy="56" rx="4" ry="2.5" fill="#f9b8c9" opacity="0.8" />
      {/* Muzzle */}
      <ellipse cx="50" cy="66" rx="20" ry="12" fill="#f9b8c9" stroke="#1f2333" strokeWidth="2.5" />
      <ellipse cx="43" cy="64" rx="2.6" ry="3.4" fill="#1f2333" />
      <ellipse cx="57" cy="64" rx="2.6" ry="3.4" fill="#1f2333" />
      <path
        d={mood === "chill" ? "M45 71c3 1.5 7 1.5 10 0" : "M43 70c4 5 10 5 14 0"}
        fill="none"
        stroke="#1f2333"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * The cow with a speech bubble. `say` gives the line for each turn: she moves to the next one
 * every `every` ms, and right away when tapped.
 */
export function CowBuddy({ say, every = 20_000, className }: { say: (turn: number) => BuddyLine; every?: number; className?: string }) {
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTurn((t) => t + 1), every);
    return () => clearInterval(id);
  }, [every]);
  const line = say(turn);
  return (
    <button
      type="button"
      onClick={() => setTurn((t) => t + 1)}
      data-inline-buddy
      className={cn("flex w-full items-end gap-2 text-left", className)}
      aria-label={`Bessie says: ${line.text} Tap for something new.`}
    >
      <Cow mood={line.mood} className="size-16" />
      <span
        key={line.text}
        role="status"
        className="buddy-in relative mb-3 min-w-0 flex-1 rounded-[16px] rounded-bl-[4px] border border-line bg-card px-3.5 py-2.5 text-[15px] leading-5 font-semibold shadow-[var(--shadow-soft)]"
      >
        {line.text}
      </span>
    </button>
  );
}
