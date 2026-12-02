"use client";

import React from "react";
import { Award, CheckCircle2, Clock, ShieldCheck, Sparkles, Users } from "lucide-react";
import { CertifiedOrganization, StatutoryRiskSummary } from "@/lib/api";
import { DOMAIN_CONFIG, DomainMode } from "@/lib/domainConfig";

interface SafeIndexViewProps {
  mode: DomainMode;
  organizations: CertifiedOrganization[];
  riskSummary: StatutoryRiskSummary | null;
}

export default function SafeIndexView({
  mode,
  organizations,
  riskSummary,
}: SafeIndexViewProps) {
  const dict = DOMAIN_CONFIG[mode];
  const currentInactionHours = riskSummary
    ? Math.round((riskSummary.inaction_seconds / 3600) * 10) / 10
    : 0;

  return (
    <div className="space-y-6">
      {/* Positive Structural Incentive Concept Header */}
      <section className="rounded-2xl bg-gradient-to-r from-teal-900 via-emerald-900 to-slate-900 text-white p-6 shadow-md">
        <div className="max-w-3xl space-y-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-400/20 border border-emerald-300/40 text-emerald-200 text-xs font-bold">
            <Award className="w-4 h-4" />
            隠蔽する組織より「48時間以内に動く透明な組織」が評価される社会へ
          </span>
          <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight">
            {dict.safeIndexTitle}
          </h2>
          <p className="text-xs sm:text-sm text-emerald-100 leading-relaxed">
            {dict.safeIndexSubtitle}。「件数ゼロ」を競わせると隠蔽が生まれますが、
            <strong>「相談から48時間以内の初期対応率」</strong>と<strong>「単独抱え込みゼロ（チーム介入率）」</strong>を評価軸にすることで、早期発見・誠実対応を行う学校・企業を正当に称えます。
          </p>
        </div>
      </section>

      {/* Current Case SLA Benchmark Comparison */}
      <section className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs font-bold text-slate-500">ゴールド認証基準（初期対応）</div>
          <div className="text-2xl font-extrabold text-teal-700 mt-1">48.0 時間以内</div>
          <p className="text-[11px] text-slate-500 mt-1">書面または対策チームによる一次介入</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs font-bold text-slate-500">現在記録中の事案・経過時間</div>
          <div
            className={`text-2xl font-extrabold mt-1 ${
              currentInactionHours > 48 ? "text-rose-600" : "text-emerald-600"
            }`}
          >
            {currentInactionHours} 時間
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            {currentInactionHours > 48
              ? "48時間基準を超過（要エスカレーション）"
              : "48時間基準内または未発生"}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs font-bold text-slate-500">単独抱え込み防止基準</div>
          <div className="text-2xl font-extrabold text-indigo-700 mt-1">複数名・組織対応</div>
          <p className="text-[11px] text-slate-500 mt-1">担任・直属上司1人での握り潰しを構造排除</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs font-bold text-slate-500">私刑・晒し排除ポリシー</div>
          <div className="text-2xl font-extrabold text-slate-800 mt-1">100% 公的検証型</div>
          <p className="text-[11px] text-slate-500 mt-1">ネット私刑を行わずSHA-256監査証跡で評価</p>
        </div>
      </section>

      {/* Certified Model Organizations Directory */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-teal-600" />
            透明性・48時間初期対応モデル認証機関一覧
          </h3>
          <span className="text-xs text-slate-500">SHA-256対応履歴ログに基づく客観指標</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {organizations.map((org) => (
            <div
              key={org.id}
              data-testid={`safe-org-card-${org.org_code}`}
              className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-mono text-slate-400">{org.org_code} ・ {org.region}</span>
                  <h4 className="text-base font-bold text-slate-900">{org.org_name}</h4>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-xs font-extrabold border ${
                    org.certification_tier === "Platinum"
                      ? "bg-teal-50 text-teal-900 border-teal-300"
                      : org.certification_tier === "Gold"
                      ? "bg-amber-50 text-amber-900 border-amber-300"
                      : "bg-sky-50 text-sky-900 border-sky-300"
                  }`}
                >
                  ★ {org.certification_tier} 認証
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-xl p-3 border border-slate-100 text-center">
                <div>
                  <div className="text-[11px] text-slate-500 flex items-center justify-center gap-1">
                    <Clock className="w-3 h-3 text-teal-600" />
                    平均初期対応
                  </div>
                  <div className="text-sm font-extrabold text-slate-900 mt-0.5">
                    {org.avg_initial_response_hours} 時間
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 flex items-center justify-center gap-1">
                    <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                    48h以内対応率
                  </div>
                  <div className="text-sm font-extrabold text-emerald-700 mt-0.5">
                    {org.within_48h_rate}%
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 flex items-center justify-center gap-1">
                    <Users className="w-3 h-3 text-indigo-600" />
                    チーム介入率
                  </div>
                  <div className="text-sm font-extrabold text-indigo-700 mt-0.5">
                    {org.team_escalation_rate}%
                  </div>
                </div>
              </div>

              <p className="text-xs text-slate-700 leading-relaxed flex items-start gap-1.5">
                <ShieldCheck className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                <span>{org.public_pledge}</span>
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
