"use client";

import React, { useState } from "react";
import { Lock, Plus, Trash2, Users, X } from "lucide-react";
import {
  createPersonAlias,
  deletePersonAlias,
  PersonAliasItem,
  PersonRole,
  updatePersonAlias,
} from "@/lib/api";
import { PERSON_ROLE_META } from "./PersonPillText";

interface PersonAliasModalProps {
  aliases: PersonAliasItem[];
  onClose: () => void;
  onChanged: () => void;
}

export default function PersonAliasModal({
  aliases,
  onClose,
  onChanged,
}: PersonAliasModalProps) {
  const [newRealName, setNewRealName] = useState<string>("");
  const [newAliasLabel, setNewAliasLabel] = useState<string>("");
  const [newRole, setNewRole] = useState<PersonRole>("target");
  const [saving, setSaving] = useState<boolean>(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRealName.trim()) return;
    setSaving(true);
    try {
      await createPersonAlias({
        real_name: newRealName.trim(),
        alias_label: newAliasLabel.trim() || undefined,
        role: newRole,
      });
      setNewRealName("");
      setNewAliasLabel("");
      onChanged();
    } finally {
      setSaving(false);
    }
  };

  const handleRoleUpdate = async (item: PersonAliasItem, role: PersonRole) => {
    await updatePersonAlias(item.id, { role });
    onChanged();
  };

  const handleLabelBlur = async (item: PersonAliasItem, nextLabel: string) => {
    const clean = nextLabel.trim();
    if (!clean || clean === item.alias_label) return;
    await updatePersonAlias(item.id, { alias_label: clean });
    onChanged();
  };

  const handleDelete = async (id: number) => {
    await deletePersonAlias(id);
    onChanged();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/30 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        data-testid="person-alias-modal"
        className="w-full max-w-xl bg-white rounded-3xl border border-[#E2EAE8] shadow-xl p-6 sm:p-8 space-y-5 max-h-[88vh] flex flex-col"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-bold text-[#334155] flex items-center gap-2">
              <Users className="w-5 h-5 text-[#2A6F68]" />
              <span>登場人物の仮名リスト（本名を守る設定）</span>
            </h2>
            <p className="text-xs text-slate-500 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[#2A6F68] shrink-0" />
              <span>
                この対応表はあなただけが見られます。共有リンクやバトンリンクには仮名だけが表示されます。
              </span>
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

        {/* Existing Aliases List */}
        <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
          {aliases.length === 0 ? (
            <div className="rounded-2xl bg-[#FAF9F6] border border-[#E6ECEA] p-6 text-center text-xs text-slate-500">
              まだ登録されている人物はありません。メモの中で「〇〇くん」「〇〇先生」と話したり書いたりすると自動でここに追加されます。
            </div>
          ) : (
            aliases.map((item) => {
              const style = PERSON_ROLE_META[item.role]?.pillClass || PERSON_ROLE_META.other.pillClass;
              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl bg-[#FAF9F6] border border-[#E6ECEA] px-4 py-3 text-xs sm:text-sm"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-bold text-[#334155]">{item.real_name}</span>
                    <span className="text-slate-400">→</span>
                    <input
                      type="text"
                      defaultValue={item.alias_label}
                      onBlur={(e) => handleLabelBlur(item, e.target.value)}
                      aria-label="仮名ラベル"
                      className={`w-24 px-2.5 py-1 rounded-full text-xs font-bold border text-center ${style}`}
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      value={item.role}
                      onChange={(e) =>
                        handleRoleUpdate(item, e.target.value as PersonRole)
                      }
                      className="rounded-xl border border-[#D4DFDC] bg-white px-2.5 py-1 text-xs font-medium text-[#334155]"
                    >
                      {(Object.keys(PERSON_ROLE_META) as PersonRole[]).map((rKey) => (
                        <option key={rKey} value={rKey}>
                          {PERSON_ROLE_META[rKey].label}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      title="削除"
                      className="p-1.5 rounded-full text-slate-400 hover:text-[#9E473B] hover:bg-[#FDF2F0] transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Add New Mapping Form */}
        <form
          onSubmit={handleAdd}
          className="rounded-2xl bg-[#F8FAF9] border border-[#E2ECEA] p-4 space-y-3"
        >
          <div className="text-xs font-bold text-[#334155]">
            ＋ あらかじめ守りたい名前を追加する
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              required
              value={newRealName}
              onChange={(e) => setNewRealName(e.target.value)}
              placeholder="本名・呼び名（例：田中）"
              className="rounded-xl border border-[#D4DFDC] bg-white px-3 py-2 text-xs text-[#334155]"
            />
            <input
              type="text"
              value={newAliasLabel}
              onChange={(e) => setNewAliasLabel(e.target.value)}
              placeholder="仮名（空欄なら自動：児童A等）"
              className="rounded-xl border border-[#D4DFDC] bg-white px-3 py-2 text-xs text-[#334155]"
            />
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as PersonRole)}
              className="rounded-xl border border-[#D4DFDC] bg-white px-3 py-2 text-xs text-[#334155]"
            >
              {(Object.keys(PERSON_ROLE_META) as PersonRole[]).map((rKey) => (
                <option key={rKey} value={rKey}>
                  役割：{PERSON_ROLE_META[rKey].label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between pt-1">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2A6F68] hover:bg-[#215B55] text-white text-xs font-bold transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{saving ? "追加中…" : "仮名リストに追加"}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white border border-[#D4DFDC] hover:bg-slate-50 text-xs font-bold text-[#334155]"
            >
              とじる
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
