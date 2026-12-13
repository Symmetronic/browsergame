const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const CODE_LENGTH = 5;

const VALID_CODE = new RegExp(`^[${ALPHABET}]{${String(CODE_LENGTH)}}$`, "u");

export function createRoomCode(random: () => number = Math.random): string {
  return Array.from(
    { length: CODE_LENGTH },
    () => ALPHABET[Math.floor(random() * ALPHABET.length)] ?? "",
  ).join("");
}

export function parseRoomCode(input: string): string | null {
  const code = input.replace(/^#/u, "").replace(/\s/gu, "").toUpperCase();
  return VALID_CODE.test(code) ? code : null;
}
