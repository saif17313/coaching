/**
 * Roll numbers on OMR sheets.
 *
 * A student's roll is the last `digits` digits of their student code
 * (ST27002 -> 002 with 3 digits, 27002 with 5, 027002 with 6). Rolls are only compared
 * within one exam's batch, so two students elsewhere may share a roll.
 */

export const ROLL_DIGIT_OPTIONS = [3, 4, 5, 6] as const;
export type RollDigits = (typeof ROLL_DIGIT_OPTIONS)[number];
// Owner 2026-12-24: one number everywhere; the sheet takes the whole 5-digit Student ID (SSC year + serial).
export const DEFAULT_ROLL_DIGITS: RollDigits = 5;

/** Last `digits` digits of a student code, left-padded with zeros, or null when the code has no digits. */
export function rollFromStudentCode(code: string | null | undefined, digits: number): string | null {
  const allDigits = (code ?? "").replace(/\D/g, "");
  if (!allDigits) return null;
  return allDigits.slice(-digits).padStart(digits, "0");
}

/** Cleans a roll read from a sheet: digits only, exactly `digits` long. */
export function normalizeScannedRoll(roll: string, digits: number): string | null {
  const clean = roll.trim();
  if (!/^\d+$/.test(clean)) return null;
  if (clean.length === digits) return clean;
  if (clean.length < digits) return clean.padStart(digits, "0");
  return null;
}

export interface RollStudent {
  studentId: string;
  enrollmentId: string;
  studentCode: string;
  fullName: string;
}

export interface RollCollision {
  roll: string;
  students: RollStudent[];
}

export interface RollCheck {
  /** Rolls that more than one student would get. */
  collisions: RollCollision[];
  /** Students whose code has no digits, so they can't get a roll. */
  noRoll: RollStudent[];
  /** roll -> student, for rolls that are unique. */
  byRoll: Map<string, RollStudent>;
}

/** Works out every student's roll for an exam and finds clashes. */
export function checkRolls(students: RollStudent[], digits: number): RollCheck {
  const groups = new Map<string, RollStudent[]>();
  const noRoll: RollStudent[] = [];
  for (const s of students) {
    const roll = rollFromStudentCode(s.studentCode, digits);
    if (!roll) {
      noRoll.push(s);
      continue;
    }
    const list = groups.get(roll) ?? [];
    list.push(s);
    groups.set(roll, list);
  }
  const collisions: RollCollision[] = [];
  const byRoll = new Map<string, RollStudent>();
  for (const [roll, list] of groups) {
    if (list.length > 1) collisions.push({ roll, students: list });
    else byRoll.set(roll, list[0]);
  }
  collisions.sort((a, b) => a.roll.localeCompare(b.roll));
  return { collisions, noRoll, byRoll };
}

/** Smallest digit option with no clashes, or null if even 6 digits clash. */
export function suggestRollDigits(students: RollStudent[]): RollDigits | null {
  for (const d of ROLL_DIGIT_OPTIONS) {
    if (checkRolls(students, d).collisions.length === 0) return d;
  }
  return null;
}
