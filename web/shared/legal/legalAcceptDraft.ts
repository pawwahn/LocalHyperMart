const DRAFT_KEY = 'hlm.legal.acceptDraft';

export type LegalAcceptDraft = {
  accepted: boolean;
  termsRead: boolean;
  legalVersion: number;
};

export function readLegalAcceptDraft(): LegalAcceptDraft | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const row = JSON.parse(raw) as Partial<LegalAcceptDraft>;
    return {
      accepted: row.accepted === true,
      termsRead: row.termsRead === true,
      legalVersion: Number(row.legalVersion) || 1,
    };
  } catch {
    return null;
  }
}

export function writeLegalAcceptDraft(draft: LegalAcceptDraft) {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    /* storage blocked */
  }
}

export function clearLegalAcceptDraft() {
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    /* storage blocked */
  }
}