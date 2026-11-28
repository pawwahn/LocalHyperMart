const DRAFT_KEY = 'hlm.buyer.registerDraft';

export type RegisterDraft = {
  firstName: string;
  lastName: string;
  phone: string;
  password: string;
  referralCode: string;
  otp: string;
  acceptedTerms: boolean;
  termsRead: boolean;
  registerOtpSent: boolean;
};

export function readRegisterDraft(): RegisterDraft | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const row = JSON.parse(raw) as Partial<RegisterDraft>;
    return {
      firstName: row.firstName ?? '',
      lastName: row.lastName ?? '',
      phone: row.phone ?? '',
      password: row.password ?? '',
      referralCode: row.referralCode ?? '',
      otp: row.otp ?? '',
      acceptedTerms: row.acceptedTerms === true,
      termsRead: row.termsRead === true,
      registerOtpSent: row.registerOtpSent === true,
    };
  } catch {
    return null;
  }
}

export function writeRegisterDraft(draft: RegisterDraft) {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    /* storage blocked */
  }
}

export function clearRegisterDraft() {
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    /* storage blocked */
  }
}