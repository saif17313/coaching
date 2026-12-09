import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  // Vendored, generated OCR runtimes are checked upstream, not as application source.
  globalIgnores(["public/ocr/**/*.js", ".next/**", "node_modules/**", "coverage/**", "out/**", "dist/**", "payload/**", "**/payload/**", "installer.cjs", ".claude/**", ".tmp-build/**", "*_PACKAGE/**", "EduCentre_Integration_Package/**", "MUSA_CLOUD_DRYRUN_FIX/**", ".tmp-*.mjs", "EDUCENTRE_WRITE_PROFILE_INSTALL.cjs", "COMMIT_MUSA_FEATUREWISE_LOCAL.mjs"]),
]);
