type MoodleHtmlProps = {
  html: string;
  className?: string;
};

/**
 * Renders HTML that has already passed the Moodle sanitizer.
 * Safe anchors remain native links so keyboard and touch interaction work.
 */
export function MoodleHtml({ html, className }: MoodleHtmlProps) {
  return (
    <div
      className={className ? `moodle-html ${className}` : "moodle-html"}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
