const DRAFT_KEY = 'hlm.superadmin.vendorAddDraft';

export type VendorAddDraft = {
  showAdd: boolean;
  townId: string;
  serviceId: string;
  serviceFor: string;
  businessName: string;
  ownerName: string;
  phone: string;
  shopName: string;
  address: string;
  gstNumber: string;
  fssaiNumber: string;
  bankAccount: string;
  ifsc: string;
  vendorTermsAcknowledged: boolean;
  vendorTermsRead: boolean;
  acknowledgedLegalVersion: number;
};

export function readVendorAddDraft(): VendorAddDraft | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const row = JSON.parse(raw) as Partial<VendorAddDraft>;
    return {
      showAdd: row.showAdd === true,
      townId: row.townId ?? '',
      serviceId: row.serviceId ?? '',
      serviceFor: row.serviceFor ?? '',
      businessName: row.businessName ?? '',
      ownerName: row.ownerName ?? '',
      phone: row.phone ?? '',
      shopName: row.shopName ?? '',
      address: row.address ?? '',
      gstNumber: row.gstNumber ?? '',
      fssaiNumber: row.fssaiNumber ?? '',
      bankAccount: row.bankAccount ?? '',
      ifsc: row.ifsc ?? '',
      vendorTermsAcknowledged: row.vendorTermsAcknowledged === true,
      vendorTermsRead: row.vendorTermsRead === true,
      acknowledgedLegalVersion:
        typeof row.acknowledgedLegalVersion === 'number' && row.acknowledgedLegalVersion > 0
          ? row.acknowledgedLegalVersion
          : 1,
    };
  } catch {
    return null;
  }
}

export function writeVendorAddDraft(draft: VendorAddDraft) {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    /* storage blocked */
  }
}

export function clearVendorAddDraft() {
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    /* storage blocked */
  }
}