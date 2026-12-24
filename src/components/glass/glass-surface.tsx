import type { ComponentPropsWithoutRef } from "react";

import { cn } from "@/lib/utils/cn";

type GlassSurfaceProps = ComponentPropsWithoutRef<"div"> & {
  elevated?: boolean;
};

export function GlassSurface({
  className,
  elevated = false,
  ...props
}: GlassSurfaceProps) {
  return (
    <div
      className={cn(
        "glass-surface",
        elevated && "glass-surface--elevated",
        className,
      )}
      {...props}
    />
  );
}
