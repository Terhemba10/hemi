/**
 * A request for the READER's password or login: send, enter, share, confirm or verify it.
 * A password that is only mentioned (a protected PDF, a shared link with its own password) is not a request.
 * Read sentence by sentence.
 */
import { sentences } from "./upfront";

/** Things that can only be the reader's own secret, or that unlock their account. */
const SECRET = `(?:pass ?words?|passcode|log-?in(?: (?:details|info(?:rmation)?|credentials|code))?|sign-?in (?:details|info(?:rmation)?|credentials|code)|(?:account )?credentials|user ?name and pass ?word|recovery phrase|seed phrase|private key|(?:verification|security|2fa|two-factor|one-time|authentication|confirmation|[46]-digit|(?:four|six)-digit) (?:code|password|pin)|2fa|otp)`;
/** Secrets nobody else can have, so "the code" is enough and "your" is not needed. */
const OWN_ONLY = `(?:recovery phrase|seed phrase|private key|(?:verification|security|2fa|two-factor|one-time|authentication|[46]-digit|(?:four|six)-digit) (?:code|pin)|2fa code|otp|code (?:we |that was |you )?(?:just )?(?:sent|texted|emailed|received|got))`;
const ASK = `(?:send|share|enter|re-?enter|type|confirm|verify|validate|provide|give|submit|reply(?: back)? with|respond with|dm|forward|text|email|paste|tell|update|reset|need|require|what(?:'s| is))`;
const GAP = `(?:[^.!?;]{0,45}?)`;
const WORDS = String.raw`(?:[\w'’-]+ ){0,3}?`;

const REQUESTS = [
  // "enter your Instagram password", "we need your login details", "reply with your username and password"
  new RegExp(`\\b${ASK}\\b${GAP}\\byour ${WORDS}${SECRET}\\b`, "i"),
  // "send us the 6-digit code", "paste the recovery phrase"
  new RegExp(`\\b${ASK}\\b${GAP}\\b${OWN_ONLY}\\b`, "i"),
  // "your password is required", "your login details are needed"
  new RegExp(`\\byour ${WORDS}${SECRET} (?:is|are|will be) (?:required|needed)\\b`, "i"),
  // "log in to verify / claim / keep your page"
  /\b(?:log|sign)[ -]?in\b[^.!?]{0,60}?\bto (?:verify|confirm|secure|restore|recover|claim|appeal|unlock|keep|avoid)\b/i,
  // "verify your account", "confirm your creator account" (not the account manager, handle or bank account)
  /\b(?:verify|secure|restore|recover|re-?activate|confirm) your (?:(?!bank\b)[a-z]+ ){0,2}?account\b(?! (?:manager|handle|name|rep|executive|number|details|team))/i,
];

/** The sentence says not to do it, or the sender is the one handing something over. */
const NOT_A_REQUEST = /(?<!\bif you (?:do )?)\b(?:never|not|don't|do not|won't|will not|no need to|without)\s+(?:[a-z]+\s+){0,3}?(?:ask|send|share|enter|need|require|provide|give)\w*|\bno (?:password|log-?in|sign-?up)\b|\b(?:we|i)(?:'ll|'ve| will| can| have| just)?\s+(?:send|share|email|give|forward|text)(?:ing|ed)?\s+(?:you\s+)?(?:over\s+)?(?:the|a|your)\b/i;

/** The sentence that asks for the reader's credentials, or null. */
export function credentialRequest(subject: string, body: string): string | null {
  for (const s of sentences(subject, body)) {
    if (NOT_A_REQUEST.test(s)) continue;
    if (REQUESTS.some((p) => p.test(s))) return s;
  }
  return null;
}
