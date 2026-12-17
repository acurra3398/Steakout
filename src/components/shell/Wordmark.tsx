import Image from "next/image";

export function BovineLogo() {
  return <Image src="/bovine-686.png" width={40} height={40} alt="Bovine Intervention" unoptimized className="size-10 shrink-0" />;
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2">
      <BovineLogo />
      <span className="font-display text-[20px] leading-none font-extrabold tracking-[-0.02em]">Steakout</span>
      <span className="rounded-md bg-brand-soft px-1.5 py-0.5 font-display text-[12px] leading-none font-bold text-brand-ink">686</span>
    </span>
  );
}
