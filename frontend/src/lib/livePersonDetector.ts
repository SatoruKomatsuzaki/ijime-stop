import { PersonAliasItem, PersonRole } from "./api";
import { DomainMode } from "./domainConfig";

export interface LivePersonOverride {
  role?: PersonRole;
  aliasLabel?: string;
  customLabelEdited?: boolean;
  protect?: boolean;
}

export interface LiveDetectedPerson {
  realName: string;
  displayMention: string;
  aliasLabel: string;
  role: PersonRole;
  protect: boolean;
  isRegistered: boolean;
}

const NON_NAME_STEMS = new Set([
  "お母",
  "お父",
  "母",
  "父",
  "親",
  "皆",
  "みな",
  "お兄",
  "お姉",
  "おにい",
  "おねえ",
  "おじ",
  "おば",
  "おじい",
  "おばあ",
  "あか",
  "赤",
  "先生",
  "担任",
  "教頭",
  "校長",
  "副校長",
  "主任",
  "養護",
  "保健室",
  "担当者",
  "担当",
  "保護者",
  "お巡り",
  "警察",
  "弁護士",
  "児童",
  "生徒",
  "友人",
  "友達",
  "同僚",
  "上司",
  "課長",
  "部長",
  "係長",
  "社長",
  "相手",
  "誰",
  "だれ",
  "何",
  "なに",
  "たく",
  "いち",
  "ごちそう",
  "お疲れ",
  "おつかれ",
  "ご苦労",
  "ごくろう",
  "お互い",
  "おたがい",
  "神",
  "王",
  "お姫",
  "お客",
  "奥",
  "旦那",
]);

const LEADING_CONTEXT_PREFIXES = [
  "一昨日",
  "おととい",
  "昨日",
  "きのう",
  "今日",
  "きょう",
  "今朝",
  "今週",
  "先週",
  "先月",
  "今月",
  "毎日",
  "さっき",
  "放課後",
  "昼休み",
  "中休み",
  "業間休み",
  "休み時間",
  "朝自習",
  "帰りの会",
  "朝の会",
  "授業中",
  "給食中",
  "登校時",
  "下校時",
  "体育館",
  "保健室",
  "下駄箱",
  "昇降口",
  "会議室",
  "執務室",
  "休憩室",
  "給湯室",
  "同級生",
  "クラスメイト",
  "教室",
  "廊下",
  "校庭",
  "職場",
  "学校",
  "友達",
  "友人",
  "同僚",
  "上司",
  "先輩",
  "後輩",
  "担任",
];

const UNIT_PREFIXES = ["組", "年", "課", "部", "室", "班"];

const TEACHER_SUFFIXES = new Set([
  "先生",
  "教諭",
  "担任",
  "教頭",
  "校長",
  "副校長",
  "主任",
  "課長",
  "部長",
  "係長",
  "社長",
  "上司",
]);

const PEER_SUFFIXES = ["くん", "君", "ちゃん", "さん", "様", "さま", "氏", "先輩"];
const ALL_SUFFIXES = [
  ...Array.from(TEACHER_SUFFIXES),
  ...PEER_SUFFIXES,
].sort((a, b) => b.length - a.length);

const FRIEND_CONTEXT_WORDS = [
  "友達の",
  "友人の",
  "助けて",
  "拾って",
  "教えてくれ",
  "心配して",
  "一緒に探",
  "守って",
  "味方",
  "かばって",
  "目撃した",
];

const MIXED_FULLNAME_RE = new RegExp(
  `([一-龠々ヶ]{1,5}[\\s　]*[ァ-ヶー]{1,8}|[ァ-ヶー]{2,8}[\\s　]*[一-龠々ヶ]{1,5}|[一-龠々ヶ]{1,5}[\\s　]+[一-龠々ヶ]{1,5}|[一-龠々ヶ]{1,8}|[ァ-ヶー]{2,10}|[一-龠々ヶ]{1,4}[ぁ-ん]{2,4})(${ALL_SUFFIXES.join(
    "|"
  )})`,
  "g"
);

const HIRAGANA_NAME_RE =
  /(?:^|[、。！？\s「『（(はがをにとでのもや])([ぁ-ん]{2,5})(くん|君|ちゃん|先生)/g;

function cleanStem(rawStem: string): string {
  let stem = rawStem.trim();
  let changed = true;
  while (changed && stem) {
    changed = false;
    for (const pref of LEADING_CONTEXT_PREFIXES) {
      if (stem.startsWith(pref) && stem.length > pref.length) {
        stem = stem.slice(pref.length).trimStart();
        changed = true;
        break;
      }
    }
    for (const upref of UNIT_PREFIXES) {
      if (stem.startsWith(upref) && stem.length > upref.length) {
        stem = stem.slice(upref.length).trimStart();
        changed = true;
        break;
      }
    }
  }
  const partMatch = stem.match(
    /^[一-龠々ヶァ-ヶー]{1,6}[はがをにとでのもや]([一-龠々ヶァ-ヶー].+)$/
  );
  if (partMatch) {
    stem = partMatch[1].trim();
  }
  return stem.replace(/[\s　]+/g, "");
}

function isValidStem(stem: string): boolean {
  if (!stem || NON_NAME_STEMS.has(stem)) return false;
  if (LEADING_CONTEXT_PREFIXES.includes(stem)) return false;
  if (/^(児童|生徒|友人|担任|先生|社員|同僚|上司|関係者)[A-ZＡ-Ｚ0-9]*$/.test(stem)) {
    return false;
  }
  if (/(した|して|され|られ|いた|いて|った|って|ない|ます|です)$/.test(stem)) {
    return false;
  }
  return true;
}

function inferRole(fullText: string, stem: string, suffix: string): PersonRole {
  if (TEACHER_SUFFIXES.has(suffix)) return "teacher";
  const sentences = fullText.split(/[。！？\n]+/);
  for (const s of sentences) {
    if (s.includes(stem)) {
      if (FRIEND_CONTEXT_WORDS.some((fw) => s.includes(fw))) {
        return "friend";
      }
      break;
    }
  }
  return "target";
}

export function suggestNextAliasLabel(
  usedLabels: Set<string>,
  role: PersonRole,
  mode: DomainMode
): string {
  const prefix =
    mode === "workplace"
      ? role === "friend"
        ? "同僚"
        : role === "teacher"
        ? "上司"
        : role === "other"
        ? "関係者"
        : "社員"
      : role === "friend"
      ? "友人"
      : role === "teacher"
      ? "担任"
      : role === "other"
      ? "関係者"
      : "児童";

  const usedLetters = new Set<string>();
  usedLabels.forEach((lbl) => {
    const m = lbl.match(/([A-Z])$/);
    if (m) usedLetters.add(m[1]);
  });

  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  for (let i = 0; i < alphabet.length; i++) {
    const ch = alphabet[i];
    const cand = `${prefix}${ch}`;
    if (!usedLetters.has(ch) && !usedLabels.has(cand)) {
      return cand;
    }
  }
  return `${prefix}X`;
}

/**
 * Lightweight zero-latency real-time detector for chat input text.
 */
export function detectLivePersonsInText(
  text: string,
  registeredAliases: PersonAliasItem[],
  mode: DomainMode,
  overrides: Record<string, LivePersonOverride>
): LiveDetectedPerson[] {
  if (!text.trim()) return [];

  const results = new Map<string, LiveDetectedPerson>();
  const usedLabels = new Set<string>(registeredAliases.map((a) => a.alias_label));
  const byReal = new Map<string, PersonAliasItem>();
  registeredAliases.forEach((pa) => byReal.set(pa.real_name, pa));

  // 1. Check already-registered real_names in `person_aliases`
  for (const pa of registeredAliases) {
    if (!pa.real_name) continue;
    let matchedDisplay: string | null = null;
    for (const suf of ALL_SUFFIXES) {
      if (text.includes(`${pa.real_name}${suf}`)) {
        matchedDisplay = `${pa.real_name}${suf}`;
        break;
      }
    }
    if (!matchedDisplay && text.includes(pa.real_name)) {
      matchedDisplay = pa.real_name;
    }
    if (matchedDisplay) {
      const ov = overrides[pa.real_name];
      const role = ov?.role || pa.role;
      const aliasLabel =
        ov?.customLabelEdited && ov?.aliasLabel
          ? ov.aliasLabel
          : ov?.role && ov.role !== pa.role
          ? suggestNextAliasLabel(usedLabels, ov.role, mode)
          : pa.alias_label;
      usedLabels.add(aliasLabel);
      results.set(pa.real_name, {
        realName: pa.real_name,
        displayMention: matchedDisplay,
        aliasLabel,
        role,
        protect: ov?.protect !== false,
        isRegistered: true,
      });
    }
  }

  // 2. Scan mixed-script honorific mentions (e.g. 藤井フミヤ君, 田中くん, 山田先生)
  const addCandidate = (stem: string, suf: string) => {
    const canonical = TEACHER_SUFFIXES.has(suf) ? `${stem}${suf}` : stem;
    if (results.has(canonical)) return;

    const existing = byReal.get(canonical);
    const ov = overrides[canonical];
    const baseRole = existing ? existing.role : inferRole(text, stem, suf);
    const role = ov?.role || baseRole;

    let aliasLabel: string;
    if (ov?.customLabelEdited && ov.aliasLabel?.trim()) {
      aliasLabel = ov.aliasLabel.trim();
    } else if (existing && (!ov?.role || ov.role === existing.role)) {
      aliasLabel = existing.alias_label;
    } else {
      aliasLabel = suggestNextAliasLabel(usedLabels, role, mode);
    }
    usedLabels.add(aliasLabel);

    results.set(canonical, {
      realName: canonical,
      displayMention: `${stem}${suf}`,
      aliasLabel,
      role,
      protect: ov?.protect !== false,
      isRegistered: Boolean(existing),
    });
  };

  MIXED_FULLNAME_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = MIXED_FULLNAME_RE.exec(text)) !== null) {
    const stem = cleanStem(m[1]);
    const suf = m[2];
    if (isValidStem(stem)) {
      addCandidate(stem, suf);
    }
  }

  HIRAGANA_NAME_RE.lastIndex = 0;
  while ((m = HIRAGANA_NAME_RE.exec(text)) !== null) {
    const stem = cleanStem(m[1]);
    const suf = m[2];
    if (isValidStem(stem)) {
      addCandidate(stem, suf);
    }
  }

  return Array.from(results.values());
}
