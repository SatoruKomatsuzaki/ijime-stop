export type DomainMode = "school" | "workplace";

export interface DomainDictionary {
  mode: DomainMode;
  modeName: string;
  orgShortName: string;
  locationTags: string[];
  friendlyRoles: { value: string; label: string }[];
  friendlyAttendance: { value: string; label: string; gentleBadge: string }[];
  memoPlaceholder: string;
  feelingPlaceholder: string;
  photoButtonLabel: string;
  consultedQuestion: string;
  consultRecipientPlaceholder: string;
  reportButtonTitle: string;
  reportButtonSub: string;
  // Formal fields used ONLY inside the Official A4 Report Sheet
  legalFrameworkSummary: string;
  reportAddressee: string;
  reportDocumentTitle: string;
  reporterRoles: { value: string; label: string; badgeColor: string }[];
  attendanceOptions: { value: string; label: string; alertColor: string }[];
}

export const DOMAIN_CONFIG: Record<DomainMode, DomainDictionary> = {
  school: {
    mode: "school",
    modeName: "学校モード",
    orgShortName: "学校",
    locationTags: [
      "教室",
      "トイレ",
      "廊下",
      "保健室",
      "体育館",
      "下駄箱",
      "登下校",
      "その他",
    ],
    friendlyRoles: [
      { value: "guardian", label: "家族のメモ" },
      { value: "victim", label: "本人のメモ" },
      { value: "witness_peer", label: "お友達・目撃" },
      { value: "staff_witness", label: "先生の確認" },
    ],
    friendlyAttendance: [
      { value: "normal", label: "ふつうに登校", gentleBadge: "bg-slate-100 text-slate-600" },
      { value: "separate_room", label: "保健室・別室", gentleBadge: "bg-[#FEF7EA] text-[#9A6700]" },
      { value: "absent", label: "学校をお休み", gentleBadge: "bg-[#FDF2F0] text-[#9E473B]" },
    ],
    memoPlaceholder:
      "例：2時間目の休み時間、トイレのドアを上から覗かれて「出てこいよ」と言われた。（短くても、箇条書きでも大丈夫です）",
    feelingPlaceholder:
      "例：怖がって涙が出た、朝お腹が痛くなった、など",
    photoButtonLabel: "連絡帳や手書きメモの写真を貼る",
    consultedQuestion: "学校へ相談してから",
    consultRecipientPlaceholder: "例：担任の〇〇先生、学年主任の先生",
    reportButtonTitle: "先生や専門窓口に渡せるA4シートをつくる",
    reportButtonSub: "担任・校長先生に角を立てずに渡せる『やさしい相談シート』と、教育委員会・弁護士向けの『公式レポート』をワンタップで選べます",
    legalFrameworkSummary:
      "いじめ防止対策推進法 第4条（いじめの禁止）・第22条（学校いじめ対策組織）・第23条（通報義務・抱え込み禁止）・第28条（重大事態の調査義務）",
    reportAddressee: "学校長・教頭 殿 ／ 教育委員会 学校指導課 御中",
    reportDocumentTitle: "いじめ事案に関する時系列事実経過および学校対応履歴報告書（法第23条・第28条関連証跡）",
    reporterRoles: [
      { value: "victim", label: "被害当事者（本人の記録）", badgeColor: "bg-sky-100 text-sky-900 border-sky-300" },
      { value: "witness_peer", label: "友達・目撃者のサポート証言", badgeColor: "bg-emerald-100 text-emerald-900 border-emerald-300" },
      { value: "guardian", label: "保護者の聞き取り・連絡帳記録", badgeColor: "bg-indigo-100 text-indigo-900 border-indigo-300" },
      { value: "staff_witness", label: "教員・養護教諭の目撃記録", badgeColor: "bg-purple-100 text-purple-900 border-purple-300" },
    ],
    attendanceOptions: [
      { value: "normal", label: "通常登校", alertColor: "bg-slate-100 text-slate-700 border-slate-300" },
      { value: "separate_room", label: "保健室登校・別室登校", alertColor: "bg-amber-100 text-amber-900 border-amber-300" },
      { value: "absent", label: "欠席（登校困難・心身不調）", alertColor: "bg-rose-100 text-rose-900 border-rose-300" },
    ],
  },
  workplace: {
    mode: "workplace",
    modeName: "職場モード",
    orgShortName: "職場・窓口",
    locationTags: [
      "オフィス",
      "会議室",
      "休憩室",
      "チャット・メール",
      "オンライン会議",
      "移動・外出先",
      "その他",
    ],
    friendlyRoles: [
      { value: "victim", label: "本人のメモ" },
      { value: "witness_peer", label: "同僚の目撃" },
      { value: "guardian", label: "家族のメモ" },
      { value: "staff_witness", label: "産業医・上司" },
    ],
    friendlyAttendance: [
      { value: "normal", label: "ふつうに出勤", gentleBadge: "bg-slate-100 text-slate-600" },
      { value: "separate_room", label: "在宅・別フロア", gentleBadge: "bg-[#FEF7EA] text-[#9A6700]" },
      { value: "absent", label: "お休み・休職", gentleBadge: "bg-[#FDF2F0] text-[#9E473B]" },
    ],
    memoPlaceholder:
      "例：朝の会議で課長から机を叩かれ「辞表を書いてこい」とみんなの前で言われた。（短くても大丈夫です）",
    feelingPlaceholder:
      "例：動悸がして眠れなかった、出勤前に吐き気がした、など",
    photoButtonLabel: "メモやチャット画面の写真を貼る",
    consultedQuestion: "職場の窓口へ相談してから",
    consultRecipientPlaceholder: "例：人事の相談窓口、〇〇部長",
    reportButtonTitle: "社内窓口や専門機関に渡せるA4シートをつくる",
    reportButtonSub: "社内の相談窓口に穏やかに渡せる『やさしい相談シート』と、労働局・弁護士向けの『公式レポート』をワンタップで選べます",
    legalFrameworkSummary:
      "労働施策総合推進法 第30条の2（パワハラ雇用管理措置義務・不利益取扱い禁止）・男女雇用機会均等法 第11条・労働契約法 第5条（安全配慮義務）",
    reportAddressee: "人事労務統括責任者・コンプライアンス委員長 殿 ／ 労働基準監督署・労働局 御中",
    reportDocumentTitle: "ハラスメント事案に関する時系列事実経過および雇用管理措置要請報告書（安全配慮義務関連証跡）",
    reporterRoles: [
      { value: "victim", label: "被害当事者（本人の記録）", badgeColor: "bg-sky-100 text-sky-900 border-sky-300" },
      { value: "witness_peer", label: "同僚・目撃者のサポート証言", badgeColor: "bg-emerald-100 text-emerald-900 border-emerald-300" },
      { value: "guardian", label: "家族・支援者の記録", badgeColor: "bg-indigo-100 text-indigo-900 border-indigo-300" },
      { value: "staff_witness", label: "管理職・産業医の確認記録", badgeColor: "bg-purple-100 text-purple-900 border-purple-300" },
    ],
    attendanceOptions: [
      { value: "normal", label: "通常勤務", alertColor: "bg-slate-100 text-slate-700 border-slate-300" },
      { value: "separate_room", label: "在宅退避・時短・別フロア退避", alertColor: "bg-amber-100 text-amber-900 border-amber-300" },
      { value: "absent", label: "休職・欠勤（心療内科受診等）", alertColor: "bg-rose-100 text-rose-900 border-rose-300" },
    ],
  },
};

export const RESPONSE_STATUS_META: Record<
  string,
  { label: string; friendlyLabel: string; isUnresolved: boolean }
> = {
  unaddressed: {
    label: "未対応（放置）",
    friendlyLabel: "まだ対応なし",
    isUnresolved: true,
  },
  monitoring: {
    label: "様子見・経過観察のみ",
    friendlyLabel: "「様子を見ましょう」のみ",
    isUnresolved: true,
  },
  guided: {
    label: "当事者ヒアリング・指導実施",
    friendlyLabel: "先生・窓口が聞き取り中",
    isUnresolved: false,
  },
  escalated: {
    label: "管理職・対策組織エスカレーション済",
    friendlyLabel: "校長・上の窓口へ共有済",
    isUnresolved: false,
  },
  resolved: {
    label: "安全確保・改善確認済",
    friendlyLabel: "安心できる対応を確認済",
    isUnresolved: false,
  },
};
