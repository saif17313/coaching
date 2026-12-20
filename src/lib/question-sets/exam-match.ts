/**
 * Does a generated paper belong to an exam? Compares the subject and class the paper
 * was made for with the exam's name, subject and batch, so the teacher is warned before
 * a physics paper's answers become a chemistry exam's OMR keys.
 *
 * Names are free text in Bengali or English, so this only knows common subjects and
 * classes. When either side names none of them, nothing is claimed.
 */

interface Family {
  id: string;
  label: string;
  words: string[];
}

// Order matters: "উচ্চতর গণিত" must be taken before "গণিত" can match inside it.
const SUBJECTS: Family[] = [
  { id: "higher-math", label: "উচ্চতর গণিত", words: ["উচ্চতর গণিত", "higher math", "h. math", "h.math", "hmath"] },
  { id: "physics", label: "পদার্থবিজ্ঞান", words: ["পদার্থ", "physics"] },
  { id: "chemistry", label: "রসায়ন", words: ["রসায়ন", "chemistry", "chemical"] },
  { id: "biology", label: "জীববিজ্ঞান", words: ["জীববিজ্ঞান", "জীব বিজ্ঞান", "biology"] },
  { id: "ict", label: "আইসিটি", words: ["তথ্য ও যোগাযোগ", "আইসিটি", "ict"] },
  { id: "math", label: "গণিত", words: ["গণিত", "math"] },
  { id: "english", label: "ইংরেজি", words: ["ইংরেজি", "english"] },
  { id: "bangla", label: "বাংলা", words: ["বাংলা", "bangla", "bengali"] },
];

const CLASSES: Family[] = [
  { id: "hsc", label: "এইচএসসি", words: ["এইচএসসি", "hsc", "একাদশ", "দ্বাদশ", "intermediate"] },
  { id: "ssc", label: "এসএসসি", words: ["এসএসসি", "ssc", "নবম", "দশম"] },
  { id: "admission", label: "ভর্তি প্রস্তুতি", words: ["ভর্তি", "admission"] },
];

function families(text: string, list: Family[]): Family[] {
  let t = ` ${text.toLowerCase().normalize("NFC")} `;
  const found: Family[] = [];
  for (const f of list) {
    let hit = false;
    for (const w of f.words) {
      const word = w.normalize("NFC");
      // Latin words must stand alone ("ict" is not inside "dictation"); Bengali has no such clashes here.
      const re = /^[a-z. ]+$/.test(word)
        ? new RegExp(`(^|[^a-z])${word.replace(/[.]/g, "\\.")}(?=[^a-z]|$)`, "g")
        : new RegExp(word, "g");
      if (re.test(t)) {
        hit = true;
        t = t.replace(re, (m, pre: string | undefined) => (typeof pre === "string" ? pre : "") + " ");
      }
    }
    if (hit) found.push(f);
  }
  return found;
}

export interface Clash {
  paper: string;
  exam: string;
}

export interface ExamMatch {
  /** set when both sides name a subject and they share none */
  subject: Clash | null;
  /** set when both sides name a class and they share none */
  className: Clash | null;
  /** true when a subject or class was found on both sides and every one found agrees */
  agrees: boolean;
}

function compare(paperText: string, examText: string, list: Family[]): { clash: Clash | null; agrees: boolean } {
  const p = families(paperText, list);
  const e = families(examText, list);
  if (!p.length || !e.length) return { clash: null, agrees: false };
  if (p.some((f) => e.some((g) => g.id === f.id))) return { clash: null, agrees: true };
  return { clash: { paper: p.map((f) => f.label).join(", "), exam: e.map((f) => f.label).join(", ") }, agrees: false };
}

export function matchPaperToExam(
  paper: { subject: string; className: string; title?: string },
  exam: { name: string; subjectName: string | null; batchName: string }
): ExamMatch {
  const examText = [exam.name, exam.subjectName ?? "", exam.batchName].join(" ");
  const subject = compare(paper.subject || paper.title || "", examText, SUBJECTS);
  const cls = compare(paper.className, examText, CLASSES);
  return {
    subject: subject.clash,
    className: cls.clash,
    agrees: !subject.clash && !cls.clash && (subject.agrees || cls.agrees),
  };
}
