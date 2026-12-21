"use client";

import { UtensilsCrossed } from "lucide-react";
import Image from "next/image";
import { useState } from "react";

/** The product photo, or a plain placeholder while there is none. */
export function ProductImage({ src, size, className = "" }: { src?: string; size: number; className?: string }) {
  const [failed, setFailed] = useState("");
  if (!src || failed === src) {
    return (
      <span aria-hidden className={`grid place-items-center rounded-lg bg-tint text-muted ${className}`}>
        <UtensilsCrossed size={size > 80 ? 28 : 16} />
      </span>
    );
  }
  return <Image src={src} alt="" width={size} height={size} unoptimized loading="eager" onError={() => setFailed(src)} className={`rounded-lg bg-tint object-cover ${className}`} />;
}
