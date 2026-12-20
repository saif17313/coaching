/**
 * Taking a generator paper off an exam. Plain data only, shared by the server
 * action and the tests.
 */

/** Answer keys with every question left uncounted, in the shape the OMR settings keep (one array per set). */
export function blankAnswerKeys(setCount: number, questionCount: number): null[][] {
  const sets = Math.max(1, Math.min(4, Math.trunc(setCount)));
  const questions = Math.max(1, Math.trunc(questionCount));
  return Array.from({ length: sets }, () => Array.from({ length: questions }, () => null));
}

/**
 * Why a paper can't be taken off its exam right now, or null when it can.
 * Once MCQ scans were graded with the paper's answers, removing them would
 * leave those marks behind without the key that made them, so the teacher
 * corrects the answer key on the exam's OMR page instead.
 */
export function unlinkBlocker(scanCount: number): string | null {
  if (scanCount > 0) {
    return `এই পরীক্ষায় ${scanCount}টা MCQ স্ক্যান এই প্রশ্নপত্রের উত্তরমালা দিয়ে নম্বর পেয়েছে, তাই এখন সরানো যাবে না। ভুল হলে "স্ক্যান ও উত্তরমালা ঠিক করা" পাতায় উত্তরমালা ঠিক করুন, নম্বর আবার হিসাব হবে।`;
  }
  return null;
}
