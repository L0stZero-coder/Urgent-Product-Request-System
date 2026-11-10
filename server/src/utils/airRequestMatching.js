import { createHash } from 'node:crypto';

function words(value) {
  return value.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')
    .match(/[\p{L}\p{N}]+/gu) ?? [];
}

export function specificationKey(value) {
  return createHash('sha256').update(words(value).join('')).digest();
}

export function matchingProduct(first, second) {
  const firstWords = words(first);
  const secondWords = words(second);
  const left = [...firstWords.join('')];
  const right = [...secondWords.join('')];
  if (!left.length || !right.length) return first === second;
  if (left.join('') === right.join('')) return true;
  if (firstWords.sort().join(' ') === secondWords.sort().join(' ')) return true;
  // A digit change can identify a different product even within the same model family.
  if (left.filter((letter) => /\p{N}/u.test(letter)).join('') !==
      right.filter((letter) => /\p{N}/u.test(letter)).join('')) return false;
  if (Math.min(left.length, right.length) < 5 || Math.abs(left.length - right.length) > 1) return false;
  const shorter = left.length <= right.length ? left : right;
  const longer = left.length <= right.length ? right : left;
  const mismatch = shorter.findIndex((letter, index) => letter !== longer[index]);
  if (mismatch < 0) return true;
  const tail = shorter.slice(mismatch + 1).join('');
  if (shorter.length < longer.length) return shorter.slice(mismatch).join('') === longer.slice(mismatch + 1).join('');
  if (tail === longer.slice(mismatch + 1).join('')) return true;
  return shorter[mismatch] === longer[mismatch + 1] && shorter[mismatch + 1] === longer[mismatch]
    && shorter.slice(mismatch + 2).join('') === longer.slice(mismatch + 2).join('');
}
