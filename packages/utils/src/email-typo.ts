/**
 * "Did you mean name@gmail.com?" for an email field. A hint, never a gate.
 */

/** Endings that are always a mistyped `.com`. */
const COM_TYPOS: ReadonlySet<string> = new Set(['con', 'cim', 'coms', 'comn', 'cpm', 'vom', 'comm', 'cmo', 'xom', 'ocm']);

/** Misspelled provider names. Only the name is corrected; the typed TLD is kept. */
const PROVIDER_TYPOS: Readonly<Record<string, string>> = {
  gmial: 'gmail',
  gmai: 'gmail',
  gmsil: 'gmail',
  gnail: 'gmail',
  gamil: 'gmail',
  yahooo: 'yahoo',
  yaho: 'yahoo',
  yhoo: 'yahoo',
  hotmial: 'hotmail',
  hotmal: 'hotmail',
  outlok: 'outlook',
  outllok: 'outlook',
  iclod: 'icloud',
  icoud: 'icloud',
  iclould: 'icloud',
};

const PROVIDERS: ReadonlySet<string> = new Set(['gmail', 'yahoo', 'hotmail', 'outlook', 'icloud']);

/** Real TLDs (Colombia, Oman, Cameroon), so only a typo on the big providers. */
const PROVIDER_ONLY_COM_TYPOS: ReadonlySet<string> = new Set(['co', 'om', 'cm']);

/**
 * The corrected address when the domain looks mistyped, otherwise `null`. The local
 * part is returned as typed and the domain lowercased.
 */
export function suggestEmailFix(email: string | null | undefined): string | null {
  const trimmed = (email ?? '').trim();
  const at = trimmed.lastIndexOf('@');
  if (at <= 0) return null;
  const local = trimmed.slice(0, at);
  const typed = trimmed.slice(at + 1).toLowerCase();
  const labels = typed.split('.');
  if (labels.length < 2 || labels.some((l) => l.length === 0)) return null;

  const fixed = [...labels];
  fixed[0] = PROVIDER_TYPOS[fixed[0]!] ?? fixed[0]!;
  const last = fixed.length - 1;
  if (COM_TYPOS.has(fixed[last]!)) {
    fixed[last] = 'com';
  } else if (fixed.length === 2 && PROVIDERS.has(fixed[0]!) && PROVIDER_ONLY_COM_TYPOS.has(fixed[last]!)) {
    fixed[last] = 'com';
  }
  const domain = fixed.join('.');
  return domain === typed ? null : `${local}@${domain}`;
}
