import type { ComponentPropsWithoutRef } from "react";

import { cn } from "@/lib/utils/cn";

type GlassButtonProps = ComponentPropsWithoutRef<"button"> & {
  tone?: "primary" | "neutral" | "danger";
};

export function GlassButton({
  className,
  tone = "primary",
  type = "button",
  ...props
}: GlassButtonProps) {
  return (
    <button
      type={type}
      className={cn("glass-button", `glass-button--${tone}`, className)}
      {...props}
    />
  );
}
