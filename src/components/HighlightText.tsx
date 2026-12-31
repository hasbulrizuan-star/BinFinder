import React from 'react';
import { splitHighlightParts } from '../lib/search';

interface HighlightTextProps {
  text: string;
  query: string;
  highlightClassName?: string;
}

export const HighlightText: React.FC<HighlightTextProps> = ({
  text,
  query,
  highlightClassName = 'bg-amber-300/65 dark:bg-amber-400/35 text-slate-950 dark:text-amber-100 rounded-[2px] px-0.5',
}) => {
  if (!query.trim()) return <>{text}</>;
  const parts = splitHighlightParts(text, query);
  return (
    <>
      {parts.map((part, idx) =>
        part.match ? (
          <mark key={idx} className={highlightClassName}>
            {part.text}
          </mark>
        ) : (
          <React.Fragment key={idx}>{part.text}</React.Fragment>
        ),
      )}
    </>
  );
};
