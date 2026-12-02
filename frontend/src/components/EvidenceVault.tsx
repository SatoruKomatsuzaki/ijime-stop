"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  AtSign,
  BookOpen,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Filter,
  Gift,
  HeartHandshake,
  Lock,
  LockOpen,
  Mic,
  Plus,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import PersonPillText, { PERSON_ROLE_META } from "./PersonPillText";
import ProtectedAttachment from "./ProtectedAttachment";
import {
  AIStructuredDraft,
  createEvidence,
  createRecordHandoff,
  DetectedPerson,
  EvidenceRecord,
  PersonAliasItem,
  PersonRole,
  structureMemoWithAI,
  updatePersonAlias,
} from "@/lib/api";
import { DOMAIN_CONFIG, DomainMode } from "@/lib/domainConfig";
import {
  detectLivePersonsInText,
  LivePersonOverride,
} from "@/lib/livePersonDetector";

interface EvidenceVaultProps {
  mode: DomainMode;
  records: EvidenceRecord[];
  personAliases?: PersonAliasItem[];
  onRecordCreated: (rec: EvidenceRecord) => void;
  onAliasesChanged?: () => void;
  onOpenSampleGuide?: () => void;
  jumpTarget?: { recordId: number; seq: number } | null;
  onJumpComplete?: () => void;
}

// Minimal Web Speech API TypeScript declarations
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      0: { transcript: string };
    };
  };
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

type WhenChoice = "today" | "yesterday" | "custom";

function toLocalDatetimeValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function formatFriendlyDate(isoOrLocal: string): string {
  const d = new Date(isoOrLocal);
  if (Number.isNaN(d.getTime())) {
    return isoOrLocal.replace("T", " ");
  }
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const hours = String(d.getHours()).padStart(2, "0");
  const mins = String(d.getMinutes()).padStart(2, "0");
  return `${month}月${day}日 ${hours}:${mins}ごろ`;
}

export default function EvidenceVault({
  mode,
  records,
  personAliases = [],
  onRecordCreated,
  onAliasesChanged,
  onOpenSampleGuide,
  jumpTarget,
  onJumpComplete,
}: EvidenceVaultProps) {
  const dict = DOMAIN_CONFIG[mode];

  // ==========================================================
  // 1. Conversational Chat & Web Speech API Voice Input State
  // ==========================================================
  const [chatText, setChatText] = useState<string>("");
  const [interimSpeech, setInterimSpeech] = useState<string>("");
  const [isListening, setIsListening] = useState<boolean>(false);
  const [speechNotice, setSpeechNotice] = useState<string | null>(null);
  const [chatAttachment, setChatAttachment] = useState<File | null>(null);

  const [structuring, setStructuring] = useState<boolean>(false);
  const [previewDraft, setPreviewDraft] = useState<AIStructuredDraft | null>(null);
  const [savingPreview, setSavingPreview] = useState<boolean>(false);

  // Real-time Teams-style person detection & @mention state (while typing, BEFORE AI button)
  const [liveOverrides, setLiveOverrides] = useState<Record<string, LivePersonOverride>>({});
  const [activeLiveRealName, setActiveLiveRealName] = useState<string | null>(null);
  const [mentionPickerOpen, setMentionPickerOpen] = useState<boolean>(false);
  const [mentionQuery, setMentionQuery] = useState<string>("");
  const [mentionTriggerRange, setMentionTriggerRange] = useState<{
    start: number;
    end: number;
  } | null>(null);
  const chatTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Teams-style person pill quick editor on AI preview + timeline filter
  const [editingPerson, setEditingPerson] = useState<DetectedPerson | null>(null);
  const [editAliasInput, setEditAliasInput] = useState<string>("");
  const [editRoleInput, setEditRoleInput] = useState<PersonRole>("target");
  const [selectedAliasFilter, setSelectedAliasFilter] = useState<string | null>(null);
  const [highlightedRecordId, setHighlightedRecordId] = useState<number | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  // ==========================================================
  // 2. Accordion Manual Step-by-Step Form State
  // ==========================================================
  const [showManualAccordion, setShowManualAccordion] = useState<boolean>(false);
  const [whenChoice, setWhenChoice] = useState<WhenChoice>("today");
  const [occurredAt, setOccurredAt] = useState<string>(() => toLocalDatetimeValue(new Date()));
  const [selectedPlace, setSelectedPlace] = useState<string>(dict.locationTags[0]);
  const [customPlace, setCustomPlace] = useState<string>("");
  const [memoText, setMemoText] = useState<string>("");
  const [showMoreOptions, setShowMoreOptions] = useState<boolean>(false);
  const [feelingText, setFeelingText] = useState<string>("");
  const [reporterRole, setReporterRole] = useState<string>(
    mode === "school" ? "guardian" : "victim"
  );
  const [attendanceStatus, setAttendanceStatus] = useState<string>("normal");
  const [involvedParties, setInvolvedParties] = useState<string>("");
  const [manualAttachment, setManualAttachment] = useState<File | null>(null);
  const [submittingManual, setSubmittingManual] = useState<boolean>(false);

  const [savedNotice, setSavedNotice] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Inline quick Pattern B baton issuer per diary card
  const [batonTargetId, setBatonTargetId] = useState<number | null>(null);
  const [batonMessage, setBatonMessage] = useState<string>("うちの子から聞いた話です。必要になったら使ってくださいね。");
  const [issuedBatonUrl, setIssuedBatonUrl] = useState<string | null>(null);
  const [batonCopied, setBatonCopied] = useState<boolean>(false);
  const [issuingBaton, setIssuingBaton] = useState<boolean>(false);

  const handleIssueQuickBaton = async (recordId: number) => {
    setIssuingBaton(true);
    try {
      const created = await createRecordHandoff({
        domain_mode: mode,
        record_ids: [recordId],
        message: batonMessage.trim(),
      });
      const url = `${window.location.origin}/handoff/${created.token}`;
      setIssuedBatonUrl(url);
    } finally {
      setIssuingBaton(false);
    }
  };

  useEffect(() => {
    setSelectedPlace(DOMAIN_CONFIG[mode].locationTags[0]);
    setReporterRole(mode === "school" ? "guardian" : "victim");
    setPreviewDraft(null);
  }, [mode]);

  // Cleanup speech recognition & highlight timer on unmount
  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) {
        window.clearTimeout(highlightTimerRef.current);
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // Smoothly scroll & softly highlight target record card when jumping from A4 Report
  useEffect(() => {
    if (!jumpTarget) return;
    const targetId = jumpTarget.recordId;
    setSelectedAliasFilter(null);
    setHighlightedRecordId(targetId);

    if (highlightTimerRef.current) {
      window.clearTimeout(highlightTimerRef.current);
    }

    const scrollTimer = window.setTimeout(() => {
      const el = document.getElementById(`record-card-${targetId}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      onJumpComplete?.();
    }, 60);

    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedRecordId((curr) => (curr === targetId ? null : curr));
    }, 2600);

    return () => {
      window.clearTimeout(scrollTimer);
    };
  }, [jumpTarget, onJumpComplete]);

  const toggleVoiceInput = () => {
    setSpeechNotice(null);
    setErrorMsg(null);

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      setInterimSpeech("");
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;

    if (!SpeechRec) {
      setSpeechNotice(
        "お使いのブラウザでは音声ボタンが非対応のため、キーボードのマイクまたは文字入力でお書きください。"
      );
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = "ja-JP";
      rec.interimResults = true;
      rec.continuous = true;

      rec.onresult = (event: SpeechRecognitionEventLike) => {
        let finalChunk = "";
        let interimChunk = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          if (res.isFinal) {
            finalChunk += res[0].transcript;
          } else {
            interimChunk += res[0].transcript;
          }
        }
        if (finalChunk) {
          setChatText((prev) => (prev ? `${prev}${finalChunk}` : finalChunk));
        }
        setInterimSpeech(interimChunk);
      };

      rec.onerror = (ev) => {
        setIsListening(false);
        setInterimSpeech("");
        if (ev?.error === "not-allowed") {
          setSpeechNotice("マイクの許可がオフになっています。文字でそのまま入力しても大丈夫です。");
        } else {
          setSpeechNotice("音声の聞き取りを終了しました。続けて文字でも編集できます。");
        }
      };

      rec.onend = () => {
        setIsListening(false);
        setInterimSpeech("");
      };

      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
    } catch {
      setSpeechNotice("音声入力を開始できませんでした。そのまま文字でお書きください。");
    }
  };

  const syncAtMentionFromCursor = (val: string, cursorPos: number | null) => {
    const pos = cursorPos ?? val.length;
    const before = val.slice(0, pos);
    const m = before.match(/(?:^|[\s、。！？「『（(\n])([@＠])([^\s@＠、。！？「』）)\n]{0,16})$/);
    if (m && m.index !== undefined) {
      const prefixLen = m[0].length - m[1].length - m[2].length;
      const atStart = m.index + prefixLen;
      setMentionTriggerRange({ start: atStart, end: pos });
      setMentionQuery(m[2]);
      setMentionPickerOpen(true);
    } else if (mentionTriggerRange !== null) {
      setMentionTriggerRange(null);
      setMentionQuery("");
      setMentionPickerOpen(false);
    }
  };

  const insertAliasMention = (aliasLabel: string) => {
    const token = `@${aliasLabel} `;
    const el = chatTextareaRef.current;

    let nextText: string;
    let nextCursor: number;

    if (mentionTriggerRange) {
      nextText =
        chatText.slice(0, mentionTriggerRange.start) +
        token +
        chatText.slice(mentionTriggerRange.end);
      nextCursor = mentionTriggerRange.start + token.length;
    } else if (el && typeof el.selectionStart === "number") {
      const start = el.selectionStart;
      const end = el.selectionEnd ?? start;
      const needsLeadingSpace =
        start > 0 && !/[\s、。！？「『（(\n]$/.test(chatText.slice(0, start)) ? " " : "";
      const insertChunk = `${needsLeadingSpace}${token}`;
      nextText = chatText.slice(0, start) + insertChunk + chatText.slice(end);
      nextCursor = start + insertChunk.length;
    } else {
      const needsLeadingSpace =
        chatText.length > 0 && !/[\s、。！？\n]$/.test(chatText) ? " " : "";
      nextText = `${chatText}${needsLeadingSpace}${token}`;
      nextCursor = nextText.length;
    }

    setChatText(nextText);
    setMentionPickerOpen(false);
    setMentionTriggerRange(null);
    setMentionQuery("");

    window.requestAnimationFrame(() => {
      if (chatTextareaRef.current) {
        chatTextareaRef.current.focus();
        chatTextareaRef.current.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const handleStructureChat = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg(null);
    setSavedNotice(false);

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
    }

    const combinedText = `${chatText}${interimSpeech}`.trim();
    if (!combinedText) {
      setErrorMsg("あったことをひとこと話したり書いてから、送信ボタンを押してくださいね。");
      return;
    }

    const livePersonsSnapshot = detectLivePersonsInText(
      combinedText,
      personAliases,
      mode,
      liveOverrides
    );

    setStructuring(true);
    try {
      const draft = await structureMemoWithAI({
        text: combinedText,
        domain_mode: mode,
        client_now_iso: new Date().toISOString(),
        person_overrides: livePersonsSnapshot.map((lp) => ({
          real_name: lp.realName,
          alias_label: lp.aliasLabel,
          role: lp.role,
          protect: lp.protect,
        })),
      });
      setPreviewDraft(draft);
      setEditingPerson(null);
      setActiveLiveRealName(null);
      setMentionPickerOpen(false);
      setInterimSpeech("");
      onAliasesChanged?.();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : "うまく整理できませんでした。もう一度お試しください。"
      );
    } finally {
      setStructuring(false);
    }
  };

  const handleSaveStructuredPreview = async () => {
    if (!previewDraft) return;
    if (!previewDraft.objective_fact.trim()) {
      setErrorMsg("「あったこと」が空欄になっています。");
      return;
    }

    setSavingPreview(true);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.append("domain_mode", mode);
      fd.append("source_type", "vault_log");
      fd.append("occurred_at", previewDraft.occurred_at);
      fd.append("location", previewDraft.location || dict.locationTags[0]);
      fd.append("reporter_role", previewDraft.reporter_role || "guardian");
      fd.append("involved_parties", previewDraft.involved_parties || "");
      fd.append("objective_fact", previewDraft.objective_fact.trim());
      fd.append("subjective_note", previewDraft.subjective_note.trim());
      fd.append("attendance_status", previewDraft.attendance_status || "normal");
      if (chatAttachment) {
        fd.append("attachment", chatAttachment);
      }

      const created = await createEvidence(fd);
      onRecordCreated(created);

      setPreviewDraft(null);
      setChatText("");
      setChatAttachment(null);
      setLiveOverrides({});
      setActiveLiveRealName(null);
      setMentionPickerOpen(false);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 4500);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "保存できませんでした。");
    } finally {
      setSavingPreview(false);
    }
  };

  // Manual Form Handlers
  const selectToday = () => {
    setWhenChoice("today");
    setOccurredAt(toLocalDatetimeValue(new Date()));
  };

  const selectYesterday = () => {
    setWhenChoice("yesterday");
    const y = new Date();
    y.setDate(y.getDate() - 1);
    setOccurredAt(toLocalDatetimeValue(y));
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavedNotice(false);

    if (!memoText.trim()) {
      setErrorMsg("「なにがあったか」をひとこと書いてください。");
      return;
    }

    const finalLocation =
      selectedPlace === "その他" && customPlace.trim()
        ? customPlace.trim()
        : selectedPlace;

    setSubmittingManual(true);
    try {
      const fd = new FormData();
      fd.append("domain_mode", mode);
      fd.append("source_type", "vault_log");
      fd.append("occurred_at", occurredAt);
      fd.append("location", finalLocation);
      fd.append("reporter_role", reporterRole);
      fd.append("involved_parties", involvedParties.trim());
      fd.append("objective_fact", memoText.trim());
      fd.append("subjective_note", feelingText.trim());
      fd.append("attendance_status", attendanceStatus);
      if (manualAttachment) {
        fd.append("attachment", manualAttachment);
      }

      const created = await createEvidence(fd);
      onRecordCreated(created);

      setMemoText("");
      setFeelingText("");
      setCustomPlace("");
      setInvolvedParties("");
      setManualAttachment(null);
      setShowMoreOptions(false);
      setShowManualAccordion(false);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 4500);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "保存できませんでした。もう一度お試しください。");
    } finally {
      setSubmittingManual(false);
    }
  };

  const handleApplyPersonEdit = async () => {
    if (!editingPerson || !previewDraft) return;
    const cleanNextLabel = editAliasInput.trim() || editingPerson.alias_label;
    const oldLabel = editingPerson.alias_label;

    await updatePersonAlias(editingPerson.id, {
      alias_label: cleanNextLabel,
      role: editRoleInput,
    });

    const replaceAllStr = (src: string) =>
      oldLabel !== cleanNextLabel ? src.split(oldLabel).join(cleanNextLabel) : src;

    const updatedDetected = (previewDraft.detected_persons || []).map((dp) =>
      dp.id === editingPerson.id
        ? { ...dp, alias_label: cleanNextLabel, role: editRoleInput }
        : dp
    );

    setPreviewDraft({
      ...previewDraft,
      objective_fact: replaceAllStr(previewDraft.objective_fact),
      subjective_note: replaceAllStr(previewDraft.subjective_note),
      involved_parties: replaceAllStr(previewDraft.involved_parties),
      detected_persons: updatedDetected,
    });
    setEditingPerson(null);
    onAliasesChanged?.();
  };

  const chatPlaceholder =
    mode === "school"
      ? "今日あったことを、普段通りの呼び名でそのまま話したり書いてみてください（例：今日2時間目の休み時間に田中くんにトイレを覗かれて怖かった、保健室に行った）"
      : "今日あったことを、そのまま話したり書いてみてください（例：今朝の会議室で山田課長から机を叩かれて怒鳴られて動悸がした）";

  // Chronological oldest-first index (No.1, No.2...) matching EscalationReport 1-to-1
  const chronologicalNoMap = new Map<number, number>();
  records.forEach((r, idx) => {
    chronologicalNoMap.set(r.id, idx + 1);
  });

  const allDiaryRecords = [...records].reverse();
  const diaryRecords = selectedAliasFilter
    ? allDiaryRecords.filter(
        (r) =>
          r.objective_fact.includes(selectedAliasFilter) ||
          r.subjective_note.includes(selectedAliasFilter) ||
          r.involved_parties.includes(selectedAliasFilter)
      )
    : allDiaryRecords;

  // Collect aliases that actually appear in the timeline for quick 1-tap filter chips
  const activeTimelineAliases = Array.from(
    new Set(
      personAliases
        .map((a) => a.alias_label)
        .filter((lbl) =>
          records.some(
            (r) =>
              r.objective_fact.includes(lbl) ||
              r.subjective_note.includes(lbl) ||
              r.involved_parties.includes(lbl)
          )
        )
    )
  );

  // Real-time Teams-style live person detection while typing / speaking
  const combinedLiveInput = `${chatText}${interimSpeech}`;
  const liveDetectedPersons = detectLivePersonsInText(
    combinedLiveInput,
    personAliases,
    mode,
    liveOverrides
  );
  const mentionedAliasTags = personAliases.filter(
    (pa) =>
      (combinedLiveInput.includes(`@${pa.alias_label}`) ||
        combinedLiveInput.includes(`＠${pa.alias_label}`)) &&
      !liveDetectedPersons.some((lp) => lp.realName === pa.real_name)
  );
  const activeLivePerson =
    liveDetectedPersons.find((lp) => lp.realName === activeLiveRealName) || null;

  const normalizedMentionQuery = mentionQuery.trim().toLowerCase();
  const filteredMentionAliases = normalizedMentionQuery
    ? personAliases.filter(
        (pa) =>
          pa.alias_label.toLowerCase().includes(normalizedMentionQuery) ||
          pa.real_name.toLowerCase().includes(normalizedMentionQuery)
      )
    : personAliases;

  const fallbackQuickTags =
    mode === "workplace"
      ? [
          { label: "社員A", role: "target" as PersonRole },
          { label: "同僚B", role: "friend" as PersonRole },
          { label: "上司A", role: "teacher" as PersonRole },
        ]
      : [
          { label: "児童A", role: "target" as PersonRole },
          { label: "友人B", role: "friend" as PersonRole },
          { label: "担任A", role: "teacher" as PersonRole },
        ];

  return (
    <div className="max-w-2xl mx-auto space-y-8">
      {/* ===================================================================== */}
      {/* TOP MAIN UI: Gemini-Style Chat & Voice Input + AI Preview Card        */}
      {/* ===================================================================== */}
      <section className="bg-white rounded-3xl border border-[#DCE7E5] shadow-[0_6px_28px_rgba(42,111,104,0.06)] p-5 sm:p-7 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm sm:text-base font-bold text-[#2A6F68]">
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>話す・書くだけで、AIがやさしく整理します</span>
          </div>
        </div>

        {/* Rounded Chat Input Container */}
        <form onSubmit={handleStructureChat} className="space-y-3">
          <div className="rounded-3xl bg-[#F8FAF9] border border-[#D4E1DE] p-4 focus-within:bg-white focus-within:ring-2 focus-within:ring-[#2A6F68]/35 transition">
            <textarea
              ref={chatTextareaRef}
              rows={3}
              value={chatText}
              onChange={(e) => {
                const val = e.target.value;
                setChatText(val);
                syncAtMentionFromCursor(val, e.target.selectionStart);
              }}
              onClick={(e) =>
                syncAtMentionFromCursor(
                  e.currentTarget.value,
                  e.currentTarget.selectionStart
                )
              }
              onKeyUp={(e) => {
                if (e.key === "Escape") return;
                syncAtMentionFromCursor(
                  e.currentTarget.value,
                  e.currentTarget.selectionStart
                );
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape" && mentionPickerOpen) {
                  e.preventDefault();
                  setMentionPickerOpen(false);
                  setMentionTriggerRange(null);
                  return;
                }
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  e.preventDefault();
                  handleStructureChat();
                }
              }}
              data-testid="ai-chat-input"
              placeholder={chatPlaceholder}
              className="w-full bg-transparent text-base leading-relaxed text-[#334155] placeholder:text-slate-400 focus:outline-none resize-none"
            />

            {/* Live Interim Transcript while speaking */}
            {interimSpeech && (
              <div className="mt-1 text-sm text-[#2A6F68] italic">
                {interimSpeech}…
              </div>
            )}

            {/* =============================================================== */}
            {/* REAL-TIME PERSON PILLS (Pops up immediately while typing/voice) */}
            {/* =============================================================== */}
            {(liveDetectedPersons.length > 0 || mentionedAliasTags.length > 0) && (
              <div
                data-testid="live-person-pills"
                className="mt-2.5 pt-2.5 border-t border-[#E6EFED] space-y-2"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  {liveDetectedPersons.map((lp) => {
                    const roleMeta =
                      PERSON_ROLE_META[lp.role] || PERSON_ROLE_META.other;
                    const isSelected = activeLiveRealName === lp.realName;
                    return (
                      <button
                        key={lp.realName}
                        type="button"
                        data-testid={`live-pill-${lp.realName}`}
                        onClick={() =>
                          setActiveLiveRealName(isSelected ? null : lp.realName)
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border shadow-[0_1px_4px_rgba(42,111,104,0.06)] transition ${
                          lp.protect
                            ? roleMeta.pillClass
                            : "bg-white text-slate-600 border-slate-300 hover:bg-slate-50"
                        } ${isSelected ? "ring-2 ring-[#2A6F68]" : ""}`}
                      >
                        {lp.protect ? (
                          <>
                            <Lock className="w-3 h-3 shrink-0" />
                            <span>
                              {lp.displayMention} → @{lp.aliasLabel}
                            </span>
                            <span className="opacity-75 text-[10px]">
                              （{lp.isRegistered ? "登録済み" : "自動保護"}）
                            </span>
                          </>
                        ) : (
                          <>
                            <LockOpen className="w-3 h-3 shrink-0 text-slate-400" />
                            <span>{lp.displayMention}（そのままにする）</span>
                          </>
                        )}
                      </button>
                    );
                  })}

                  {mentionedAliasTags.map((pa) => {
                    const roleMeta =
                      PERSON_ROLE_META[pa.role] || PERSON_ROLE_META.other;
                    return (
                      <span
                        key={`mention-${pa.id}`}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold border ${roleMeta.pillClass}`}
                      >
                        <AtSign className="w-3 h-3 shrink-0" />
                        <span>{pa.alias_label}</span>
                        <span className="opacity-70 text-[10px]">
                          （{roleMeta.label}）
                        </span>
                      </span>
                    );
                  })}
                </div>

                {/* Inline Popover when clicking a real-time person pill */}
                {activeLivePerson && (
                  <div
                    data-testid="live-pill-editor"
                    className="rounded-2xl bg-white border border-[#CFE0DD] p-3 space-y-2.5 text-xs shadow-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[#334155]">
                        「{activeLivePerson.displayMention}」の保護設定
                      </span>
                      <div className="inline-flex rounded-full bg-[#F1F6F5] p-0.5 border border-[#DCE7E5]">
                        <button
                          type="button"
                          onClick={() =>
                            setLiveOverrides((prev) => ({
                              ...prev,
                              [activeLivePerson.realName]: {
                                ...prev[activeLivePerson.realName],
                                protect: true,
                              },
                            }))
                          }
                          className={`inline-flex items-center gap-1 px-3 py-1 rounded-full font-bold transition ${
                            activeLivePerson.protect
                              ? "bg-[#2A6F68] text-white shadow-xs"
                              : "text-slate-600 hover:text-[#2A6F68]"
                          }`}
                        >
                          <Lock className="w-3 h-3" />
                          <span>仮名で守る</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setLiveOverrides((prev) => ({
                              ...prev,
                              [activeLivePerson.realName]: {
                                ...prev[activeLivePerson.realName],
                                protect: false,
                              },
                            }))
                          }
                          className={`inline-flex items-center gap-1 px-3 py-1 rounded-full font-bold transition ${
                            !activeLivePerson.protect
                              ? "bg-slate-700 text-white shadow-xs"
                              : "text-slate-600 hover:text-slate-800"
                          }`}
                        >
                          <LockOpen className="w-3 h-3" />
                          <span>そのままにする</span>
                        </button>
                      </div>
                    </div>

                    {activeLivePerson.protect && (
                      <div className="pt-2 border-t border-[#EEF4F2] flex flex-wrap items-center gap-2">
                        <div className="inline-flex items-center gap-1 rounded-xl border border-[#CFE0DD] bg-[#FAF9F6] px-2.5 py-1">
                          <span className="text-slate-400 font-bold">@</span>
                          <input
                            type="text"
                            aria-label="リアルタイム仮名ラベル"
                            value={activeLivePerson.aliasLabel}
                            onChange={(e) =>
                              setLiveOverrides((prev) => ({
                                ...prev,
                                [activeLivePerson.realName]: {
                                  ...prev[activeLivePerson.realName],
                                  aliasLabel: e.target.value,
                                  customLabelEdited: true,
                                  protect: true,
                                },
                              }))
                            }
                            className="w-24 bg-transparent font-bold text-[#334155] focus:outline-none"
                          />
                        </div>

                        <div className="flex flex-wrap gap-1">
                          {(Object.keys(PERSON_ROLE_META) as PersonRole[]).map(
                            (rk) => (
                              <button
                                key={rk}
                                type="button"
                                onClick={() =>
                                  setLiveOverrides((prev) => ({
                                    ...prev,
                                    [activeLivePerson.realName]: {
                                      ...prev[activeLivePerson.realName],
                                      role: rk,
                                      protect: true,
                                    },
                                  }))
                                }
                                className={`px-2.5 py-1 rounded-full font-semibold transition ${
                                  activeLivePerson.role === rk
                                    ? "bg-[#2A6F68] text-white"
                                    : "bg-[#F2F6F5] text-slate-600 hover:bg-[#E4EEEC]"
                                }`}
                              >
                                {PERSON_ROLE_META[rk].label}
                              </button>
                            )
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => setActiveLiveRealName(null)}
                          className="ml-auto px-2.5 py-1 rounded-full text-slate-500 hover:bg-slate-100 font-medium"
                        >
                          閉じる
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* =============================================================== */}
            {/* @ MENTION / 「＋登場人物をえらぶ」 ONE-TAP PICKER               */}
            {/* =============================================================== */}
            {mentionPickerOpen && (
              <div
                data-testid="mention-picker-panel"
                className="mt-2.5 rounded-2xl bg-white border border-[#CFE0DD] p-3 space-y-2 shadow-sm"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[#2A6F68] flex items-center gap-1">
                    <AtSign className="w-3.5 h-3.5" />
                    <span>登場人物タグをワンタップで挿入</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setMentionPickerOpen(false);
                      setMentionTriggerRange(null);
                    }}
                    aria-label="登場人物リストをとじる"
                    className="p-0.5 text-slate-400 hover:text-slate-600 rounded-full"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {filteredMentionAliases.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {filteredMentionAliases.map((pa) => {
                      const roleMeta =
                        PERSON_ROLE_META[pa.role] || PERSON_ROLE_META.other;
                      return (
                        <button
                          key={pa.id}
                          type="button"
                          onClick={() => insertAliasMention(pa.alias_label)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition ${roleMeta.pillClass}`}
                        >
                          <span>@{pa.alias_label}</span>
                          <span className="opacity-75 text-[10px]">
                            （{pa.real_name}・{roleMeta.label}）
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-[11px] text-slate-500">
                      そのまま「〇〇くん」「〇〇先生」と書くだけで自動で仮名になります。先に仮名タグを入れることもできます：
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {fallbackQuickTags.map((qt) => {
                        const roleMeta = PERSON_ROLE_META[qt.role];
                        return (
                          <button
                            key={qt.label}
                            type="button"
                            onClick={() => insertAliasMention(qt.label)}
                            className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold border transition ${roleMeta.pillClass}`}
                          >
                            <span>@{qt.label}</span>
                            <span className="opacity-75 text-[10px]">
                              （{roleMeta.label}）
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Attached Photo Chip inside Chat Box */}
            {chatAttachment && (
              <div className="mt-2 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#EDF5F4] text-xs font-medium text-[#2A6F68]">
                <Camera className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate max-w-[200px]">{chatAttachment.name}</span>
                <button
                  type="button"
                  onClick={() => setChatAttachment(null)}
                  className="p-0.5 hover:bg-white/70 rounded-full"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Bottom Controls inside Chat Box: Mic + Photo + Person Picker + Send */}
            <div className="mt-3 pt-2.5 border-t border-[#E6EFED] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {/* Voice Input Microphone Button with Soft Ripple Animation */}
                <button
                  type="button"
                  onClick={toggleVoiceInput}
                  data-testid="speech-mic-btn"
                  aria-label={isListening ? "音声入力を止める" : "声で入力する"}
                  className={`relative inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-bold transition ${
                    isListening
                      ? "bg-[#2A6F68] text-white shadow-sm"
                      : "bg-white border border-[#CFE0DD] text-[#2A6F68] hover:bg-[#EDF5F4]"
                  }`}
                >
                  {isListening && (
                    <span className="absolute inset-0 rounded-full bg-[#2A6F68]/30 animate-ping pointer-events-none" />
                  )}
                  {isListening ? (
                    <>
                      <Square className="w-3.5 h-3.5 fill-current relative z-10" />
                      <span className="relative z-10">聞いています…</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-4 h-4" />
                      <span>声で話す</span>
                    </>
                  )}
                </button>

                {/* Optional Photo Attachment */}
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full bg-white border border-[#E2ECEA] hover:bg-[#F2F6F5] text-xs sm:text-sm font-medium text-slate-600 cursor-pointer transition">
                  <Camera className="w-4 h-4 text-[#2A6F68]" />
                  <span className="hidden sm:inline">写真を添える</span>
                  <input
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp,.pdf,.wav,.webm,.ogg"
                    onChange={(e) => setChatAttachment(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>

                {/* ＋登場人物をえらぶ (@Mention Helper Button) */}
                <button
                  type="button"
                  data-testid="open-mention-picker-btn"
                  onClick={() => {
                    setMentionTriggerRange(null);
                    setMentionQuery("");
                    setMentionPickerOpen((prev) => !prev);
                  }}
                  className={`inline-flex items-center gap-1 px-3.5 py-2.5 rounded-full border text-xs sm:text-sm font-medium transition ${
                    mentionPickerOpen
                      ? "bg-[#EDF5F4] border-[#2A6F68]/40 text-[#2A6F68] font-bold"
                      : "bg-white border-[#E2ECEA] hover:bg-[#F2F6F5] text-slate-600"
                  }`}
                >
                  <Plus className="w-3.5 h-3.5 text-[#2A6F68]" />
                  <span>登場人物をえらぶ</span>
                </button>
              </div>

              {/* Send / AI Organize Button */}
              <button
                type="submit"
                disabled={structuring}
                data-testid="ai-structure-btn"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#2A6F68] hover:bg-[#215B55] disabled:opacity-60 text-white text-sm font-bold shadow-sm transition"
              >
                <span>{structuring ? "整理しています…" : "AIで整理する"}</span>
                <ArrowUp className="w-4 h-4" />
              </button>
            </div>
          </div>
        </form>

        {/* Gentle Speech Helper Notice */}
        {speechNotice && (
          <p className="text-xs text-slate-500 bg-[#FAF9F6] rounded-2xl px-4 py-2.5">
            {speechNotice}
          </p>
        )}

        {/* ================================================================= */}
        {/* AI AUTO-ORGANIZED PREVIEW CARD -> ONE-TAP SAVE                    */}
        {/* ================================================================= */}
        {previewDraft && (
          <div
            data-testid="ai-preview-card"
            className="rounded-3xl bg-[#F4F9F8] border border-[#FCFCFA] ring-2 ring-[#2A6F68]/25 p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm sm:text-base font-bold text-[#2A6F68]">
                このように整理しました。これで記録をのこしますか？
              </p>
              <button
                type="button"
                onClick={() => setPreviewDraft(null)}
                aria-label="プレビューをとじる"
                className="p-1 text-slate-400 hover:text-slate-600 rounded-full"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Teams-Style Detected Person Pill Tags (Auto-Pseudonymized) */}
            {previewDraft.detected_persons && previewDraft.detected_persons.length > 0 && (
              <div
                data-testid="detected-person-pills"
                className="rounded-2xl bg-white/90 border border-[#D8E7E4] p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                  <span className="font-bold text-[#2A6F68] flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5" />
                    お名前を自動で仮名タグに変えました（タップで役割・呼び名を変更）
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {previewDraft.detected_persons.map((dp) => {
                    const roleMeta =
                      PERSON_ROLE_META[dp.role] || PERSON_ROLE_META.other;
                    const isSelected = editingPerson?.id === dp.id;
                    return (
                      <button
                        key={dp.id}
                        type="button"
                        onClick={() => {
                          if (isSelected) {
                            setEditingPerson(null);
                          } else {
                            setEditingPerson(dp);
                            setEditAliasInput(dp.alias_label);
                            setEditRoleInput(dp.role);
                          }
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition ${
                          roleMeta.pillClass
                        } ${isSelected ? "ring-2 ring-[#2A6F68]" : ""}`}
                      >
                        <span>@{dp.alias_label}</span>
                        <span className="opacity-70 text-[10px]">
                          ({roleMeta.label})
                        </span>
                      </button>
                    );
                  })}
                </div>

                {editingPerson && (
                  <div className="pt-2 border-t border-[#EEF3F2] flex flex-wrap items-center gap-2 text-xs">
                    <input
                      type="text"
                      value={editAliasInput}
                      onChange={(e) => setEditAliasInput(e.target.value)}
                      aria-label="仮名ラベル変更"
                      className="w-28 rounded-xl border border-[#CFE0DD] bg-[#FAF9F6] px-2.5 py-1.5 font-bold text-[#334155]"
                    />
                    <div className="flex flex-wrap gap-1">
                      {(Object.keys(PERSON_ROLE_META) as PersonRole[]).map((rk) => (
                        <button
                          key={rk}
                          type="button"
                          onClick={() => setEditRoleInput(rk)}
                          className={`px-2.5 py-1 rounded-full font-semibold ${
                            editRoleInput === rk
                              ? "bg-[#2A6F68] text-white"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {PERSON_ROLE_META[rk].label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={handleApplyPersonEdit}
                      className="ml-auto px-3 py-1.5 rounded-xl bg-[#2A6F68] text-white font-bold"
                    >
                      変更を反映
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Editable Date/Time & Place */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  日時（タップで直せます）
                </label>
                <input
                  type="datetime-local"
                  value={previewDraft.occurred_at}
                  onChange={(e) =>
                    setPreviewDraft({ ...previewDraft, occurred_at: e.target.value })
                  }
                  className="w-full rounded-2xl border border-[#CFE0DD] bg-white px-3.5 py-2 text-sm text-[#334155]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  場所
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {dict.locationTags.map((loc) => (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => setPreviewDraft({ ...previewDraft, location: loc })}
                      className={`px-3 py-1 rounded-full text-xs font-semibold transition ${
                        previewDraft.location === loc
                          ? "bg-[#2A6F68] text-white"
                          : "bg-white border border-[#DCE6E4] text-[#334155]"
                      }`}
                    >
                      {loc}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Editable Objective Fact */}
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                あったこと（レポートに使える客観メモ）
              </label>
              <textarea
                rows={3}
                value={previewDraft.objective_fact}
                onChange={(e) =>
                  setPreviewDraft({ ...previewDraft, objective_fact: e.target.value })
                }
                data-testid="ai-preview-fact"
                className="w-full rounded-2xl border border-[#CFE0DD] bg-white p-3 text-sm leading-relaxed text-[#334155]"
              />
            </div>

            {/* Editable Feelings / Health */}
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                気持ち・体調メモ
              </label>
              <textarea
                rows={2}
                value={previewDraft.subjective_note}
                onChange={(e) =>
                  setPreviewDraft({ ...previewDraft, subjective_note: e.target.value })
                }
                data-testid="ai-preview-feeling"
                placeholder="（気持ちや体調のメモがあればここに入ります）"
                className="w-full rounded-2xl border border-[#CFE0DD] bg-white p-3 text-sm leading-relaxed text-[#334155]"
              />
            </div>

            {/* Editable Attendance Status */}
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1.5">
                登校・出勤のようす
              </label>
              <div className="flex flex-wrap gap-2">
                {dict.friendlyAttendance.map((att) => (
                  <button
                    key={att.value}
                    type="button"
                    onClick={() =>
                      setPreviewDraft({
                        ...previewDraft,
                        attendance_status: att.value as AIStructuredDraft["attendance_status"],
                      })
                    }
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition ${
                      previewDraft.attendance_status === att.value
                        ? "bg-[#2A6F68] text-white"
                        : "bg-white border border-[#DCE6E4] text-slate-600"
                    }`}
                  >
                    {att.label}
                  </button>
                ))}
              </div>
            </div>

            {/* One-Tap Save Button */}
            <div className="pt-1 space-y-2">
              <button
                type="button"
                disabled={savingPreview}
                onClick={handleSaveStructuredPreview}
                data-testid="ai-confirm-save-btn"
                className="w-full py-4 px-6 rounded-2xl bg-[#2A6F68] hover:bg-[#215B55] disabled:opacity-60 text-white text-base font-bold shadow-sm transition"
              >
                {savingPreview ? "保存しています…" : "この内容で記録をのこす"}
              </button>
            </div>
          </div>
        )}

        <p className="text-center text-xs text-slate-500 flex items-center justify-center gap-1.5">
          <Lock className="w-3.5 h-3.5 text-[#2A6F68]" />
          記録は自動で守られています（外に公開されることはありません）
        </p>

        {errorMsg && (
          <div className="rounded-2xl bg-[#FDF2F0] px-4 py-3 text-sm text-[#9E473B] text-center">
            {errorMsg}
          </div>
        )}

        {savedNotice && (
          <div
            data-testid="saved-reassurance-banner"
            className="rounded-2xl bg-[#EDF5F4] px-4 py-3 text-sm font-bold text-[#2A6F68] flex items-center justify-center gap-2"
          >
            <Check className="w-4 h-4" />
            記録を大切に保存しました。
          </div>
        )}

        {/* ================================================================= */}
        {/* ACCORDION: Manual Item-by-Item Form (自分で項目ごとに書く ▾)       */}
        {/* ================================================================= */}
        <div className="pt-2 border-t border-[#EEF3F2]">
          <button
            type="button"
            onClick={() => setShowManualAccordion((v) => !v)}
            data-testid="manual-form-accordion-btn"
            className="w-full flex items-center justify-between text-xs sm:text-sm font-semibold text-slate-500 hover:text-[#2A6F68] py-1"
          >
            <span>自分で項目ごとに書く</span>
            {showManualAccordion ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>

          {showManualAccordion && (
            <form onSubmit={handleManualSubmit} className="mt-5 space-y-5 pt-2">
              {/* 1. いつ？ */}
              <div className="space-y-2">
                <label className="block text-sm font-bold text-[#334155]">
                  1. いつありましたか？
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={selectToday}
                    className={`px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition ${
                      whenChoice === "today"
                        ? "bg-[#2A6F68] text-white"
                        : "bg-[#F2F6F5] text-[#334155] hover:bg-[#E5EEEC]"
                    }`}
                  >
                    今日
                  </button>
                  <button
                    type="button"
                    onClick={selectYesterday}
                    className={`px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition ${
                      whenChoice === "yesterday"
                        ? "bg-[#2A6F68] text-white"
                        : "bg-[#F2F6F5] text-[#334155] hover:bg-[#E5EEEC]"
                    }`}
                  >
                    きのう
                  </button>
                  <button
                    type="button"
                    onClick={() => setWhenChoice("custom")}
                    className={`px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition ${
                      whenChoice === "custom"
                        ? "bg-[#2A6F68] text-white"
                        : "bg-[#F2F6F5] text-[#334155] hover:bg-[#E5EEEC]"
                    }`}
                  >
                    日時をえらぶ
                  </button>
                </div>

                {whenChoice === "custom" && (
                  <input
                    type="datetime-local"
                    value={occurredAt}
                    onChange={(e) => setOccurredAt(e.target.value)}
                    className="w-full sm:w-auto rounded-2xl border border-[#D4DFDC] bg-[#FAF9F6] px-4 py-2 text-sm text-[#334155]"
                  />
                )}
              </div>

              {/* 2. どこで？ */}
              <div className="space-y-2">
                <label className="block text-sm font-bold text-[#334155]">
                  2. どこでありましたか？
                </label>
                <div className="flex flex-wrap gap-2">
                  {dict.locationTags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setSelectedPlace(tag)}
                      className={`px-3.5 py-2 rounded-full text-xs sm:text-sm font-semibold transition ${
                        selectedPlace === tag
                          ? "bg-[#2A6F68] text-white"
                          : "bg-[#F2F6F5] text-[#334155] hover:bg-[#E5EEEC]"
                      }`}
                    >
                      {tag}
                    </button>
                  ))}
                </div>

                {selectedPlace === "その他" && (
                  <input
                    type="text"
                    value={customPlace}
                    onChange={(e) => setCustomPlace(e.target.value)}
                    placeholder="場所をメモ（例：音楽室、公園、昇降口など）"
                    className="w-full rounded-2xl border border-[#D4DFDC] bg-[#FAF9F6] px-4 py-2 text-sm text-[#334155]"
                  />
                )}
              </div>

              {/* 3. なにがあった？ */}
              <div className="space-y-2">
                <label className="block text-sm font-bold text-[#334155]">
                  3. なにがありましたか？
                </label>
                <textarea
                  rows={3}
                  value={memoText}
                  onChange={(e) => setMemoText(e.target.value)}
                  data-testid="simple-memo-input"
                  placeholder={dict.memoPlaceholder}
                  className="w-full rounded-2xl border border-[#D4DFDC] bg-[#FCFBF9] p-3.5 text-sm leading-relaxed text-[#334155]"
                />

                <div>
                  <button
                    type="button"
                    onClick={() => setShowMoreOptions((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#2A6F68] hover:underline py-1"
                  >
                    {showMoreOptions ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                    気持ち・体調や、お休みのようすも書き添える（任意）
                  </button>

                  {showMoreOptions && (
                    <div className="mt-2 rounded-2xl bg-[#F8FAF9] border border-[#E4ECEA] p-4 space-y-3">
                      <textarea
                        rows={2}
                        value={feelingText}
                        onChange={(e) => setFeelingText(e.target.value)}
                        placeholder={dict.feelingPlaceholder}
                        className="w-full rounded-xl border border-[#D4DFDC] bg-white p-2.5 text-xs sm:text-sm text-[#334155]"
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <select
                          value={attendanceStatus}
                          onChange={(e) => setAttendanceStatus(e.target.value)}
                          className="w-full rounded-xl border border-[#D4DFDC] bg-white px-3 py-2 text-xs sm:text-sm text-[#334155]"
                        >
                          {dict.friendlyAttendance.map((a) => (
                            <option key={a.value} value={a.value}>
                              {a.label}
                            </option>
                          ))}
                        </select>
                        <select
                          value={reporterRole}
                          onChange={(e) => setReporterRole(e.target.value)}
                          className="w-full rounded-xl border border-[#D4DFDC] bg-white px-3 py-2 text-xs sm:text-sm text-[#334155]"
                        >
                          {dict.friendlyRoles.map((r) => (
                            <option key={r.value} value={r.value}>
                              {r.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <input
                        type="text"
                        value={involvedParties}
                        onChange={(e) => setInvolvedParties(e.target.value)}
                        placeholder="相手のイニシャル（任意：例 Aさん）"
                        className="w-full rounded-xl border border-[#D4DFDC] bg-white px-3 py-2 text-xs sm:text-sm text-[#334155]"
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* 4. 写真添付 */}
              <div>
                {!manualAttachment ? (
                  <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[#F2F6F5] hover:bg-[#E5EEEC] text-xs sm:text-sm font-semibold text-[#334155] cursor-pointer transition">
                    <Camera className="w-4 h-4 text-[#2A6F68]" />
                    <span>{dict.photoButtonLabel}</span>
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp,.pdf,.wav,.webm,.ogg"
                      onChange={(e) => setManualAttachment(e.target.files?.[0] || null)}
                      className="hidden"
                    />
                  </label>
                ) : (
                  <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-[#EDF5F4] text-xs text-[#2A6F68] font-medium">
                    <Camera className="w-4 h-4 shrink-0" />
                    <span className="truncate max-w-[220px]">{manualAttachment.name}</span>
                    <button
                      type="button"
                      onClick={() => setManualAttachment(null)}
                      className="p-0.5 rounded-full hover:bg-white/70"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={submittingManual}
                data-testid="vault-submit-btn"
                className="w-full py-3.5 px-6 rounded-2xl bg-[#2A6F68] hover:bg-[#215B55] disabled:opacity-60 text-white text-sm sm:text-base font-bold transition"
              >
                {submittingManual ? "保存しています…" : "この内容で記録をのこす"}
              </button>
            </form>
          )}
        </div>
      </section>

      {/* ===================================================================== */}
      {/* DIARY / TIMELINE                                                      */}
      {/* ===================================================================== */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <h2 className="text-base font-bold text-[#334155]">
            これまでの記録（{diaryRecords.length}件）
          </h2>
          <span className="text-xs text-slate-400 flex items-center gap-1">
            <Lock className="w-3 h-3 text-[#2A6F68]" />
            本名は自動で仮名保護済み
          </span>
        </div>

        {/* Teams-Style Quick Person Filter Bar */}
        {(activeTimelineAliases.length > 0 || selectedAliasFilter) && (
          <div className="flex flex-wrap items-center gap-1.5 px-1">
            <span className="text-xs text-slate-400 inline-flex items-center gap-1 mr-1">
              <Filter className="w-3 h-3" />
              人物で絞り込み:
            </span>
            {activeTimelineAliases.map((lbl) => {
              const pa = personAliases.find((p) => p.alias_label === lbl);
              const style =
                PERSON_ROLE_META[pa?.role || "other"]?.pillClass ||
                PERSON_ROLE_META.other.pillClass;
              const active = selectedAliasFilter === lbl;
              return (
                <button
                  key={lbl}
                  type="button"
                  onClick={() =>
                    setSelectedAliasFilter((curr) => (curr === lbl ? null : lbl))
                  }
                  className={`px-3 py-1 rounded-full text-xs font-bold border transition ${style} ${
                    active ? "ring-2 ring-[#2A6F68]" : ""
                  }`}
                >
                  @{lbl}
                </button>
              );
            })}
            {selectedAliasFilter && (
              <button
                type="button"
                onClick={() => setSelectedAliasFilter(null)}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-slate-200/80 hover:bg-slate-300/80 text-xs font-semibold text-[#334155]"
              >
                <X className="w-3 h-3" />
                すべて表示にもどす
              </button>
            )}
          </div>
        )}

        {records.length === 0 ? (
          <div
            data-testid="empty-timeline-guide"
            className="rounded-3xl bg-white border border-dashed border-[#CFE0DD] p-8 sm:p-10 text-center space-y-4 shadow-[0_2px_12px_rgba(15,23,42,0.02)]"
          >
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-md mx-auto">
              まだ記録はありません。上の欄から、今日あったことをそのまま話したり書いたりしてみてください
            </p>
            {onOpenSampleGuide && (
              <div>
                <button
                  type="button"
                  onClick={onOpenSampleGuide}
                  data-testid="empty-open-sample-btn"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#EDF5F4] hover:bg-[#DFECEA] border border-[#CFE3E0] text-[#2A6F68] text-xs sm:text-sm font-bold transition"
                >
                  <BookOpen className="w-4 h-4 shrink-0" />
                  <span>📖 書き方のサンプルを見る</span>
                </button>
              </div>
            )}
          </div>
        ) : (
        <div className="space-y-4">
          {diaryRecords.map((rec) => {
            const roleItem = dict.friendlyRoles.find((r) => r.value === rec.reporter_role);
            const attItem = dict.friendlyAttendance.find((a) => a.value === rec.attendance_status);
            const recordNo = chronologicalNoMap.get(rec.id) ?? rec.sequence_no;
            const isHighlighted = highlightedRecordId === rec.id;

            return (
              <article
                key={rec.id}
                id={`record-card-${rec.id}`}
                data-testid={`diary-card-${recordNo}`}
                className={`rounded-3xl border p-5 sm:p-6 space-y-3.5 transition-all duration-500 ${
                  isHighlighted
                    ? "bg-[#F4FAF8] border-[#2A6F68]/50 ring-2 ring-[#2A6F68] shadow-[0_8px_28px_rgba(42,111,104,0.14)]"
                    : "bg-white border-[#EAEFED] shadow-[0_2px_12px_rgba(15,23,42,0.02)]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      data-testid={`record-no-badge-${recordNo}`}
                      className="px-2 py-0.5 rounded-md bg-[#F2F6F5] border border-[#DCE7E5] font-mono text-[11px] font-bold text-[#2A6F68]"
                    >
                      No.{recordNo}
                    </span>
                    <span className="text-sm font-bold text-[#334155]">
                      {formatFriendlyDate(rec.occurred_at)}
                    </span>
                    <span className="px-3 py-0.5 rounded-full text-xs font-semibold bg-[#EDF5F4] text-[#2A6F68]">
                      {rec.location}
                    </span>

                    {rec.record_type === "第三者証言（目撃フォロー）" ? (
                      <span
                        data-testid="badge-third-party-witness"
                        className="inline-flex items-center gap-1 px-3 py-0.5 rounded-full text-xs font-bold bg-[#EBF6F2] text-[#226658] border border-[#CBE6DC]"
                      >
                        <HeartHandshake className="w-3 h-3" />
                        第三者証言
                      </span>
                    ) : rec.record_type === "友人保護者からの引き継ぎ証言" ? (
                      <span
                        data-testid="badge-handoff-baton"
                        className="inline-flex items-center gap-1 px-3 py-0.5 rounded-full text-xs font-bold bg-[#FEF7EA] text-[#9A6700] border border-[#F3DEC0]"
                      >
                        <Gift className="w-3 h-3" />
                        保護者からのバトン
                      </span>
                    ) : (
                      roleItem && (
                        <span className="px-2.5 py-0.5 rounded-full text-xs bg-slate-100 text-slate-600">
                          {roleItem.label}
                        </span>
                      )
                    )}
                  </div>

                  {attItem && rec.attendance_status !== "normal" && (
                    <span
                      className={`px-3 py-0.5 rounded-full text-xs font-semibold ${attItem.gentleBadge}`}
                    >
                      {attItem.label}
                    </span>
                  )}
                </div>

                <p className="text-[15px] leading-7 text-[#334155] whitespace-pre-wrap">
                  <PersonPillText
                    text={rec.objective_fact}
                    aliases={personAliases}
                    onSelectAlias={(lbl) => setSelectedAliasFilter(lbl)}
                  />
                </p>

                {rec.subjective_note && (
                  <div className="rounded-2xl bg-[#FAF8F4] px-4 py-3 text-sm text-slate-600 leading-relaxed">
                    <span className="font-semibold text-slate-700">気持ち・ようす：</span>
                    <PersonPillText
                      text={rec.subjective_note}
                      aliases={personAliases}
                      onSelectAlias={(lbl) => setSelectedAliasFilter(lbl)}
                    />
                  </div>
                )}

                <ProtectedAttachment
                  storedName={rec.attachment_stored_name}
                  mime={rec.attachment_mime}
                />

                {/* Subtle Pattern B Quick Handoff Action per Card */}
                <div className="pt-1 border-t border-[#F4F7F6] flex flex-col gap-2">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        if (batonTargetId === rec.id) {
                          setBatonTargetId(null);
                          setIssuedBatonUrl(null);
                        } else {
                          setBatonTargetId(rec.id);
                          setIssuedBatonUrl(null);
                          setBatonCopied(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-[#2A6F68] transition"
                    >
                      <Gift className="w-3.5 h-3.5" />
                      <span>この目撃メモを当事者のご家族へそっと渡す</span>
                    </button>
                  </div>

                  {batonTargetId === rec.id && (
                    <div className="rounded-2xl bg-[#F8FAF9] border border-[#E2ECEA] p-3.5 space-y-2.5 text-xs">
                      {!issuedBatonUrl ? (
                        <>
                          <input
                            type="text"
                            value={batonMessage}
                            onChange={(e) => setBatonMessage(e.target.value)}
                            placeholder="添えるひとこと（任意）"
                            className="w-full rounded-xl border border-[#D4DFDC] bg-white px-3 py-2 text-xs text-[#334155]"
                          />
                          <button
                            type="button"
                            disabled={issuingBaton}
                            onClick={() => handleIssueQuickBaton(rec.id)}
                            className="px-4 py-2 rounded-xl bg-[#2A6F68] hover:bg-[#215B55] text-white font-bold transition"
                          >
                            {issuingBaton ? "作成中…" : "1回限りのバトンリンクをつくる"}
                          </button>
                        </>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[#2A6F68] font-semibold truncate max-w-[260px]">
                            {issuedBatonUrl}
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(issuedBatonUrl);
                                setBatonCopied(true);
                              } catch {
                                // ignore
                              }
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-[#CFE0DD] font-bold text-[#2A6F68]"
                          >
                            {batonCopied ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                コピーしました
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                リンクをコピー
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
        )}
      </section>
    </div>
  );
}
