/** ISO 13616 IBAN helpers (mod-97). */
function mod97(numeric: string): number {
  let rem = 0;
  for (let i = 0; i < numeric.length; i += 7) rem = Number(String(rem) + numeric.slice(i, i + 7)) % 97;
  return rem;
}
const toNumeric = (s: string) => s.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));

export function isValidIban(iban: string): boolean {
  const s = iban.replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
  return mod97(toNumeric(s.slice(4) + s.slice(0, 4))) === 1;
}

/** Build a checksum-valid IBAN from country + BBAN (used for synthetic fixtures). */
export function makeIban(country: string, bban: string): string {
  const check = 98 - mod97(toNumeric(bban + country + "00"));
  return `${country}${String(check).padStart(2, "0")}${bban}`;
}

export const formatIban = (iban: string) => iban.replace(/(.{4})/g, "$1 ").trim();

export const isValidBic = (bic: string) => /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(bic);
