import { affectedSpecs } from "#/tests/utils/affected-specs.ts";
import { PROJECT_DIRECTORY } from "#/tests/utils/project-directory.ts";
import { spawnSync } from "node:child_process";

const base = process.env["BASE_REF"] ?? "HEAD";

const specs = affectedSpecs(PROJECT_DIRECTORY, base);

process.exitCode =
  spawnSync(process.execPath, ["--import", "tsx", "--test", ...specs], {
    cwd: PROJECT_DIRECTORY,
    stdio: "inherit",
  }).status ?? 1;
