"use client";

import { FieldMap, type FieldPoint } from "@/components/field/FieldMap";
import type { FormField } from "@/game/types";
import { cn } from "@/lib/utils";

const chip =
  "h-11 rounded-[12px] border px-4 text-[15px] transition-[background-color,border-color,color] duration-150 ease-[var(--ease-out)]";
const chipOff = "border-line bg-card text-ink hover:bg-raised";
const chipOn = "border-primary bg-primary text-primary-foreground";

/** One field from the game config, drawn as a big touch control. */
export function FormFieldInput({
  field,
  value,
  onChange,
  alliance = "red",
  redLeft = true,
}: {
  field: FormField;
  value: unknown;
  onChange: (v: unknown) => void;
  alliance?: "red" | "blue";
  redLeft?: boolean;
}) {
  const input = field.input;
  const id = `f-${field.id}`;

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-[15px] font-medium">
        {field.label}
        {field.help && <span className="ml-2 font-normal text-ink-3">{field.help}</span>}
      </label>

      {input.kind === "choice" && (
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={field.label}>
          {input.options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={value === o.value}
              onClick={() => onChange(value === o.value ? null : o.value)}
              className={cn(chip, value === o.value ? chipOn : chipOff)}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}

      {input.kind === "multi" && (
        <div className="flex flex-wrap gap-2">
          {input.options.map((o) => {
            const list = Array.isArray(value) ? (value as string[]) : [];
            const on = list.includes(o.value);
            return (
              <button
                key={o.value}
                type="button"
                aria-pressed={on}
                onClick={() => onChange(on ? list.filter((v) => v !== o.value) : [...list, o.value])}
                className={cn(chip, on ? chipOn : chipOff)}
              >
                {o.label}
              </button>
            );
          })}
        </div>
      )}

      {input.kind === "bool" && (
        <div className="flex gap-2" role="radiogroup" aria-label={field.label}>
          {[
            { v: true, l: "Yes" },
            { v: false, l: "No" },
          ].map((o) => (
            <button
              key={o.l}
              type="button"
              role="radio"
              aria-checked={value === o.v}
              onClick={() => onChange(value === o.v ? null : o.v)}
              className={cn(chip, "min-w-20", value === o.v ? chipOn : chipOff)}
            >
              {o.l}
            </button>
          ))}
        </div>
      )}

      {input.kind === "number" && (
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Less"
            onClick={() => onChange(Math.max(input.min ?? 0, (Number(value) || 0) - (input.step ?? 1)))}
            className={cn(chip, chipOff, "w-12 px-0")}
          >
            −
          </button>
          <input
            id={id}
            inputMode="numeric"
            className="tabular h-11 w-20 rounded-[12px] border border-line-strong bg-card text-center font-mono text-[17px]"
            value={value == null ? "" : String(value)}
            onChange={(e) => {
              const n = e.target.value === "" ? null : Number(e.target.value.replace(/\D/g, ""));
              onChange(n == null || Number.isNaN(n) ? null : Math.min(input.max ?? Infinity, n));
            }}
          />
          <button
            type="button"
            aria-label="More"
            onClick={() => onChange(Math.min(input.max ?? Infinity, (Number(value) || 0) + (input.step ?? 1)))}
            className={cn(chip, chipOff, "w-12 px-0")}
          >
            +
          </button>
          {input.unit && <span className="text-[14px] text-ink-3">{input.unit}</span>}
        </div>
      )}

      {input.kind === "scale" && (
        <div>
          <div className="grid grid-cols-5 gap-2">
            {Array.from({ length: input.max - input.min + 1 }, (_, i) => input.min + i).map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={value === n}
                onClick={() => onChange(value === n ? null : n)}
                className={cn(chip, "tabular px-0 font-mono", value === n ? chipOn : chipOff)}
              >
                {n}
              </button>
            ))}
          </div>
          <div className="mt-1 flex justify-between text-[12px] text-ink-3">
            <span>{input.lowLabel}</span>
            <span>{input.highLabel}</span>
          </div>
        </div>
      )}

      {input.kind === "text" &&
        (input.long ? (
          <textarea
            id={id}
            rows={3}
            className="w-full rounded-[12px] border border-line-strong bg-card px-3 py-2.5 text-[16px] leading-6"
            value={(value as string) ?? ""}
            onChange={(e) => onChange(e.target.value)}
          />
        ) : (
          <input
            id={id}
            className="h-11 w-full rounded-[12px] border border-line-strong bg-card px-3 text-[16px]"
            value={(value as string) ?? ""}
            onChange={(e) => onChange(e.target.value)}
          />
        ))}

      {input.kind === "position" && (
        <FieldMap
          alliance={alliance}
          redLeft={redLeft}
          position={(value as FieldPoint) ?? null}
          // Only the robot's own side shows, so a start can't land on the far side.
          show={input.area ?? 500}
          onTap={(p) => onChange(p)}
          label={`${field.label}. Tap where the robot starts on its alliance's side`}
          className="rounded-[12px]"
        />
      )}
    </div>
  );
}
