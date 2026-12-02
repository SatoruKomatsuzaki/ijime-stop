"use client";

import React from "react";

interface IijimeLogoProps {
  compact?: boolean;
  className?: string;
}

/**
 * Custom SVG Brand Logo "ijime"
 * Inspired by the warmth of the modern meiji wordmark:
 * The leading "i - j - i" forms three human silhouettes leaning gently toward one another
 * (round dots = heads, rounded vertical stems & j-cradle = supportive bodies),
 * followed by soft humanist rounded strokes for "m" and "e".
 */
export default function IijimeLogo({ compact = false, className = "" }: IijimeLogoProps) {
  return (
    <div className={`inline-flex items-center select-none ${className}`}>
      <svg
        width={compact ? 122 : 138}
        height={compact ? 40 : 44}
        viewBox="0 0 162 54"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="ijime ロゴ"
        className="shrink-0"
      >
        <defs>
          <linearGradient
            id="ijiSupportGrad"
            x1="15"
            y1="27"
            x2="52"
            y2="27"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#E08A44" />
            <stop offset="50%" stopColor="#2A6F68" />
            <stop offset="100%" stopColor="#4A9B92" />
          </linearGradient>
        </defs>

        {/* Warm soft sage backdrop cradling the "i - j - i" human trio */}
        <rect
          x="3"
          y="4"
          width="60"
          height="46"
          rx="15"
          fill="#EDF5F4"
          stroke="#CFE3E0"
          strokeWidth="1.2"
        />

        {/* First 'i' (Left person leaning gently inward) */}
        <circle cx="17.2" cy="13.5" r="4.1" fill="#E08A44" />
        <path
          d="M16.8 22.5Q17.8 30.5 18.8 39.2"
          stroke="#2A6F68"
          strokeWidth="5.6"
          strokeLinecap="round"
        />

        {/* Middle 'j' (Central caring figure with gentle cradling j-curve) */}
        <circle cx="33.2" cy="12" r="4.3" fill="#2A6F68" />
        <path
          d="M33.2 21.5V39.2C33.2 44.4 29.2 46.6 24.6 45.4"
          stroke="#2A6F68"
          strokeWidth="5.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Second 'i' (Right person leaning gently inward) */}
        <circle cx="49.2" cy="13.5" r="4.1" fill="#4A9B92" />
        <path
          d="M49.6 22.5Q48.6 30.5 47.6 39.2"
          stroke="#2A6F68"
          strokeWidth="5.6"
          strokeLinecap="round"
        />

        {/* Subtle warm connecting arms across i - j - i */}
        <path
          d="M18 27.6Q25.6 31.2 33.2 27.2Q40.8 31.2 48.4 27.6"
          stroke="url(#ijiSupportGrad)"
          strokeWidth="3.4"
          strokeLinecap="round"
        />

        {/* 'm' - rounded humanist double arch */}
        <path
          d="M74 22.5V39.2M74 27.6C74 21.2 91.5 21.2 91.5 28V39.2M91.5 27.6C91.5 21.2 109 21.2 109 28V39.2"
          stroke="#334155"
          strokeWidth="5.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* 'e' - soft open rounded loop */}
        <path
          d="M123.5 30.4H144C144 21 122.5 20.8 122.5 30.6C122.5 40 139.2 41 143 37.2"
          stroke="#334155"
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
