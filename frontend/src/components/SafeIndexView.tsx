"use client";

import React from "react";
import { HeartHandshake } from "lucide-react";
import { CertifiedOrganization } from "@/lib/api";

interface SafeIndexViewProps {
  organizations: CertifiedOrganization[];
}

export default function SafeIndexView({ organizations }: SafeIndexViewProps) {
  return (
    <div className="space-y-3">
      {organizations.map((org) => (
        <div
          key={org.id}
          className="rounded-2xl bg-white border border-[#E6ECEA] p-4 space-y-1.5 text-sm"
        >
          <div className="font-bold text-[#2A6F68] flex items-center gap-2">
            <HeartHandshake className="w-4 h-4 shrink-0" />
            <span>{org.org_name}（平均初期対応 {org.avg_initial_response_hours}時間）</span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">{org.public_pledge}</p>
        </div>
      ))}
    </div>
  );
}
