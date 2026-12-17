import React, { useState } from 'react';

export const RubElHizbIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 32 32"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <rect
      x="6.5"
      y="6.5"
      width="19"
      height="19"
      stroke="currentColor"
      strokeWidth="1.5"
    />
    <rect
      x="6.5"
      y="6.5"
      width="19"
      height="19"
      transform="rotate(45 16 16)"
      stroke="currentColor"
      strokeWidth="1.5"
    />
    <circle cx="16" cy="16" r="2.2" fill="currentColor" />
  </svg>
);

export const AcademyArchEmblem: React.FC<{ className?: string }> = ({ className = 'w-11 h-11' }) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <defs>
      <linearGradient id="archGoldGrad" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FCECB8" />
        <stop offset="50%" stopColor="#DFB664" />
        <stop offset="100%" stopColor="#AE7E2E" />
      </linearGradient>
    </defs>
    {/* Outer pointed Islamic arch */}
    <path
      d="M32 4C21 12 11 21 11 33V54C11 55.6 12.4 57 14 57H50C51.6 57 53 55.6 53 54V33C53 21 43 12 32 4Z"
      fill="#0A3A2B"
      stroke="url(#archGoldGrad)"
      strokeWidth="2.4"
    />
    {/* Inner pointed arch trim */}
    <path
      d="M32 9.5C23.5 16 15.5 23.2 15.5 33.5V52.5H48.5V33.5C48.5 23.2 40.5 16 32 9.5Z"
      stroke="url(#archGoldGrad)"
      strokeOpacity="0.65"
      strokeWidth="1.1"
    />
    {/* Distant mosque dome & minarets inside arch */}
    <path
      d="M20 40V32M20 29.5L20 27M44 40V32M44 29.5V27"
      stroke="url(#archGoldGrad)"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
    <path
      d="M25 38C25 33.2 28.1 29.8 32 28C35.9 29.8 39 33.2 39 38"
      fill="#125640"
      stroke="url(#archGoldGrad)"
      strokeWidth="1.3"
    />
    <line x1="32" y1="24" x2="32" y2="28" stroke="url(#archGoldGrad)" strokeWidth="1.3" strokeLinecap="round" />
    {/* Open Mushaf foreground */}
    <path
      d="M17 44.5C21.5 42.5 27.5 43.2 32 46C36.5 43.2 42.5 42.5 47 44.5V51.5C42.5 49.5 36.5 50 32 52.5C27.5 50 21.5 49.5 17 51.5V44.5Z"
      fill="#FAF2DC"
      stroke="url(#archGoldGrad)"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
    <line x1="32" y1="46" x2="32" y2="52.5" stroke="#B68534" strokeWidth="1.2" />
  </svg>
);

export const GeometricDivider: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`flex items-center justify-center gap-4 my-10 ${className}`} aria-hidden="true">
    <div className="h-px flex-1 bg-gradient-to-l from-[#B88E44]/50 to-transparent" />
    <RubElHizbIcon className="w-5 h-5 text-[#B88E44]" />
    <div className="h-px flex-1 bg-gradient-to-r from-[#B88E44]/50 to-transparent" />
  </div>
);

export const GeometricCornerPattern: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    viewBox="0 0 200 200"
    fill="none"
    aria-hidden="true"
    className={`pointer-events-none select-none ${className}`}
  >
    <g stroke="currentColor" strokeWidth="0.75" opacity="0.22">
      <rect x="40" y="40" width="120" height="120" />
      <rect x="40" y="40" width="120" height="120" transform="rotate(45 100 100)" />
      <rect x="60" y="60" width="80" height="80" />
      <rect x="60" y="60" width="80" height="80" transform="rotate(45 100 100)" />
      <circle cx="100" cy="100" r="24" />
    </g>
  </svg>
);

interface ResilientImageProps {
  src: string;
  alt: string;
  fallbackTitle?: string;
  className?: string;
}

export const ResilientImage: React.FC<ResilientImageProps> = ({
  src,
  alt,
  fallbackTitle = 'اقرأ ورتّل',
  className = '',
}) => {
  const [hasError, setHasError] = useState(false);

  if (hasError) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#F3EDE0] border border-[#E2D9C5] text-[#0D4A38] p-6 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <RubElHizbIcon className="w-8 h-8 text-[#B88E44] mb-3" />
        <span className="font-display text-lg font-bold">{fallbackTitle}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={className}
    />
  );
};
