"use client";

import React from "react";

interface IijimeLogoProps {
  compact?: boolean;
  className?: string;
}

/**
 * Custom SVG Brand Logo "iijime"
 * Leading "ii" represents two people standing side-by-side supporting each other
 * (dots = heads, vertical lines = bodies, warm linked arms = solidarity),
 * paired with Meiji-inspired rounded humanist vector typography for "jime".
 */
export default function IijimeLogo({ compact = false, className = "" }: IijimeLogoProps) {
  return (
    <div className={`inline-flex items-center gap-3 select-none ${className}`}>
      <svg
        width={compact ? 148 : 172}
        height={compact ? 42 : 48}
        viewBox="0 0 176 52"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="iijime ロゴ（支え合う2人のiiシンボル）"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="iiSupportGrad" x1="14" y1="26" x2="36" y2="26" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#f97316" />
            <stop offset="50%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#0d9488" />
          </linearGradient>
          <linearGradient id="iiHaloGrad" x1="4" y1="4" x2="46" y2="46" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#fff7ed" />
            <stop offset="100%" stopColor="#f0fdfa" />
          </linearGradient>
        </defs>

        {/* Subtle warm protective emblem backdrop behind "ii" */}
        <rect
          x="3"
          y="3"
          width="44"
          height="44"
          rx="14"
          fill="url(#iiHaloGrad)"
          stroke="#cbd5e1"
          strokeWidth="1.2"
        />

        {/* Person 1 (First 'i'): Head dot + slightly inward-leaning supportive body */}
        <circle cx="16.5" cy="12" r="4.5" fill="#f97316" />
        <path
          d="M16.2 21.5L17.2 39.5"
          stroke="#0f172a"
          strokeWidth="6.2"
          strokeLinecap="round"
        />

        {/* Person 2 (Second 'i'): Head dot + slightly inward-leaning supportive body */}
        <circle cx="33.5" cy="12" r="4.5" fill="#0d9488" />
        <path
          d="M33.8 21.5L32.8 39.5"
          stroke="#0f172a"
          strokeWidth="6.2"
          strokeLinecap="round"
        />

        {/* Mutual support arms bridging the two "ii" figures */}
        <path
          d="M16.8 27.2C21.2 31.8 28.8 31.8 33.2 27.2"
          stroke="url(#iiSupportGrad)"
          strokeWidth="4.2"
          strokeLinecap="round"
        />

        {/* 'j' - rounded humanist vector stroke */}
        <circle cx="58" cy="12" r="3.7" fill="#0f172a" />
        <path
          d="M58 21.5V39.5C58 44.5 54.2 47.2 49.5 46.8"
          stroke="#0f172a"
          strokeWidth="6.0"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* 'i' */}
        <circle cx="74" cy="12" r="3.7" fill="#0f172a" />
        <path
          d="M74 21.5V39.5"
          stroke="#0f172a"
          strokeWidth="6.0"
          strokeLinecap="round"
        />

        {/* 'm' - warm Meiji-inspired double arch */}
        <path
          d="M90 22V39.5M90 27.5C90 20.8 107.5 20.8 107.5 27.8V39.5M107.5 27.5C107.5 20.8 125 20.8 125 27.8V39.5"
          stroke="#0f172a"
          strokeWidth="6.0"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* 'e' - warm open rounded loop */}
        <path
          d="M140.5 30.2H161.5C161.5 20.6 139.5 20.4 139.5 30.5C139.5 40.2 156.5 41.2 160.2 37.2"
          stroke="#0f172a"
          strokeWidth="5.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      {!compact && (
        <div className="hidden sm:flex flex-col border-l border-slate-200 pl-3 leading-tight">
          <span className="text-[11px] font-bold tracking-wider uppercase text-teal-700">
            SafeNote Sentry
          </span>
          <span className="text-xs text-slate-500">
            改ざん不能な客観証拠保全基盤
          </span>
        </div>
      )}
    </div>
  );
}
