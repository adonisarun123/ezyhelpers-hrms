import Image from "next/image";

/** The EzyHelpers house mark on a white tile, so it reads on the navy sidebar too. */
export function BrandMark({ size = 40 }: { size?: number }) {
  return (
    <span className="flex shrink-0 items-center justify-center rounded-xl bg-white shadow-sm" style={{ width: size, height: size }}>
      <Image src="/ezyhelpers-mark.png" alt="" width={size - 6} height={size - 6} priority />
    </span>
  );
}

/** "Ezy" in white and "Helpers" in sky blue, matching the logo's wordmark on a navy background. */
export function BrandWordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`font-bold tracking-tight ${className}`}>
      <span className="text-white">Ezy</span><span className="text-brand-300">Helpers</span>
    </span>
  );
}

/** The full logo, for white backgrounds. */
export function BrandLogo({ width = 180 }: { width?: number }) {
  return <Image src="/ezyhelpers-logo.png" alt="EzyHelpers" width={width} height={Math.round(width * 0.852)} priority />;
}
