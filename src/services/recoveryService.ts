import { SecurityQuestionItem } from '../types';

export const SECURITY_QUESTIONS: readonly string[] = [
  '¿Cuál es el nombre de tu primera mascota?',
  '¿En qué ciudad o pueblo naciste?',
  '¿Cuál es el segundo nombre de tu mamá?',
  '¿Cuál fue tu primer trabajo o negocio?',
  '¿Cómo se llamaba tu escuela primaria?',
  '¿Cuál es tu comida favorita?',
];

const RECOVERY_SALT = 'MN_POS_2026_RECOVERY_V1';

export function normalizeSecurityAnswer(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

function hashSegment(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i * 17), 0x85ebca6b) >>> 0;
  }
  const hex1 = h1.toString(16).toUpperCase().padStart(8, '0').slice(0, 4);
  const hex2 = h2.toString(16).toUpperCase().padStart(8, '0').slice(0, 4);
  return `${hex1}-${hex2}`;
}

export function hashSecurityAnswer(raw: string): string {
  const norm = normalizeSecurityAnswer(raw);
  return hashSegment(`${RECOVERY_SALT}:ANS:${norm}`);
}

export function computeStaffPinSignature(
  staffId: string,
  pin: string,
  role: string
): string {
  return hashSegment(`${RECOVERY_SALT}:SHIFT:${staffId}:${pin}:${role}`);
}

export function encodeSecurityQuestions(
  entries: Array<{ question: string; answer: string }>
): string {
  const valid: SecurityQuestionItem[] = [];
  for (const item of entries) {
    const q = item.question.trim();
    const norm = normalizeSecurityAnswer(item.answer);
    if (q && norm.length >= 1) {
      valid.push({
        question: q,
        answerHash: hashSecurityAnswer(norm),
      });
    }
    if (valid.length >= 2) break;
  }
  if (valid.length === 0) return '';
  return JSON.stringify(valid);
}

export function parseSecurityQuestions(recoveryData?: string): SecurityQuestionItem[] {
  if (!recoveryData || !recoveryData.trim()) return [];
  try {
    const parsed = JSON.parse(recoveryData);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (x): x is SecurityQuestionItem =>
          Boolean(x) &&
          typeof x.question === 'string' &&
          x.question.trim().length > 0 &&
          typeof x.answerHash === 'string' &&
          x.answerHash.trim().length > 0
      )
      .slice(0, 2);
  } catch {
    return [];
  }
}

export function verifySecurityAnswers(
  questions: SecurityQuestionItem[],
  userAnswers: string[]
): boolean {
  if (questions.length === 0) return false;
  return questions.every((q, idx) => {
    const attempt = userAnswers[idx] || '';
    if (!normalizeSecurityAnswer(attempt)) return false;
    return hashSecurityAnswer(attempt) === q.answerHash;
  });
}

export function generateCreatorRecoveryCode(deviceCode: string): string {
  const cleanCode = deviceCode.trim().toUpperCase();
  const epochDay = Math.floor(Date.now() / 86400000)
    .toString(36)
    .toUpperCase()
    .padStart(4, '0');
  const sig = hashSegment(`${RECOVERY_SALT}:CREATOR_RESET:${cleanCode}:${epochDay}`);
  return `REC-${epochDay}-${sig}`;
}

export function verifyCreatorRecoveryCode(deviceCode: string, rawCode: string): boolean {
  const cleanCode = deviceCode.trim().toUpperCase();
  const code = rawCode.trim().toUpperCase();
  if (!cleanCode || !code.startsWith('REC-')) return false;

  const parts = code.split('-');
  if (parts.length !== 4) return false;
  const epochDayStr = parts[1];
  const sigPart = `${parts[2]}-${parts[3]}`;
  const expectedSig = hashSegment(`${RECOVERY_SALT}:CREATOR_RESET:${cleanCode}:${epochDayStr}`);
  if (sigPart !== expectedSig) return false;

  const issuedDay = parseInt(epochDayStr, 36);
  const currentDay = Math.floor(Date.now() / 86400000);
  return Number.isFinite(issuedDay) && currentDay - issuedDay >= -1 && currentDay - issuedDay <= 3;
}
