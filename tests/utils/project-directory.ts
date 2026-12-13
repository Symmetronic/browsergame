import { fileURLToPath } from "node:url";

const PATH = fileURLToPath(new URL("../../", import.meta.url));

export const ProjectDirectory = { PATH } as const;
