/**
 * Where in the question bank a batch's questions are: its class (ষষ্ঠ শ্রেণি … নবম-দশম) and subject
 * (গণিত, সাধারণ গণিত, উচ্চতর গণিত …), worked out from the batch's level ("Class 8") and subject title
 * ("General Mathematics"). Pure, so it is tested alone. Returns nulls where nothing fits; the teacher
 * can still pick by hand.
 */
export interface PlaceNode {
  id: string;
  parentId: string | null;
  name: string;
}

const BN_DIGIT = "০১২৩৪৫৬৭৮৯";
const ORDINAL: Record<number, string[]> = {
  6: ["ষষ্ঠ", "six"],
  7: ["সপ্তম", "seven"],
  8: ["অষ্টম", "eight"],
  9: ["নবম", "ssc", "nine"],
  10: ["দশম", "ssc", "ten"],
};

/** 6-10 from "Class 8", "class_8", "অষ্টম শ্রেণি", "৮ম". */
export function classNumberOf(text: string): number | null {
  const t = text.replace(/[০-৯]/g, (d) => String(BN_DIGIT.indexOf(d))).toLowerCase();
  const m = t.match(/\b(6|7|8|9|10)\b|(?:^|\D)(6|7|8|9|10)(?:\D|$)/);
  if (m) return Number(m[1] ?? m[2]);
  for (const [n, words] of Object.entries(ORDINAL)) if (words.some((w) => t.includes(w))) return Number(n);
  return null;
}

function classMatches(node: string, n: number): boolean {
  const t = node.toLowerCase();
  const asNum = classNumberOf(node);
  if (asNum === n) return true;
  // "নবম-দশম (SSC)" serves class 9 and class 10
  return ORDINAL[n]?.some((w) => t.includes(w)) ?? false;
}

type SubjectKind = "higher" | "general" | "math" | "science" | "other";
function subjectKind(text: string): SubjectKind {
  const t = text.toLowerCase();
  if (/higher|উচ্চতর/.test(t)) return "higher";
  if (/general|সাধারণ/.test(t)) return "general";
  if (/math|গণিত/.test(t)) return "math";
  if (/science|বিজ্ঞান/.test(t)) return "science";
  return "other";
}

export function bankPlaceFor(
  batch: { level: string; batchName: string; subjectTitle: string },
  classes: PlaceNode[],
  subjects: PlaceNode[]
): { classId: string | null; subjectId: string | null } {
  const n = classNumberOf(batch.level) ?? classNumberOf(batch.batchName);
  const cls = n === null ? null : classes.find((c) => classMatches(c.name, n)) ?? null;
  if (!cls) return { classId: null, subjectId: null };
  const inClass = subjects.filter((s) => s.parentId === cls.id);
  const want = subjectKind(batch.subjectTitle || batch.batchName);
  const exact = inClass.find((s) => subjectKind(s.name) === want);
  // "Mathematics" in a class whose bank only has "সাধারণ গণিত": the general one
  const math = want === "math" ? inClass.find((s) => subjectKind(s.name) === "general") : undefined;
  const pick = exact ?? math ?? (inClass.length === 1 ? inClass[0] : undefined);
  return { classId: cls.id, subjectId: pick?.id ?? null };
}
