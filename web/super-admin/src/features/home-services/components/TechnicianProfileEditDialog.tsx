import { useEffect, useRef, useState, type ReactNode } from 'react';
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
  const [originalLoginPhone, setOriginalLoginPhone] = useState('');
  const [loginPhoneEditable, setLoginPhoneEditable] = useState(false);
  const [unlockPhoneConfirmOpen, setUnlockPhoneConfirmOpen] = useState(false);
  const loginPhoneClicks = useRef<{ count: number; timer: ReturnType<typeof setTimeout> | null }>({
    count: 0,
    timer: null,
  });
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
    const phoneDigits = (row.phone ?? '').replace(/\D/g, '').slice(-10);
    setLoginPhone(phoneDigits);
    setOriginalLoginPhone(phoneDigits);
    setLoginPhoneEditable(false);
    setUnlockPhoneConfirmOpen(false);
    loginPhoneClicks.current = { count: 0, timer: null };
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

  function tryUnlockLoginPhone() {
    if (loginPhoneEditable) return;
    loginPhoneClicks.current.count += 1;
    if (loginPhoneClicks.current.timer) clearTimeout(loginPhoneClicks.current.timer);
    if (loginPhoneClicks.current.count >= 3) {
      loginPhoneClicks.current.count = 0;
      setUnlockPhoneConfirmOpen(true);
      return;
    }
    loginPhoneClicks.current.timer = setTimeout(() => {
      loginPhoneClicks.current.count = 0;
      loginPhoneClicks.current.timer = null;
    }, 450);
  }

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
          className={loginPhoneEditable ? undefined : 'hs-tech-edit-locked'}
          value={loginPhone}
          readOnly={!loginPhoneEditable}
          onChange={(e) => setLoginPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
          onClick={() => tryUnlockLoginPhone()}
          onKeyDown={(e) => {
            if (!loginPhoneEditable) e.preventDefault();
          }}
          placeholder="10-digit mobile for sign-in"
          title={
            loginPhoneEditable
              ? 'Sign-in mobile for technician desk'
              : 'Read-only — triple-click to change login mobile'
          }
        />
        {!loginPhoneEditable ? (
          <span className="hs-tech-edit-hint">Read-only. Triple-click, then confirm, to edit.</span>
        ) : null}
      </label>
      <label className="hs-tech-field">
        Display name
        <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} autoFocus={!loginPhoneEditable} />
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
    <>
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
            skills,
            addressText: addressText.trim(),
            bankAccount: bankAccount.trim(),
            ifsc: ifsc.trim(),
            upiPhone: upiPhone.trim(),
            upiApps,
          };
          if (showTownPicker && townId) body.townId = townId;
          if (loginPhone !== originalLoginPhone) body.phone = loginPhone;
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
      <ConfirmDialog
        open={unlockPhoneConfirmOpen}
        zIndex={1400}
        title="Change login mobile?"
        description="This updates their delivery-portal sign-in number. Only continue if the current number is wrong."
        confirmLabel="Enable editing"
        cancelLabel="Cancel"
        danger={false}
        onConfirm={() => {
          setUnlockPhoneConfirmOpen(false);
          setLoginPhoneEditable(true);
        }}
        onClose={() => setUnlockPhoneConfirmOpen(false)}
      />
    </>
  );
}