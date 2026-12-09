/** Run the canonical fleet ESLint gate. */
import { runLintGate } from "pm-ops/eslint";

process.exitCode = await runLintGate();
