import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PortalShell } from '@/shared/layout/PortalShell';
import { useAuth } from '@/shared/auth/AuthContext';
import { Banner, Button } from '@/shared/ui';
import { findCustomerByPhone, type CustomerProfile } from '@/features/customers/api/customersApi';
import { listTowns, type TownVm } from '@/features/towns/api/townsApi';
import {
  HOME_SERVICE_SKILLS,
  UPI_APPS,
  createServiceTechnician,
  type HomeServiceSkillCode,
  type UpiAppCode,
} from '../api/homeServicesApi';
import '../components/TechnicianAdminPanel.css';

function shortTown(name: string) {
  return name.replace(/\s*\(.*\)\s*$/, '').replace(/,\s*Andhra Pradesh$/i, '').trim() || name;
}

function personName(user: CustomerProfile) {
  return [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
}

export function TechnicianRegisterPage() {
  const { session } = useAuth();
  const token = session?.accessToken ?? '';
  const navigate = useNavigate();
  const [towns, setTowns] = useState<TownVm[]>([]);
  const [townId, setTownId] = useState('');
  const [phone, setPhone] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [skills, setSkills] = useState<HomeServiceSkillCode[]>([]);
  const [password, setPassword] = useState('');
  const [aadhaar, setAadhaar] = useState('');
  const [bankAccount, setBankAccount] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [upiPhone, setUpiPhone] = useState('');
  const [upiApps, setUpiApps] = useState<UpiAppCode[]>([]);
  const [lookup, setLookup] = useState<CustomerProfile | null>(null);
  const [lookupMiss, setLookupMiss] = useState(false);
  const [nameTouched, setNameTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    void listTowns(token)
      .then((list) => {
        setTowns(list);
        const nrt = list.find((t) => /narsaraopet/i.test(t.displayName)) ?? list[0];
        if (nrt) setTownId((prev) => prev || nrt.id);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load towns'));
  }, [token]);

  useEffect(() => {
    const digits = phone.replace(/\D/g, '').slice(-10);
    setLookup(null);
    setLookupMiss(false);
    if (!token || digits.length !== 10) return;
    const handle = window.setTimeout(() => {
      void findCustomerByPhone(token, digits)
        .then((user) => {
          setLookup(user);
          const name = personName(user);
          if (name && !nameTouched) setDisplayName(name);
        })
        .catch(() => {
          setLookupMiss(true);
          if (!nameTouched) setDisplayName('');
        });
    }, 280);
    return () => window.clearTimeout(handle);
  }, [phone, token, nameTouched]);

  function toggleSkill(code: HomeServiceSkillCode) {
    setSkills((prev) => (prev.includes(code) ? prev.filter((s) => s !== code) : [...prev, code]));
  }

  function toggleUpiApp(code: UpiAppCode) {
    setUpiApps((prev) => (prev.includes(code) ? prev.filter((s) => s !== code) : [...prev, code]));
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    const digits = phone.replace(/\D/g, '').slice(-10);
    if (digits.length !== 10) {
      setError('Enter the technician’s 10-digit login phone');
      return;
    }
    if (!townId) {
      setError('Pick a town');
      return;
    }
    if (!displayName.trim()) {
      setError('Enter a display name');
      return;
    }
    if (lookupMiss && password.trim().length < 8) {
      setError('New phone: set a login password of at least 8 characters');
      return;
    }
    if (skills.length === 0) {
      setError('Tick the technician skillset before registering');
      return;
    }
    if (!/^\d{12}$/.test(aadhaar.trim())) {
      setError('Aadhaar must be 12 digits');
      return;
    }
    const bank = bankAccount.trim();
    const ifscCode = ifsc.trim().toUpperCase();
    if (bank && !/^\d{9,18}$/.test(bank)) {
      setError('Bank account must be 9 to 18 digits');
      return;
    }
    if (ifscCode && !/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/.test(ifscCode)) {
      setError('Enter a valid IFSC');
      return;
    }
    if (Boolean(bank) !== Boolean(ifscCode)) {
      setError('Enter both bank account and IFSC, or leave both blank');
      return;
    }
    const upiDigits = upiPhone.replace(/\D/g, '').slice(-10);
    if (upiPhone.trim() && !/^[6-9]\d{9}$/.test(upiDigits)) {
      setError('UPI phone must be a 10-digit mobile');
      return;
    }
    if (upiDigits && upiApps.length === 0) {
      setError('Pick at least one UPI app');
      return;
    }
    if (!upiDigits && upiApps.length > 0) {
      setError('Enter the UPI phone number');
      return;
    }
    if (!bank && !upiDigits) {
      setError('Add UPI phone and an app, or bank account and IFSC');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await createServiceTechnician(token, {
        phone: digits,
        password: lookupMiss ? password.trim() : undefined,
        townId,
        displayName: displayName.trim(),
        skills,
        aadhaarNumber: aadhaar.trim(),
        bankAccount: bank || undefined,
        ifsc: ifscCode || undefined,
        upiPhone: upiDigits || undefined,
        upiApps: upiApps.length ? upiApps : undefined,
      });
      navigate(
        `/home-services?tab=technicians&registered=${encodeURIComponent(created.displayName)}`,
        { replace: true },
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not register technician');
    } finally {
      setBusy(false);
    }
  }

  return (
    <PortalShell title="Register technician" subtitle="KYC, login, and skillset — then approve from the roster">
      <div className="hs-tech">
        {error ? <Banner tone="danger">{error}</Banner> : null}

        <div className="hs-tech-reg-bar">
          <Link className="hs-tech-back" to="/home-services?tab=technicians">
            ← Roster
          </Link>
          <span className="hs-tech-reg-hint">New phones get a login here. Same phone can also be a buyer.</span>
        </div>

        <form className="hs-tech-card" onSubmit={(e) => void onCreate(e)}>
          <h2>Person</h2>
          <div className="hs-tech-reg-grid">
            <label className="hs-tech-field">
              Town
              <select value={townId} onChange={(e) => setTownId(e.target.value)}>
                {towns.map((t) => (
                  <option key={t.id} value={t.id}>
                    {shortTown(t.displayName)}
                  </option>
                ))}
              </select>
            </label>
            <label className="hs-tech-field">
              Login phone
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                inputMode="tel"
                autoComplete="tel"
                placeholder="10-digit phone"
              />
            </label>
            <label className="hs-tech-field">
              Display name
              <input
                value={displayName}
                onChange={(e) => {
                  setNameTouched(true);
                  setDisplayName(e.target.value);
                }}
                placeholder="Shown on jobs"
              />
            </label>
            {lookupMiss ? (
              <label className="hs-tech-field">
                Login password
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  placeholder="Min 8 characters"
                />
              </label>
            ) : null}
          </div>
          {lookup ? (
            <p className="hs-tech-lookup ok">
              Existing login: {personName(lookup) || lookup.phone}
              {lookup.roles?.length ? ` · ${lookup.roles.join(', ')}` : ''}
            </p>
          ) : null}
          {lookupMiss ? (
            <p className="hs-tech-lookup bad">No login yet — password creates this technician’s account.</p>
          ) : null}

          <h2>KYC</h2>
          <p className="hs-tech-kyc-hint">Bank is optional. Add UPI phone and apps, or bank account and IFSC.</p>
          <div className="hs-tech-kyc">
            <label className="hs-tech-field">
              Aadhaar
              <input
                value={aadhaar}
                onChange={(e) => setAadhaar(e.target.value.replace(/\D/g, '').slice(0, 12))}
                inputMode="numeric"
                placeholder="12 digits"
              />
            </label>
            <label className="hs-tech-field">
              Bank account (optional)
              <input
                value={bankAccount}
                onChange={(e) => setBankAccount(e.target.value.replace(/\D/g, '').slice(0, 18))}
                inputMode="numeric"
                placeholder="9–18 digits"
              />
            </label>
            <label className="hs-tech-field">
              IFSC (optional)
              <input
                value={ifsc}
                onChange={(e) => setIfsc(e.target.value.toUpperCase().slice(0, 11))}
                placeholder="SBIN0001234"
              />
            </label>
            <label className="hs-tech-field">
              UPI phone
              <input
                value={upiPhone}
                onChange={(e) => setUpiPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                inputMode="tel"
                placeholder="10-digit UPI mobile"
              />
            </label>
          </div>
          <div>
            <p className="hs-tech-skill-label">UPI apps — tick every app they use</p>
            <div className="hs-tech-skills" role="group" aria-label="UPI apps">
              {UPI_APPS.map((app) => (
                <button
                  key={app.code}
                  type="button"
                  className="hs-tech-skill"
                  aria-pressed={upiApps.includes(app.code)}
                  onClick={() => toggleUpiApp(app.code)}
                >
                  {app.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <h2>Skillset</h2>
            <p className="hs-tech-skill-label">Tick every job they can take. Only ticked skills get invites.</p>
            <div className="hs-tech-skills" role="group" aria-label="Skillset">
              {HOME_SERVICE_SKILLS.map((s) => (
                <button
                  key={s.code}
                  type="button"
                  className="hs-tech-skill"
                  aria-pressed={skills.includes(s.code)}
                  onClick={() => toggleSkill(s.code)}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div className="hs-tech-reg-actions">
            <Button type="submit" disabled={busy} style={{ minHeight: 44 }}>
              {busy ? 'Registering…' : 'Register technician'}
            </Button>
            <Link className="hs-tech-back" to="/home-services?tab=technicians">
              Cancel
            </Link>
          </div>
        </form>
      </div>
    </PortalShell>
  );
}
