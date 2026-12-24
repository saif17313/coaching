import type { OptionLayout } from "./options";
import type { PaperLayout } from "./scan";
import type { Quad } from "./flatten";

export type BoxType = "question" | "stimulus" | "continuation";
export type Answer = "" | "ক" | "খ" | "গ" | "ঘ";
export const OPTIONS: Exclude<Answer, "">[] = ["ক", "খ", "গ", "ঘ"];

export interface Box {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  type: BoxType;
  /** right edge of the printed question number (page px) */
  numx: number | null;
  /** for a stimulus: how many following questions it belongs to */
  groupSize: number;
  /** for a stimulus: bottom of its instruction line ("নিচের তথ্যের আলোকে ... উত্তর দাও"), page px. That part is replaced by our own text. */
  headY?: number | null;
  col: number;
  /** for a question on a paper with solutions: the answer its "উত্তর:" line gives */
  answer?: Answer;
  /** for a creative question's paper: a picture printed before a question's number, which goes with that next question */
  cqNext?: boolean;
  /** a continuation the teacher marked as the options (ক খ গ ঘ) of the question before it; or
   * "erase": an area the teacher marked to be whited out of every crop it overlaps (a leftover
   * year tag, an answer, a stamp). An erase box is no part of any question. */
  role?: "options" | "erase";
}

/** An area to white out of the crops, not a box of a question. */
export const isErase = (b: Pick<Box, "role">) => b.role === "erase";

export interface PageDoc {
  id: string;
  name: string;
  canvas: HTMLCanvasElement;
  thumb: string; // data URL used by the editor <img>
  cols: [number, number][];
  boxes: Box[];
  skew: number;
  /** the boxes detection first found, kept so the page can be laid out again for another question type */
  detected?: Box[];
  /** the page as it was loaded, before it was flattened (kept so its corners can be set again) */
  source?: HTMLCanvasElement;
  /** the sheet's corners on `source` it was flattened from (null: the whole picture) */
  quad?: Quad | null;
  /** shadows and paper tint were cleaned away */
  scan?: boolean;
}

/** A cropped image. Sizes are in source-page pixels; pageWidth gives the physical scale (A4 width). */
export interface Part {
  src: string;
  w: number;
  h: number;
  pageWidth: number;
  /** width of the erased number area at the left of the first line (0 if none) */
  numberW: number;
  lineTop: number;
  lineH: number;
  /** the ক খ গ ঘ markers and option texts found in this crop (crop px), if any */
  opts?: OptionLayout | null;
}

export interface QuestionEntry {
  id: string;
  parts: Part[];
  answer: Answer;
  /** number printed on the source sheet (1-based, in extraction order) */
  sourceNo: number;
  /** the teacher's explanation of the answer (practice PDFs can print it under the question) */
  explanation?: string;
  /** a creative question typed in the bank (no picture): printed as text */
  typed?: TypedCq;
}

/** A typed creative question: its stem, then ক-ঘ with their marks. */
export interface TypedCq {
  stem: string;
  parts: { label: string; marks: number; text: string }[];
}

/** How the creative (সৃজনশীল) section of a paper is printed. */
export interface CqSettings {
  /** how many of the creative questions a student answers ("যেকোনো ৫টি") */
  answerCount: number;
  /** marks of each creative question */
  marksEach: number;
  /** time for the creative section, as printed */
  duration: string;
  /** true: the creative pages follow every set · false: printed once, as a paper of its own */
  withSets: boolean;
  columns: 1 | 2;
}

/** A unit that moves as one piece when shuffling: one question, or a stimulus with its questions. */
export interface BankItem {
  id: string;
  kind: "single" | "group";
  stimulus: Part[];
  questions: QuestionEntry[];
  /** a creative question (সৃজনশীল): printed in the paper's creative section, not in the MCQ sets */
  cq?: boolean;
  source: string; // upload name
  subject: string;
  chapter: string;
  className: string;
  createdAt: number;
}

export interface ExamConfig {
  title: string;
  institution: string;
  subject: string;
  className: string;
  duration: string;
  fullMarks: string;
  setCount: number;
  setLabels: "bn" | "num";
  columns: 1 | 2 | 3;
  sizePct: number;
  firstSetOriginal: boolean;
  seed: number;
  shuffleOptions: boolean;
  /** pick the text size so that every question fits on one page */
  fitOnePage: boolean;
  /** instruction printed above each stimulus; {q} becomes its question numbers */
  stimulusText: string;
  /** students mark answers on the paper: corner squares, roll boxes and a code strip are printed (one page per set) */
  scannable: boolean;
  /** shuffle the order of questions in every set but an original first one (default true) */
  shuffleQuestions?: boolean;
  /** marks for each right answer, and marks taken off for each wrong one */
  marksPerQuestion?: number;
  negativeMarks?: number;
  /** a line printed under the header of the first page (empty = none) */
  instruction?: string;
  /** a practice PDF for students to read: no set box, chapter headings, answers where `answers` says */
  practice?: PracticeLayout;
  /** the creative section's settings (only when the paper has creative questions) */
  cq?: CqSettings;
  /** drawing the creative section: no set box, "সৃজনশীল" in the page header and footer */
  cqSection?: boolean;
}

/** How a practice PDF is printed. */
export interface PracticeLayout {
  /** END: an answer table after the questions (drawn separately) · INLINE: answer and explanation under each question · NONE */
  answers: "END" | "INLINE" | "NONE";
  /** pages added after the questions (the answer table), so the page numbers count them */
  extraPages: number;
  /** print a heading where each chapter starts (when the questions come from more than one) */
  chapterHeadings: boolean;
}

export interface GeneratedSet {
  code: string;
  pages: string[]; // PNG data URLs, A4
  answers: Answer[]; // in printed order
  order: { itemId: string; questionIds: string[] }[];
  /** where every bubble was printed (scannable papers on one page only) */
  scan?: PaperLayout | null;
  /** the text size the layout settled on (percent) and the columns it used */
  sizePct?: number;
  columns?: number;
  /** how much of the last page's question area the questions fill (percent, before gaps are stretched) */
  fillPct?: number;
}
