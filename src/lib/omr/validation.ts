import { z } from "zod";
import { ROLL_DIGIT_OPTIONS } from "./roll";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const uuidLike = z.string().regex(UUID_RE, "Invalid id");

export const MAX_QUESTIONS = 100;
export const MAX_SCANS_PER_REQUEST = 50;

const keyEntry = z.union([z.number().int().min(0).max(3), z.null()]);

/** OMR settings the teacher saves for one exam. */
export const omrConfigSchema = z
  .object({
    questionCount: z.number().int().min(1).max(MAX_QUESTIONS),
    setCount: z.number().int().min(1).max(4),
    rollDigits: z
      .number()
      .int()
      .refine((d) => (ROLL_DIGIT_OPTIONS as readonly number[]).includes(d), "Roll digits must be 3, 4, 5 or 6"),
    marksPerQuestion: z.number().positive().max(100),
    negativeMarks: z.number().min(0).max(100),
    answerKeys: z.array(z.array(keyEntry).max(MAX_QUESTIONS)).min(1).max(4),
    scanningOpen: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.answerKeys.length !== v.setCount) {
      ctx.addIssue({ code: "custom", path: ["answerKeys"], message: "One answer key is needed for each set." });
    }
    v.answerKeys.forEach((k, i) => {
      if (k.length !== v.questionCount) {
        ctx.addIssue({ code: "custom", path: ["answerKeys", i], message: "Answer key length must match the question count." });
      }
    });
    if (v.negativeMarks > v.marksPerQuestion) {
      ctx.addIssue({ code: "custom", path: ["negativeMarks"], message: "Negative marks can't be more than the marks per question." });
    }
  });

export type OmrConfigInput = z.infer<typeof omrConfigSchema>;

export const pairRequestSchema = z.object({
  code: z.string().min(4).max(20),
  deviceName: z.string().trim().min(1).max(60),
});

const answer = z.union([z.number().int().min(-1).max(3), z.null()]);

export const scanItemSchema = z.object({
  clientScanId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/, "clientScanId must be 8-64 letters, digits, _ or -"),
  examId: uuidLike,
  roll: z.string().regex(/^\d{1,10}$/, "roll must be digits"),
  setIndex: z.number().int().min(0).max(3).nullable(),
  answers: z.array(answer).min(1).max(MAX_QUESTIONS),
  reviewedCount: z.number().int().min(0).max(1000).default(0),
  scannedAt: z.string().datetime({ offset: true }),
});

export type ScanItem = z.infer<typeof scanItemSchema>;

export const scanSubmissionSchema = z.object({
  scans: z.array(z.unknown()).min(1).max(MAX_SCANS_PER_REQUEST),
});

/** A CQ answer-script strip read by the app: roll and the marks the teacher bubbled. */
export const cqScanItemSchema = z.object({
  clientScanId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/, "clientScanId must be 8-64 letters, digits, _ or -"),
  examId: uuidLike,
  /** The code read from the strip's top row; when sent it must match the exam's. */
  stripCode: z.number().int().min(1).max(0xfffff).optional(),
  roll: z.string().regex(/^\d{1,10}$/, "roll must be digits"),
  marks: z
    .number()
    .min(0, "marks cannot be negative")
    .max(999.5, "marks must be 999.5 or less")
    .refine((m) => Number.isInteger(m * 2), "marks must be a whole or half number"),
  reviewedCount: z.number().int().min(0).max(1000).default(0),
  scannedAt: z.string().datetime({ offset: true }),
});

export type CqScanItem = z.infer<typeof cqScanItemSchema>;

export const cqConfigSchema = z.object({
  rollDigits: z.coerce.number().int().min(3).max(6),
  scanningOpen: z.boolean(),
});
