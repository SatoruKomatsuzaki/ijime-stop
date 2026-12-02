"use client";

import React from "react";

interface IijimeLogoProps {
  compact?: boolean;
  className?: string;
}

/**
 * Custom SVG Brand Logo "& you"
 * Leading soft-sage emblem with a fluid deep-green "&" (#2A6F68) and warm寄り添い dot (#E08A44),
 * paired with rounded humanist "you" letterforms in calm slate (#334155).
 */
export default function IijimeLogo({ compact = false, className = "" }: IijimeLogoProps) {
  return (
    <div className={`inline-flex items-center select-none ${className}`}>
      <svg
        width={compact ? 114 : 130}
        height={compact ? 38 : 44}
        viewBox="0 0 144 50"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="& you ロゴ"
        className="shrink-0"
      >
        {/* Soft sage pebble cradling the '&' connecting mark */}
        <rect
          x="2"
          y="5"
          width="43"
          height="40"
          rx="14"
          fill="#EDF5F4"
          stroke="#CFE3E0"
          strokeWidth="1.2"
        />

        {/* '&' - fluid single-ribbon ampersand in deep green (#2A6F68) */}
        <path
          d="M34.5 34.5L19 20.5C15.5 17.2 16.2 12.2 21.2 12.2C25.8 12.2 27.2 16.5 23.2 20.2L15.5 26.8C11.2 30.5 13.2 36.2 19.8 36.2C25.5 36.2 29.8 32.5 33.8 26.5"
          stroke="#2A6F68"
          strokeWidth="4.0"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Subtle warm寄り添い・つながり accent dot */}
        <circle cx="34.5" cy="14.2" r="2.9" fill="#E08A44" />

        {/* 'y' - warm rounded cup + gentle curved descender */}
        <path
          d="M59 19.5V27.4C59 33 73.5 33 73.5 27.4V19.5M73.5 27.4V37.2C73.5 43 68.8 45.4 63 44.6"
          stroke="#334155"
          strokeWidth="4.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* 'o' */}
        <circle
          cx="94.5"
          cy="27.2"
          r="8.1"
          stroke="#334155"
          strokeWidth="4.6"
        />

        {/* 'u' */}
        <path
          d="M115 19.5V27.6C115 33.4 130 33.4 130 27.6V19.5M130 27.6V35"
          stroke="#334155"
          strokeWidth="4.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
