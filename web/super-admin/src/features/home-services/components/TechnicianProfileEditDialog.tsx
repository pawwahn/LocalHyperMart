import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ConfirmDialog } from '@/shared/ui';
import type { TownVm } from '@/features/towns/api/townsApi';
import {
  HOME_SERVICE_SKILLS,
  UPI_APPS,
  updateServiceTechnician,
  type HomeServiceSkillCode,
  type ServiceTechnicianProfile,
} from '../api/homeServicesApi';

type Props = {
  open: boolean;
  row: ServiceTechnicianProfile | null;
  token: string;
  towns?: TownVm[];
  busy: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
  onError: (message: string | null) => void;
  setBusy: (id: string | null) => void;
};

function shortTown(name: string) {
  return name.replace(/\s*\(.*\)\s*$/, '').replace(/,\s*Andhra Pradesh$/i, '').trim() || name;
}

export function TechnicianProfileEditDialog({
  open,
  row,
  token,
  towns,
  busy,
  onClose,
  onSaved,
  onError,
  setBusy,
}: Props) {
  const [displayName, setDisplayName] = useState('');
  const [loginPhone, setLoginPhone] = useState('');
  const [townId, setTownId] = useState('');
  const [addressText, setAddressText] = useState('');
  const [skills, setSkills] = useState<HomeServiceSkillCode[]>([]);
  const [aadhaarNumber, setAadhaarNumber] = useState('');
  const [bankAccount, setBankAccount] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [upiPhone, setUpiPhone] = useState('');
  const [upiApps, setUpiApps] = useState<string[]>([]);

  useEffect(() => {
    if (!row) return;
    setDisplayName(row.displayName);
    setLoginPhone((row.phone ?? '').replace(/\D/g, '').slice(-10));
    setTownId(row.townId);
    setAddressText(row.addressText ?? '');
    setSkills(
      (row.skills ?? []).filter((s): s is HomeServiceSkillCode =>
        HOME_SERVICE_SKILLS.some((item) => item.code === s),
      ),
    );
    setAadhaarNumber((row.aadhaarNumber ?? '').replace(/\D/g, '').slice(0, 12));
    setBankAccount(row.bankAccount ?? '');
    setIfsc(row.ifsc ?? '');
    setUpiPhone(row.upiPhone ?? '');
    setUpiApps(row.upiApps ?? []);
  }, [row]);

  const showTownPicker = Boolean(towns?.length);

  const formBody: ReactNode = row ? (
    <div className="hs-tech-edit">
      <p className="hs-tech-edit-meta">
        Changes are logged under{' '}
        <Link to={`/home-services?tab=history&townId=${row.townId}`}>History → Technicians</Link>.
      </p>
      <label className="hs-tech-field">
        Login mobile
        <input
          inputMode="numeric"
          value={loginPhone}
          onChange={(e) => setLoginPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
          placeholder="10-digit mobile for sign-in"
          autoFocus
        />
      </label>
      <label className="hs-tech-field">
        Display name
        <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
      </label>
      {showTownPicker ? (
        <label className="hs-tech-field">
          Town
          <select value={townId} onChange={(e) => setTownId(e.target.value)}>
            {towns!.map((t) => (
              <option key={t.id} value={t.id}>
                {shortTown(t.displayName)}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label className="hs-tech-field">
        Service address
        <input value={addressText} onChange={(e) => setAddressText(e.target.value)} placeholder="Optional" />
      </label>
      <div className="hs-tech-skills" role="group" aria-label="Skills">
        {HOME_SERVICE_SKILLS.map((s) => (
          <button
            key={s.code}
            type="button"
            className="hs-tech-skill"
            aria-pressed={skills.includes(s.code)}
            onClick={() =>
              setSkills((prev) => (prev.includes(s.code) ? prev.filter((c) => c !== s.code) : [...prev, s.code]))
            }
          >
            {s.label}
          </button>
        ))}
      </div>
      <label className="hs-tech-field">
        Aadhaar (12 digits)
        <input
          inputMode="numeric"
          value={aadhaarNumber}
          onChange={(e) => setAadhaarNumber(e.target.value.replace(/\D/g, '').slice(0, 12))}
          placeholder={row.aadhaarMasked ?? '12 digits'}
        />
      </label>
      <div className="hs-tech-edit-payout">
        <span className="hs-tech-edit-section">UPI payout</span>
        <label className="hs-tech-field">
          UPI phone
          <input
            inputMode="numeric"
            value={upiPhone}
            onChange={(e) => setUpiPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
          />
        </label>
        <div className="hs-tech-skills" role="group" aria-label="UPI apps">
          {UPI_APPS.map((s) => (
            <button
              key={s.code}
              type="button"
              className="hs-tech-skill"
              aria-pressed={upiApps.includes(s.code)}
              onClick={() =>
                setUpiApps((prev) =>
                  prev.includes(s.code) ? prev.filter((c) => c !== s.code) : [...prev, s.code],
                )
              }
            >
              {s.label}
            </button>
          ))}
        </div>
        <span className="hs-tech-edit-section">Or bank</span>
        <label className="hs-tech-field">
          Bank account
          <input
            inputMode="numeric"
            value={bankAccount}
            onChange={(e) => setBankAccount(e.target.value.replace(/\D/g, '').slice(0, 18))}
          />
        </label>
        <label className="hs-tech-field">
          IFSC
          <input value={ifsc} onChange={(e) => setIfsc(e.target.value.toUpperCase().slice(0, 11))} />
        </label>
      </div>
    </div>
  ) : null;

  return (
    <ConfirmDialog
      open={open}
      title={row ? `Edit · ${row.displayName}` : 'Edit helper'}
      description={formBody}
      confirmLabel="Save"
      danger={false}
      busy={busy}
      confirmDisabled={!displayName.trim() || loginPhone.length !== 10 || skills.length === 0}
      onConfirm={() => {
        if (!token || !row || !displayName.trim() || loginPhone.length !== 10 || skills.length === 0) return;
        setBusy(row.id);
        onError(null);
        const body: Parameters<typeof updateServiceTechnician>[2] = {
          displayName: displayName.trim(),
          phone: loginPhone,
          skills,
          addressText: addressText.trim(),
          bankAccount: bankAccount.trim(),
          ifsc: ifsc.trim(),
          upiPhone: upiPhone.trim(),
          upiApps,
        };
        if (showTownPicker && townId) body.townId = townId;
        if (aadhaarNumber.length === 12) body.aadhaarNumber = aadhaarNumber;
        void updateServiceTechnician(token, row.id, body)
          .then(() => {
            onSaved(`${displayName.trim()} updated.`);
            onClose();
          })
          .catch((err) => onError(err instanceof Error ? err.message : 'Could not save'))
          .finally(() => setBusy(null));
      }}
      onClose={onClose}
    />
  );
}