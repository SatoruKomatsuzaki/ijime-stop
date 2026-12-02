"use client";

import React, { useEffect, useState } from "react";
import { Check, Lock, Search, X } from "lucide-react";
import {
  AuthUser,
  SchoolListItem,
  searchSchools,
  updateMySettings,
} from "@/lib/api";

interface SchoolSettingsModalProps {
  user: AuthUser;
  onClose: () => void;
  onUpdated: (updatedUser: AuthUser) => void;
}

export default function SchoolSettingsModal({
  user,
  onClose,
  onUpdated,
}: SchoolSettingsModalProps) {
  const [filterText, setFilterText] = useState<string>("");
  const [schools, setSchools] = useState<SchoolListItem[]>([]);
  const [selectedCode, setSelectedCode] = useState<string>(user.school_code || "");
  const [optIn, setOptIn] = useState<boolean>(user.telemetry_opt_in);
  const [saving, setSaving] = useState<boolean>(false);
  const [savedMsg, setSavedMsg] = useState<boolean>(false);

  useEffect(() => {
    searchSchools({ q: filterText })
      .then(setSchools)
      .catch(() => setSchools([]));
  }, [filterText]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await updateMySettings({
        school_code: selectedCode || null,
        telemetry_opt_in: optIn,
      });
      onUpdated(updated);
      setSavedMsg(true);
      window.setTimeout(() => {
        onClose();
      }, 900);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/30 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        data-testid="school-settings-modal"
        className="w-full max-w-lg bg-white rounded-3xl border border-[#E2EAE8] shadow-xl p-6 sm:p-8 space-y-6"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#334155]">
              学校登録 ＆ 匿名統計への協力設定
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              任意の設定です。登録しなくてもすべての記録機能をお使いいただけます。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="とじる"
            className="p-1.5 rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-5">
          {/* 13-Digit School Code Searchable Selector */}
          <div className="space-y-2">
            <label className="block text-xs sm:text-sm font-bold text-[#334155]">
              通っている学校（13桁コード・学校名で検索）
            </label>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="学校名・市区町村・13桁コードで絞り込み"
                className="w-full rounded-xl border border-[#D4DFDC] bg-[#FAF9F6] pl-9 pr-3 py-2 text-xs sm:text-sm text-[#334155]"
              />
            </div>

            <select
              value={selectedCode}
              onChange={(e) => setSelectedCode(e.target.value)}
              data-testid="school-code-select"
              className="w-full rounded-xl border border-[#D4DFDC] bg-white px-3.5 py-2.5 text-xs sm:text-sm text-[#334155]"
            >
              <option value="">（選択しない）</option>
              {schools.map((item) => (
                <option key={item.school.school_code} value={item.school.school_code}>
                  {item.school.name}（{item.school.prefecture}
                  {item.school.municipality} / {item.school.school_code}）
                </option>
              ))}
            </select>
          </div>

          {/* Telemetry Opt-in Toggle */}
          <div className="rounded-2xl bg-[#F8FAF9] border border-[#E2ECEA] p-4 space-y-2.5">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={optIn}
                onChange={(e) => setOptIn(e.target.checked)}
                data-testid="telemetry-optin-checkbox"
                className="mt-1 w-4 h-4 accent-[#2A6F68] rounded shrink-0"
              />
              <span className="text-xs sm:text-sm font-semibold text-[#334155] leading-relaxed">
                個人情報を除いた「対応日数などの数値だけ」を匿名で学校の透明化に役立てる（オプトイン）
              </span>
            </label>

            <p className="text-[11px] text-slate-500 leading-relaxed flex items-start gap-1.5 pl-7">
              <Lock className="w-3.5 h-3.5 text-[#2A6F68] shrink-0 mt-0.5" />
              <span>
                書いたメモの本文・名前・写真・音声は一切集計されません。また、同じ学校で<strong>3世帯以上</strong>の協力が集まるまで数値は非公開のまま守られます。
              </span>
            </p>
          </div>

          {savedMsg && (
            <div className="rounded-xl bg-[#EDF5F4] px-4 py-2.5 text-xs font-bold text-[#2A6F68] flex items-center justify-center gap-1.5">
              <Check className="w-4 h-4" />
              設定を保存しました
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-600 transition"
            >
              キャンセル
            </button>
            <button
              type="submit"
              disabled={saving}
              data-testid="save-school-settings-btn"
              className="px-5 py-2.5 rounded-xl bg-[#2A6F68] hover:bg-[#215B55] disabled:opacity-60 text-white text-xs sm:text-sm font-bold transition"
            >
              {saving ? "保存中…" : "設定を保存する"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
