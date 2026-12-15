/** Keep Studio captions separate from legacy reports and raw console output. */
export function reviewNote(text?: string): string {
  const first = text?.split(/[\r\n]|(?:planned behavior|studio output):/i, 1)[0].trim();
  if (!first || !/\p{L}/u.test(first) || /[=+_#|*\-]{4,}|[█░▒▓]/u.test(first)) return '';
  const sentence = first.split(/(?<=[.!?])\s+/)[0];
  return sentence.length > 100 ? sentence.slice(0, 99).replace(/\s+\S*$/, '') + '…' : sentence;
}
