/** Label for buttons that trigger an SMS/app OTP send. */
export function otpSendButtonLabel(opts: {
  sending?: boolean;
  onCooldown: boolean;
  remainingSec: number;
}): string {
  if (opts.sending) return 'Sending…';
  if (opts.onCooldown) return `Send OTP (${opts.remainingSec}s)`;
  return 'Send OTP';
}