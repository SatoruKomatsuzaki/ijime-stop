export type DomainMode = "school" | "workplace";

export interface DomainDictionary {
  mode: DomainMode;
  badgeLabel: string;
  shortTitle: string;
  subtitle: string;
  victimLabel: string;
  peerLabel: string;
  staffLabel: string;
  guardianLabel: string;
  orgUnitName: string;
  escalationTargets: string;
  locationPresets: string[];
  reporterRoles: { value: string; label: string; badgeColor: string }[];
  attendanceOptions: { value: string; label: string; alertColor: string }[];
  orgRecipientPlaceholder: string;
  attachmentHint: string;
  legalFrameworkSummary: string;
  reportAddressee: string;
  reportDocumentTitle: string;
  safeIndexTitle: string;
  safeIndexSubtitle: string;
}

export const DOMAIN_CONFIG: Record<DomainMode, DomainDictionary> = {
  school: {
    mode: "school",
    badgeLabel: "School いじめモード（学校・GIGA端末・保護者）",
    shortTitle: "学校・児童生徒保護モード",
    subtitle: "GIGAスクールiPad・帰宅後の保護者聞き取り・友人の目撃証言を改ざん不能な客観証拠へ",
    victimLabel: "被害児童・生徒本人",
    peerLabel: "友達・クラスメイトの目撃証言",
    staffLabel: "教職員・養護教諭の目撃記録",
    guardianLabel: "保護者・家族の聞き取り記録",
    orgUnitName: "学校（担任・学年主任・管理職）",
    escalationTargets: "校長・教頭・学校いじめ対策組織・市区町村教育委員会・法務局（子どもの人権110番）",
    locationPresets: [
      "教室",
      "女子トイレ・男子トイレ",
      "廊下・ロッカー前",
      "保健室・相談室",
      "体育館・更衣室",
      "昇降口・下駄箱",
      "特別教室・図書室",
      "通学路・校門前",
    ],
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
    orgRecipientPlaceholder: "例：3年2組 担任 T教諭 / 学年主任 / 教頭先生",
    attachmentHint: "連絡帳の写真、手書きメモ、破られたプリント・持ち物の写真、LINE/SNSスクショ等（PNG/JPG/WEBP/PDF/WAV）",
    legalFrameworkSummary:
      "いじめ防止対策推進法 第4条（いじめの禁止）・第22条（学校いじめ対策組織）・第23条（通報義務・抱え込み禁止）・第28条（重大事態の調査義務）",
    reportAddressee: "学校長・教頭 殿 ／ 教育委員会 学校指導課 御中",
    reportDocumentTitle: "いじめ事案に関する時系列事実経過および学校対応履歴報告書（法第23条・第28条関連証跡）",
    safeIndexTitle: "Safe Campus 認証インデックス（48時間初期対応・透明性評価）",
    safeIndexSubtitle: "いじめ発生件数の少なさ（隠蔽の誘因）ではなく、「報告から48時間以内の組織的初期対応と情報透明性」をポジティブ評価",
  },
  workplace: {
    mode: "workplace",
    badgeLabel: "Workplace ハラスメントモード（職場・労務・安全配慮）",
    shortTitle: "職場パワハラ・セクハラ保護モード",
    subtitle: "密室面談・暴言叱責・業務外し・人事窓口の不作為をSHA-256証跡化し安全配慮義務を問う",
    victimLabel: "被害従業員・相談者本人",
    peerLabel: "同僚・部下・目撃者の証言",
    staffLabel: "管理職・産業医・保健師の確認記録",
    guardianLabel: "家族・支援者の聞き取り記録",
    orgUnitName: "企業（直属上長・人事労務・コンプライアンス窓口）",
    escalationTargets: "人事統括責任者・監査役・都道府県労働局（総合労働相談コーナー）・労働基準監督署・代理人弁護士",
    locationPresets: [
      "執務室・オープンスペース",
      "会議室・1on1面談ブース",
      "給湯室・休憩室・倉庫",
      "社内チャット（Slack/Teams）・メール",
      "Web会議（Zoom/Meet）",
      "営業車内・出張先・会食席",
    ],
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
    orgRecipientPlaceholder: "例：人事労務部 コンプライアンス相談窓口 / 部門長",
    attachmentHint: "業務チャット・メールのスクショ、手書き業務メモ、医師診断書控え、叱責音声等（PNG/JPG/WEBP/PDF/WAV）",
    legalFrameworkSummary:
      "労働施策総合推進法 第30条の2（パワハラ雇用管理措置義務・不利益取扱い禁止）・男女雇用機会均等法 第11条・労働契約法 第5条（安全配慮義務）",
    reportAddressee: "人事労務統括責任者・コンプライアンス委員長 殿 ／ 労働基準監督署・労働局 御中",
    reportDocumentTitle: "ハラスメント事案に関する時系列事実経過および雇用管理措置要請報告書（安全配慮義務関連証跡）",
    safeIndexTitle: "Safe Workplace 認証インデックス（48時間初期対応・ガバナンス評価）",
    safeIndexSubtitle: "相談から48時間以内の独立調査開始・即時ライン分離・報復人事ゼロを実証するホワイト組織を可視化",
  },
};

export const RESPONSE_STATUS_META: Record<
  string,
  { label: string; colorClass: string; isUnresolved: boolean }
> = {
  unaddressed: {
    label: "未対応（放置）",
    colorClass: "bg-rose-100 text-rose-900 border-rose-300",
    isUnresolved: true,
  },
  monitoring: {
    label: "様子見・経過観察のみ",
    colorClass: "bg-amber-100 text-amber-900 border-amber-300",
    isUnresolved: true,
  },
  guided: {
    label: "当事者ヒアリング・指導実施",
    colorClass: "bg-sky-100 text-sky-900 border-sky-300",
    isUnresolved: false,
  },
  escalated: {
    label: "管理職・対策組織エスカレーション済",
    colorClass: "bg-indigo-100 text-indigo-900 border-indigo-300",
    isUnresolved: false,
  },
  resolved: {
    label: "安全確保・改善確認済",
    colorClass: "bg-emerald-100 text-emerald-900 border-emerald-300",
    isUnresolved: false,
  },
};
