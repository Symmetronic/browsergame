import { ProjectDirectory } from "#/tests/utils/project-directory.ts";
import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";

interface FixtureProjectOptions {
  readonly filesToWrite?: Readonly<Record<string, string>>;
  readonly filesCopiedFromRepository?: readonly string[];
  readonly linkNodeModules?: boolean;
}

export interface FixtureProject extends Disposable {
  readonly directory: string;
  readonly run: (
    command: string,
    args: readonly string[],
  ) => SpawnSyncReturns<string>;
}

function create({
  filesToWrite = {},
  filesCopiedFromRepository = [],
  linkNodeModules = false,
}: FixtureProjectOptions): FixtureProject {
  const directory = mkdtempSync(join(tmpdir(), "fixture-"));

  for (const file of filesCopiedFromRepository) {
    cpSync(join(ProjectDirectory.PATH, file), join(directory, file));
  }
  if (linkNodeModules) {
    symlinkSync(
      join(ProjectDirectory.PATH, "node_modules"),
      join(directory, "node_modules"),
    );
  }
  for (const [file, content] of Object.entries(filesToWrite)) {
    mkdirSync(dirname(join(directory, file)), { recursive: true });
    writeFileSync(join(directory, file), content);
  }

  return {
    directory,
    run: (command, args) =>
      spawnSync(command, args, {
        cwd: directory,
        encoding: "utf8",
        env: {
          ...process.env,
          PATH: `${join(directory, "node_modules", ".bin")}${delimiter}${process.env["PATH"] ?? ""}`,
        },
      }),
    [Symbol.dispose]: () => {
      rmSync(directory, { recursive: true, force: true });
    },
  };
}

export const FixtureProject = { create } as const;
