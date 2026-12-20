import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Exam stack ported from Shifat's Tales (see docs/EXAM_STACK_PORT_PLAN.md): kept close to the
    // reference so later upstream fixes apply cleanly, with the reference's own lint settings.
    files: [
      "src/app/actions/**/*.{ts,tsx}",
      "src/app/api/omr/**/*.{ts,tsx}",
      "src/app/api/practice/**/*.{ts,tsx}",
      "src/app/api/question-bank/**/*.{ts,tsx}",
      "src/app/api/self-exams/**/*.{ts,tsx}",
      "src/app/portal/exam-studio/**/*.{ts,tsx}",
      "src/app/student/**/*.{ts,tsx}",
      "src/app/(public)/privacy/**/*.{ts,tsx}",
      "src/components/dashboard/**/*.{ts,tsx}",
      "src/components/guide/**/*.{ts,tsx}",
      "src/components/omr/**/*.{ts,tsx}",
      "src/components/results/**/*.{ts,tsx}",
      "src/content/**/*.{ts,tsx}",
      "src/features/**/*.{ts,tsx}",
      "src/lib/{audit,auth-guards,qr,r2,rate-limit,roles,utils}.ts",
      "src/lib/{edu,exams,omr,practice,question-bank,question-sets,results,supabase}/**/*.{ts,tsx}",
      "tests/exam-stack/**/*.ts",
    ],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unused-vars": "off",
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  {
    files: ["src/features/question-sets/**/*.{ts,tsx}"],
    rules: {
      "@next/next/no-img-element": "off",
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/refs": "off",
      "react-hooks/preserve-manual-memoization": "off",
      "react-hooks/immutability": "off",
      "react-hooks/purity": "off",
    },
  },
  // Vendored, generated OCR runtimes are checked upstream, not as application source.
  globalIgnores(["public/ocr/**/*.js", ".next/**", "node_modules/**", "coverage/**", "out/**", "dist/**", "payload/**", "**/payload/**", "installer.cjs", ".claude/**", ".tmp-build/**", "*_PACKAGE/**", "EduCentre_Integration_Package/**", "MUSA_CLOUD_DRYRUN_FIX/**", ".tmp-*.mjs", "EDUCENTRE_WRITE_PROFILE_INSTALL.cjs", "COMMIT_MUSA_FEATUREWISE_LOCAL.mjs"]),
]);
