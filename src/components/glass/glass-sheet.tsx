import type { ComponentPropsWithoutRef } from "react";

import { cn } from "@/lib/utils/cn";

export function GlassSheet({
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<"section">) {
  return (
    <section className={cn("glass-sheet", className)} {...props}>
      <span className="glass-sheet__handle" aria-hidden="true" />
      {children}
    </section>
  );
}
