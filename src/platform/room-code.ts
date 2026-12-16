export const LENGTH = 4;

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function create(random: () => number = Math.random): string {
  let code = "";
  for (let index = 0; index < LENGTH; index++) {
    code += ALPHABET.charAt(Math.floor(random() * ALPHABET.length));
  }
  return code;
}

export function normalize(input: string): string | null {
  const code = input.toUpperCase().replaceAll(/[^A-Z0-9]/gu, "");
  if (code.length !== LENGTH) {
    return null;
  }
  for (const symbol of code) {
    if (!ALPHABET.includes(symbol)) {
      return null;
    }
  }
  return code;
}
