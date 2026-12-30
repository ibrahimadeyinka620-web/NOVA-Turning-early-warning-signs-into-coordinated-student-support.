import React from 'react';

interface NovaLogoProps {
  className?: string;
  tone?: 'on-light' | 'on-dark';
  showText?: boolean;
  subtitle?: string;
}

/**
 * Geometric open-book-and-sprout emblem representing NOVA's core promise:
 * noticing every learner early so educators can support growth with care.
 */
export const NovaLogoMark: React.FC<{ className?: string; tone?: 'on-light' | 'on-dark' }> = ({
  className = 'h-8 w-8',
  tone = 'on-light',
}) => {
  const leftColor = tone === 'on-dark' ? '#2DD4BF' : '#0D9488';
  const rightColor = tone === 'on-dark' ? '#99F6E4' : '#0B1D36';
  const centerColor = tone === 'on-dark' ? '#CCFBF1' : '#14B8A6';

  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Left wing / book page */}
      <path
        d="M5 12.5C9.5 11.4 14.5 12.8 18.8 16.3V31.5C14.7 28.4 10 27.1 5 28V12.5Z"
        fill={leftColor}
      />
      {/* Right wing / book page */}
      <path
        d="M35 12.5C30.5 11.4 25.5 12.8 21.2 16.3V31.5C25.3 28.4 30 27.1 35 28V12.5Z"
        fill={rightColor}
      />
      {/* Uplifting center chevron / beacon */}
      <path
        d="M20 7L24.5 13.8L20 18.5L15.5 13.8L20 7Z"
        fill={centerColor}
      />
    </svg>
  );
};

export const NovaLogo: React.FC<NovaLogoProps> = ({
  className = '',
  tone = 'on-light',
  showText = true,
  subtitle,
}) => {
  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      <NovaLogoMark className="h-8 w-8 shrink-0" tone={tone} />
      {showText && (
        <span className="flex flex-col leading-none">
          <span
            className={`font-display text-lg font-bold tracking-tight whitespace-nowrap ${
              tone === 'on-dark' ? 'text-white' : 'text-[#0B1D36]'
            }`}
          >
            NOVA
          </span>
          {subtitle && (
            <span
              className={`mt-0.5 text-[11px] font-medium whitespace-nowrap ${
                tone === 'on-dark' ? 'text-teal-200/80' : 'text-[#526376]'
              }`}
            >
              {subtitle}
            </span>
          )}
        </span>
      )}
    </span>
  );
};
