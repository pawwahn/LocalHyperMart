const DRAFT_KEY = 'hlm.delivery.loginDraft';

export type LoginDraft = {
  phone: string;
  password: string;
};

export function readLoginDraft(): LoginDraft | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const row = JSON.parse(raw) as Partial<LoginDraft>;
    return {
      phone: row.phone ?? '',
      password: row.password ?? '',
    };
  } catch {
    return null;
  }
}

export function writeLoginDraft(draft: LoginDraft) {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    /* storage blocked */
  }
}

export function clearLoginDraft() {
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    /* storage blocked */
  }
}