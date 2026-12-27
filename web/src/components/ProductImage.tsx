"use client";

import { UtensilsCrossed } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { PICTURE_HOST } from "@/lib/pictures";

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
  // Asked for openly (CORS), so the offline worker can keep a copy of a hosted picture.
  return <Image src={src} crossOrigin={src.startsWith(PICTURE_HOST) ? "anonymous" : undefined} alt="" width={size} height={size} unoptimized loading="eager" onError={() => setFailed(src)} className={`rounded-lg bg-tint object-cover ${className}`} />;
}
