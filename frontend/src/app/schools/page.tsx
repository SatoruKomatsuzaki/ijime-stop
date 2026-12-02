"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  ChevronRight,
  Clock,
  Lock,
  MessageSquare,
  Search,
} from "lucide-react";
import IijimeLogo from "@/components/IijimeLogo";
import { SchoolListItem, searchSchools } from "@/lib/api";

export default function SchoolsDirectoryPage() {
  const [query, setQuery] = useState<string>("");
  const [schoolType, setSchoolType] = useState<string>("");
  const [items, setItems] = useState<SchoolListItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const loadSchools = useCallback(async (q: string, sType: string) => {
    setLoading(true);
    try {
      const data = await searchSchools({ q, school_type: sType });
      setItems(data);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadSchools(query, schoolType);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query, schoolType, loadSchools]);

  const getTierBadge = (tier: string) => {
    if (tier === "Platinum") {
      return (
        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-[#EDF5F4] text-[#2A6F68] border border-[#CFE3E0]">
          <Award className="w-3.5 h-3.5" />
          Safe Campus プラチナ
        </span>
      );
    }
    if (tier === "Gold" || tier === "Verified") {
      return (
        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-[#F3F8F7] text-[#2A6F68] border border-[#DCE8E6]">
          <CheckCircle2 className="w-3.5 h-3.5" />
          48時間対応認証
        </span>
      );
    }
    if (tier === "Locked") {
      return (
        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-500">
          <Lock className="w-3 h-3" />
          データ収集中
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-[#FEF7EA] text-[#9A6700] border border-[#F3DEC0]">
        <Clock className="w-3.5 h-3.5" />
        対応スピード確認中
      </span>
    );
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#334155] pb-16">
      <header className="sticky top-0 z-20 bg-[#FAF9F6]/95 backdrop-blur border-b border-[#E6ECEA]">
        <div className="max-w-3xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <Link href="/">
            <IijimeLogo compact />
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#EDF5F4] hover:bg-[#DFECEA] text-[#2A6F68] text-xs sm:text-sm font-bold transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>きろくノートへ</span>
          </Link>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 pt-7 space-y-6">
        {/* Gentle Explanation Card */}
        <section className="bg-white rounded-3xl border border-[#E6ECEA] p-6 sm:p-7 space-y-2.5 shadow-[0_4px_24px_rgba(42,111,104,0.04)]">
          <h1 className="text-lg sm:text-xl font-bold text-[#334155]">
            学校の対応透明性インデックス
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            件数の少なさではなく、<strong>「相談から48時間以内にチームで動けているか」</strong>と<strong>「学校の公式な改善アクション」</strong>を見える化する仕組みです。
          </p>
          <p className="text-xs text-slate-400 flex items-center gap-1.5 pt-0.5">
            <Lock className="w-3.5 h-3.5 text-[#2A6F68] shrink-0" />
            <span>
              個人特定を防ぐため、3世帯以上の独立した匿名数値が集まった学校のみ対応スピードを公開します。
            </span>
          </p>
        </section>

        {/* Search & Filter */}
        <section className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              data-testid="school-search-input"
              placeholder="学校名・都道府県・市区町村・13桁コードで検索"
              className="w-full rounded-2xl border border-[#D7E3E0] bg-white pl-11 pr-4 py-3.5 text-sm text-[#334155] focus:outline-none focus:ring-2 focus:ring-[#2A6F68]/35"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              { value: "", label: "すべて" },
              { value: "小学校", label: "小学校" },
              { value: "中学校", label: "中学校" },
            ].map((tab) => (
              <button
                key={tab.label}
                type="button"
                onClick={() => setSchoolType(tab.value)}
                className={`px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition ${
                  schoolType === tab.value
                    ? "bg-[#2A6F68] text-white"
                    : "bg-white border border-[#E2EAE8] text-slate-600 hover:bg-[#F2F6F5]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </section>

        {/* School List */}
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-400">読み込み中…</div>
        ) : items.length === 0 ? (
          <div className="bg-white rounded-3xl border border-[#E6ECEA] p-8 text-center text-sm text-slate-500">
            該当する学校が見つかりませんでした。
          </div>
        ) : (
          <div className="space-y-3.5">
            {items.map((item) => (
              <Link
                key={item.school.school_code}
                href={`/schools/${item.school.school_code}`}
                data-testid={`school-card-${item.school.school_code}`}
                className="block bg-white hover:bg-[#FAFDFC] rounded-3xl border border-[#E6ECEA] hover:border-[#BFD9D5] p-5 sm:p-6 transition shadow-[0_2px_14px_rgba(15,23,42,0.02)]"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-xs text-slate-400">
                      {item.school.prefecture} {item.school.municipality} ・ {item.school.school_type}（コード:{" "}
                      {item.school.school_code}）
                    </div>
                    <h2 className="text-base sm:text-lg font-bold text-[#334155] mt-0.5 flex items-center gap-1">
                      <span>{item.school.name}</span>
                      <ChevronRight className="w-4 h-4 text-slate-400" />
                    </h2>
                  </div>

                  {getTierBadge(item.telemetry.safe_campus_tier)}
                </div>

                <div className="mt-4 pt-3.5 border-t border-[#F0F4F3] flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
                  {item.telemetry.is_locked ? (
                    <span className="text-slate-400">
                      {item.telemetry.lock_message}
                    </span>
                  ) : (
                    <div className="flex flex-wrap items-center gap-4">
                      <span>
                        初回対応スピード中央値:{" "}
                        <strong className="text-[#334155]">
                          {item.telemetry.median_lead_time_hours}時間
                        </strong>
                      </span>
                      <span>
                        48時間以内対応率:{" "}
                        <strong className="text-[#2A6F68]">
                          {item.telemetry.within_48h_rate}%
                        </strong>
                      </span>
                    </div>
                  )}

                  <div className="flex items-center gap-3 text-slate-500">
                    <span>公式アクション {item.official_action_count}件</span>
                    <span className="inline-flex items-center gap-1">
                      <MessageSquare className="w-3.5 h-3.5 text-[#2A6F68]" />
                      補足ノート {item.published_note_count}件
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
