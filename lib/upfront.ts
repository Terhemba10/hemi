/**
 * "Pay first to get your money": an upfront payment demanded FROM the reader, next to a promise of money or a reward.
 * Read sentence by sentence, never on a single word. Brand wording about the brand paying, covering or deducting fees,
 * and requests for the reader's own rate or invoice, must not match.
 */

const AMOUNT = String.raw`(?:(?:[$£€]|(?:usd|gbp|eur|ngn)\s?)\s?\d[\d,]*(?:\.\d+)?|\d[\d,]*(?:\.\d+)?\s?(?:usd|gbp|eur|dollars?|pounds?|euros?|naira|btc|bitcoin|eth|usdt)\b)`;
const FEE = `(?:fee|charge|tax|deposit|insurance|shipping|postage|handling|levy|duty|duties|bond|payment)s?`;
const UNTRACEABLE = `(?:(?:[a-z]+ ){0,2}gift ?cards?|bitcoin|btc|usdt|crypto(?:currency)?|western union|moneygram)`;
/** A word that may sit between the verb and the fee. "your", "invoice" and the like mean it is not money from the reader. */
const WORD = String.raw`(?:(?!(?:your|my|invoices?|attention|details|address|proof|rate|quote|draft|video|content|post)\b)[a-z][a-z'-]*\s+)`;
const OBJECT = String.raw`(?:(?:us|me|them|our (?:team|agent|office|finance (?:team|desk)))\s+)?(?:(?:a|an|the|this|that|just|only)\s+)?(?:` +
  String.raw`(?:${WORD}){0,3}?(?:${AMOUNT}\s+)?(?:${WORD}){0,7}?${FEE}\b` +
  String.raw`|(?:(?:remaining|extra|excess)\s+)?${AMOUNT}(?=\s*(?:$|[.,;!)]|(?:via|by|to|in|into|through|using|with|for|within|before|so|and|as|now|first|today|of)\b))` +
  String.raw`|(?:(?:${AMOUNT}|\d+|one|two|three|some)\s+){0,2}(?:(?:of|in|worth of)\s+)?${UNTRACEABLE}` +
  ")";
/** Words that show the reader is the one told to do it: an instruction to them, not something "we" will do. */
const CUE = String.raw`(?:^|[,:;–—]\s*|\b(?:please|kindly)\s+[^.!?]{0,40}?\b(?:and|then)\s+|\b(?:please|kindly|just|first|simply|then|now|must|need to|have to|has to|required to|asked to|ask you to|need you to|should|you|you will|you'll|by|to (?:release|receive|claim|unlock|collect)\b[^.!?]{0,60}?)\s+(?:also\s+|first\s+|now\s+|quickly\s+)?)`;
const VERB = String.raw`(?:pay(?:ing)?|send(?:ing)?(?!\s+you\b)|transfer(?:ring)?|wire|wiring|deposit(?:ing)?|remit|settle|cover|buy(?:ing)?|purchase|submit)`;
const DIRECT = new RegExp(`${CUE}${VERB}\\s+${OBJECT}`, "i");

/** The passive form: "a $50 clearance fee is required before we can release your funds". */
const FEE_PHRASE = String.raw`(?:(?:${AMOUNT}\s+)(?:(?!your\b)[a-z-]+\s+){0,6}${FEE}|(?:processing|clearance|clearing|release|activation|verification|registration|refundable|customs|shipping|insurance|handling|withdrawal|transfer|admin(?:istration)?)\s+(?:(?!your\b)[a-z-]+\s+){0,3}${FEE}|${FEE}\s+of\s+${AMOUNT})`;
const REQUIRED = String.raw`(?:required|needed|payable|necessary|must be (?:paid|sent|settled|made)|has to be paid|needs to be paid|applies)`;
const UNLOCK = String.raw`(?:(?:to|before(?: (?:we|they)(?: can)?| you(?: can)?)?)\s+(?:release|releasing|receive|receiving|claim|claiming|unlock|unlocking|process|processing|ship|shipping|deliver|delivering|dispatch|collect|withdraw|activate)\w*)`;
const PASSIVE = [
  new RegExp(`${FEE_PHRASE}[^.!?]{0,60}?\\b${REQUIRED}\\b[^.!?]{0,60}?\\b${UNLOCK}`, "i"),
  new RegExp(`${FEE_PHRASE}[^.!?]{0,40}?\\b${UNLOCK}`, "i"),
  new RegExp(`\\b${UNLOCK}[^.!?]{0,80}?${FEE_PHRASE}[^.!?]{0,40}?\\b${REQUIRED}\\b`, "i"),
  new RegExp(`\\b(?:requires?|there is|there's)\\s+(?:a|an)\\s+(?:(?:small|one-time|refundable|non-refundable|mandatory)\\s+)*${FEE_PHRASE}`, "i"),
];

/** The sentence says nothing is owed, or the sender is the one paying. */
const NOT_OWED = /\b(?:never|not|don't|do not|won't|will not|without|nobody will)\s+(?:\w+\s+){0,3}?(?:pay(?:ing)?|send(?:ing)? (?:money|any)|charge[ds]?|ask(?:ed)? (?:you )?(?:to pay|for))\b|\bno (?:\w+ )?(?:fee|charge|cost|payment|deposit)s?\b|\b(?:fee|charge|cost|shipping|insurance|tax)(?:e?s)? (?:is |are |will be )?(?:waived|covered|included|on us)\b|\b(?:we|we'll|we will|our (?:team|brand|company))\s+(?:will\s+)?(?:pay|cover|reimburse|absorb)s?\b|\bat no (?:cost|charge)\b|\b(?:agency|platform|our) (?:fee|commission)\b|\bdeducted\b/i;
/** Something is promised in return. */
const PROMISE = /\b(?:payments?|prizes?|sponsorships?|funds?|package|parcel|winnings|reward|payout|money|earnings|commission|contract|campaign|deal|partnership|collaboration|giveaway|grant|offer|ambassador|salary|bonus|refundable|released?|claim)\b|[$£€]\s?\d/i;

export function sentences(subject: string, body: string): string[] {
  const joined = body.replace(/(?<![.!?:\n])\n(?!\n)/g, " ");
  return [subject, ...joined.split(/(?<=[.!?])\s+|\n+/)].map((s) => s.trim()).filter(Boolean);
}

/** The sentence that demands an upfront payment, or null. */
export function upfrontPayment(subject: string, body: string): string | null {
  if (!PROMISE.test(`${subject}\n${body}`)) return null;
  for (const s of sentences(subject, body)) {
    if (NOT_OWED.test(s)) continue;
    if (DIRECT.test(s) || PASSIVE.some((p) => p.test(s))) return s;
  }
  return null;
}
