const segmenter = new Intl.Segmenter('en', { granularity: 'word' });
const FILLER = new Set(('a an and any are as at be been by can do does for from has have how if in into is it its may more most must '
  + 'of or our should so such than that the their them then there these they this those to use used using via was were '
  + 'when where which while will with you your').split(' '));
// Longer sentences are cut before pattern matching, so that one endless line cannot stall a run.
const MAX_SENTENCE = 1000;
const MAX_VALUE = 200;
const remembered = new Map();

function singular(word) {
  if (/ches$/.test(word)) return word.slice(0, -2);
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  return word.length > 3 && /[^sui]s$/.test(word) ? word.slice(0, -1) : word;
}

function split(text) {
  const spaced = text.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_/-]+/g, ' ').toLowerCase();
  const words = [...segmenter.segment(spaced)].filter(part => part.isWordLike).map(part => singular(part.segment));
  return new Set(words.filter(word => !FILLER.has(word)));
}

/** Words that carry meaning, in order, split at camelCase and snake_case, in any script. */
export function contentWords(text) {
  const key = String(text ?? '');
  if (!remembered.has(key)) remembered.set(key, split(key));
  return remembered.get(key);
}

export function overlap(a, b) {
  const shared = [...a].filter(word => b.has(word)).length;
  return { ratio: shared / (a.size + b.size - shared || 1), onlyA: a.size - shared, onlyB: b.size - shared };
}

const NAME_BEFORE = /[\p{L}\p{N}_.-]$/u;
const NAME_AFTER = /^[\p{L}\p{N}_-]/u;

/** True when the text contains the name on its own, not as part of a longer name. */
export function mentions(text, name) {
  if (!name) return false;
  for (let at = text?.indexOf(name) ?? -1; at >= 0; at = text.indexOf(name, at + name.length)) {
    if (!NAME_BEFORE.test(text.slice(Math.max(0, at - 1), at)) && !NAME_AFTER.test(text.slice(at + name.length, at + name.length + 1))) return true;
  }
  return false;
}

export const sentences = text => (text ?? '').split(/(?<=[.!?])\s+|(?<=[。！？])|\n+/u).filter(Boolean).map(sentence => sentence.slice(0, MAX_SENTENCE).trim());

export function firstSentence(text) {
  const [line = ''] = sentences(text);
  return line;
}

const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const LINK = '(?:=>|[=:：＝→(（–—-]|\\b(?:means?|is|when|if|for)\\b|代表|表示|是|為|为|即|指)';
const CLAUSE_END = /[.;。；!！)）\n]|[,，、／/]\s*(?:and\s+|or\s+)?["'`(]*[\w-]+["'`)]*\s*(?:=>|[=:：＝→]|代表|表示|是|為|为)|\s(?:and|or)\s+["'`(]*[\w-]+["'`)]*\s*(?:=>|[=:：＝→]|(?:when|if|means?)\b)/u;

/** The words a text gives for one listed value: "2 = timed out", "`E4`: expired", "0 代表成功" or "Success (0)". */
export function clauseFor(text, value) {
  if (value === '' || String(value).length > MAX_VALUE) return '';
  const listed = `${escapeRegExp(String(value))}["'\`]*`;
  for (const sentence of sentences(text)) {
    const after = new RegExp(`(?<![\\p{L}\\p{N}_.])["'\`(]*${listed}\\)?\\s*${LINK}\\s*(?=["'\`]*\\p{L})`, 'iu').exec(sentence);
    if (after) return sentence.slice(after.index + after[0].length).split(CLAUSE_END)[0].trim();
    const around = new RegExp(`[(（]\\s*["'\`]*${listed}\\s*[)）]`, 'iu').exec(sentence);
    const words = around && sentence.slice(0, around.index).split(/[,;，；)）]/u).at(-1).trim();
    if (words) return words;
  }
  return '';
}

/** Removes terminal control, zero-width and text-direction characters before anything is printed. */
export const printable = text => String(text).replace(/(?!\n)[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ');
