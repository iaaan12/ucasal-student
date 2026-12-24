import { cn } from "@/lib/utils/cn";

type AppMarkProps = {
  compact?: boolean;
  className?: string;
};

export function AppMark({ compact = false, className }: AppMarkProps) {
  return (
    <span
      className={cn("app-mark", compact && "app-mark--compact", className)}
      aria-hidden="true"
    >
      <span className="app-mark__page app-mark__page--back" />
      <span className="app-mark__page app-mark__page--front">U</span>
    </span>
  );
}
