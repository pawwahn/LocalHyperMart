import { useCallback, useEffect, useMemo, useState } from 'react';

export const OTP_SEND_COOLDOWN_MS = 30_000;

export function useOtpSendCooldown(cooldownMs = OTP_SEND_COOLDOWN_MS) {
  const [untilMs, setUntilMs] = useState(0);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (untilMs <= Date.now()) return;
    const id = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, [untilMs]);

  const remainingSec = useMemo(() => {
    if (untilMs <= Date.now()) return 0;
    return Math.max(1, Math.ceil((untilMs - Date.now()) / 1000));
  }, [untilMs, tick]);

  const onCooldown = remainingSec > 0;

  const start = useCallback(() => {
    setUntilMs(Date.now() + cooldownMs);
  }, [cooldownMs]);

  const reset = useCallback(() => {
    setUntilMs(0);
  }, []);

  return { remainingSec, onCooldown, start, reset };
}