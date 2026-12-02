"use client";

import React from "react";
import { PersonAliasItem, PersonRole } from "@/lib/api";

export const PERSON_ROLE_META: Record<
  PersonRole,
  { label: string; pillClass: string }
> = {
  target: {
    label: "相手",
    pillClass:
      "bg-[#FDF2F0] text-[#9E473B] border-[#F2D3CE] hover:bg-[#F9E4E0]",
  },
  friend: {
    label: "お友達",
    pillClass:
      "bg-[#EBF6F2] text-[#226658] border-[#CBE6DC] hover:bg-[#DCEFE8]",
  },
  teacher: {
    label: "先生・窓口",
    pillClass:
      "bg-[#EEF2FA] text-[#3B5998] border-[#D3DDF2] hover:bg-[#E1E8F6]",
  },
  other: {
    label: "その他",
    pillClass:
      "bg-[#F2F6F5] text-[#2A6F68] border-[#D4E2DF] hover:bg-[#E4EEEC]",
  },
};

export function inferRoleFromLabel(
  label: string,
  aliases: PersonAliasItem[]
): PersonRole {
  const found = aliases.find((a) => a.alias_label === label);
  if (found) return found.role;
  if (label.startsWith("友人") || label.startsWith("同僚") || label.includes("C")) {
    return "friend";
  }
  if (
    label.startsWith("担任") ||
    label.startsWith("先生") ||
    label.startsWith("上司") ||
    label.endsWith("先生") ||
    label.endsWith("課長")
  ) {
    return "teacher";
  }
  return "target";
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

interface PersonPillTextProps {
  text: string;
  aliases: PersonAliasItem[];
  onSelectAlias?: (aliasLabel: string) => void;
}

/**
 * Renders text while highlighting pseudonymized person labels (e.g. 児童A, 担任T)
 * as interactive Teams-style rounded pill badges.
 */
export default function PersonPillText({
  text,
  aliases,
  onSelectAlias,
}: PersonPillTextProps) {
  if (!text) return null;

  const customLabels = aliases
    .map((a) => a.alias_label.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp);

  const defaultPattern = "(?:児童|生徒|友人|担任|先生|社員|同僚|上司|関係者)[A-ZＡ-Ｚ0-9]{1,3}";
  const innerSource =
    customLabels.length > 0
      ? `(?:${customLabels.join("|")}|${defaultPattern})`
      : `(?:${defaultPattern})`;
  const combinedSource = `([@＠]?${innerSource})`;

  const regex = new RegExp(combinedSource, "g");
  const parts = text.split(regex);

  if (parts.length <= 1) {
    return <>{text}</>;
  }

  const checkRegex = new RegExp(`^${combinedSource}$`);

  return (
    <>
      {parts.map((part, idx) => {
        if (!part) return null;
        if (checkRegex.test(part)) {
          const cleanLabel = part.replace(/^[@＠]+/, "");
          const role = inferRoleFromLabel(cleanLabel, aliases);
          const style = PERSON_ROLE_META[role]?.pillClass || PERSON_ROLE_META.other.pillClass;

          if (onSelectAlias) {
            return (
              <button
                key={idx}
                type="button"
                onClick={() => onSelectAlias(cleanLabel)}
                title={`「${cleanLabel}」が登場する記録を絞り込む`}
                className={`inline-flex items-center px-2.5 py-0.5 mx-0.5 rounded-full text-xs font-bold border align-baseline transition ${style}`}
              >
                @{cleanLabel}
              </button>
            );
          }

          return (
            <span
              key={idx}
              className={`inline-flex items-center px-2.5 py-0.5 mx-0.5 rounded-full text-xs font-bold border align-baseline ${style}`}
            >
              @{cleanLabel}
            </span>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </>
  );
}
