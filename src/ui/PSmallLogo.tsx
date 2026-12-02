import React from 'react';

interface Props {
  className?: string;
  style?: React.CSSProperties;
}

export default function PSmallLogo({ className, style }: Props) {
  return (
    <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" style={style} className={className} aria-label="Frankentune">
      <defs>
        <linearGradient id="ftSmallGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--accent, #34d399)" />
          <stop offset="100%" stopColor="var(--accent-2, #059669)" />
        </linearGradient>
      </defs>
      <rect x="1.5" y="1.5" width="21" height="21" rx="6" fill="url(#ftSmallGrad)" />
      <path d="M13.2 4.5L7.5 13h4.2l-1 6.5 6.8-8.8h-4.3l0-6.2z" fill="#0b1215" />
    </svg>
  );
}
