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
 * paired with warm rounded humanist typography for "jime".
 */
export default function IijimeLogo({ compact = false, className = "" }: IijimeLogoProps) {
  return (
    <div className={`inline-flex items-center select-none ${className}`}>
      <svg
        width={compact ? 124 : 138}
        height={compact ? 38 : 42}
        viewBox="0 0 176 52"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="iijime ロゴ"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="iiSupportGrad" x1="14" y1="26" x2="36" y2="26" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#E08A44" />
            <stop offset="100%" stopColor="#2A6F68" />
          </linearGradient>
        </defs>

        {/* Soft warm rounded square behind "ii" */}
        <rect
          x="3"
          y="3"
          width="44"
          height="44"
          rx="14"
          fill="#EDF5F4"
          stroke="#CFE3E0"
          strokeWidth="1.2"
        />

        {/* Person 1 (First 'i') */}
        <circle cx="16.5" cy="12.5" r="4.4" fill="#E08A44" />
        <path
          d="M16.2 21.8L17.2 39.2"
          stroke="#2A6F68"
          strokeWidth="6.0"
          strokeLinecap="round"
        />

        {/* Person 2 (Second 'i') */}
        <circle cx="33.5" cy="12.5" r="4.4" fill="#2A6F68" />
        <path
          d="M33.8 21.8L32.8 39.2"
          stroke="#2A6F68"
          strokeWidth="6.0"
          strokeLinecap="round"
        />

        {/* Supporting arms connecting the two figures */}
        <path
          d="M16.8 27.4C21.2 31.8 28.8 31.8 33.2 27.4"
          stroke="url(#iiSupportGrad)"
          strokeWidth="4.0"
          strokeLinecap="round"
        />

        {/* 'j' */}
        <circle cx="58" cy="12.5" r="3.6" fill="#334155" />
        <path
          d="M58 21.8V39.2C58 44.2 54.2 46.8 49.5 46.4"
          stroke="#334155"
          strokeWidth="5.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* 'i' */}
        <circle cx="74" cy="12.5" r="3.6" fill="#334155" />
        <path
          d="M74 21.8V39.2"
          stroke="#334155"
          strokeWidth="5.8"
          strokeLinecap="round"
        />

        {/* 'm' */}
        <path
          d="M90 22.2V39.2M90 27.5C90 21 107.5 21 107.5 27.8V39.2M107.5 27.5C107.5 21 125 21 125 27.8V39.2"
          stroke="#334155"
          strokeWidth="5.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* 'e' */}
        <path
          d="M140.5 30.2H161C161 20.8 139.5 20.6 139.5 30.5C139.5 40 156.2 41 160 37.2"
          stroke="#334155"
          strokeWidth="5.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
