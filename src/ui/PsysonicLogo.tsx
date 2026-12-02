import React from 'react';

interface Props {
  className?: string;
  style?: React.CSSProperties;
  gradientIdSuffix?: string;
}

export default function PsysonicLogo({ className, style, gradientIdSuffix }: Props) {
  const gradId =
    gradientIdSuffix != null && gradientIdSuffix !== ''
      ? `frankentuneGrad-${gradientIdSuffix.replace(/:/g, '')}`
      : 'frankentuneGrad';
  return (
    <div
      className={className}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '8px',
        fontWeight: 800,
        fontSize: '1.18rem',
        letterSpacing: '-0.02em',
        lineHeight: 1,
        ...style,
      }}
    >
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }}>
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--logo-color-start, #34d399)" />
            <stop offset="100%" stopColor="var(--logo-color-end, #059669)" />
          </linearGradient>
        </defs>
        <rect x="1.5" y="1.5" width="21" height="21" rx="6" fill={`url(#${gradId})`} />
        <path
          d="M13.2 4.5L7.5 13h4.2l-1 6.5 6.8-8.8h-4.3l0-6.2z"
          fill="#0b1215"
        />
      </svg>
      <span
        style={{
          background: 'linear-gradient(135deg, var(--logo-color-start, #34d399), var(--logo-color-end, var(--accent-2, #6ee7b7)))',
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
        }}
      >
        Frankentune
      </span>
    </div>
  );
}
