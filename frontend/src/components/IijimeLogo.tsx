"use client";

import React from "react";

interface IijimeLogoProps {
  compact?: boolean;
  className?: string;
}

/**
 * Custom SVG Brand Logo "momy &"
 * Warm, rounded modern humanist typography in soft slate (#334155) and deep calm green (#2A6F68),
 * featuring a gentle connecting "&" emblem with a warm寄り添い accent dot (#E08A44).
 */
export default function IijimeLogo({ compact = false, className = "" }: IijimeLogoProps) {
  return (
    <div className={`inline-flex items-center select-none ${className}`}>
      <svg
        width={compact ? 132 : 150}
        height={compact ? 38 : 44}
        viewBox="0 0 184 50"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="momy & ロゴ"
        className="shrink-0"
      >
        {/* 'm' */}
        <path
          d="M6 19.5V35M6 24.5C6 18.2 20.5 18.2 20.5 24.8V35M20.5 24.5C20.5 18.2 35 18.2 35 24.8V35"
          stroke="#334155"
          strokeWidth="4.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* 'o' */}
        <circle
          cx="52"
          cy="27.2"
          r="8"
          stroke="#334155"
          strokeWidth="4.7"
        />

        {/* 'm' */}
        <path
          d="M69 19.5V35M69 24.5C69 18.2 83.5 18.2 83.5 24.8V35M83.5 24.5C83.5 18.2 98 18.2 98 24.8V35"
          stroke="#334155"
          strokeWidth="4.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* 'y' - warm rounded cup + gentle curved descender */}
        <path
          d="M110 19.5V27.4C110 33 124.5 33 124.5 27.4V19.5M124.5 27.4V37.2C124.5 43 119.8 45.4 114 44.6"
          stroke="#334155"
          strokeWidth="4.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Soft sage pebble cradling the '&' connecting mark */}
        <rect
          x="137"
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
          d="M169.5 34.5L154 20.5C150.5 17.2 151.2 12.2 156.2 12.2C160.8 12.2 162.2 16.5 158.2 20.2L150.5 26.8C146.2 30.5 148.2 36.2 154.8 36.2C160.5 36.2 164.8 32.5 168.8 26.5"
          stroke="#2A6F68"
          strokeWidth="4.0"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Subtle warm寄り添い・つながり accent dot */}
        <circle cx="169.5" cy="14.2" r="2.9" fill="#E08A44" />
      </svg>
    </div>
  );
}
