import { BookOpen } from "lucide-react";

export function EmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="empty-state">
      <span className="empty-state__icon" aria-hidden="true">
        <BookOpen size={21} strokeWidth={1.8} />
      </span>
      <h2>{title}</h2>
      <p>{description}</p>
    </div>
  );
}
