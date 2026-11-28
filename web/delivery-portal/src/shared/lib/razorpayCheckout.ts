export type GatewayCheckout = {
  keyId?: string | null;
  gateway?: string | null;
  gatewayOrderId: string;
  paymentSessionId?: string | null;
  redirectUrl?: string | null;
  amountPaise?: number;
  currency?: string;
  name?: string;
  description?: string | null;
  prefillContact?: string | null;
};

export type RazorpaySuccess = {
  razorpayPaymentId: string;
  razorpayOrderId: string;
  razorpaySignature: string;
};

export class CheckoutDismissedError extends Error {
  constructor() {
    super('Payment window closed');
    this.name = 'CheckoutDismissedError';
  }
}

let loading: Promise<void> | null = null;

function loadCheckoutScript(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loading = null;
      reject(new Error('Could not load Razorpay checkout'));
    };
    document.head.appendChild(script);
  });
  return loading;
}

export async function openRazorpayCheckout(
  checkout: GatewayCheckout,
  prefill?: { contact?: string; name?: string },
): Promise<RazorpaySuccess> {
  if (!checkout.gatewayOrderId || !checkout.keyId) {
    throw new Error('Online checkout is not ready');
  }
  await loadCheckoutScript();
  if (!window.Razorpay) {
    throw new Error('Razorpay unavailable');
  }
  return new Promise<RazorpaySuccess>((resolve, reject) => {
    const rz = new window.Razorpay!({
      key: checkout.keyId,
      order_id: checkout.gatewayOrderId,
      amount: checkout.amountPaise,
      currency: checkout.currency ?? 'INR',
      name: checkout.name ?? 'KoyaKart',
      description: checkout.description ?? 'Driver subscription',
      prefill: { contact: prefill?.contact, name: prefill?.name },
      theme: { color: '#009111' },
      handler(response: {
        razorpay_payment_id: string;
        razorpay_order_id: string;
        razorpay_signature: string;
      }) {
        resolve({
          razorpayPaymentId: response.razorpay_payment_id,
          razorpayOrderId: response.razorpay_order_id,
          razorpaySignature: response.razorpay_signature,
        });
      },
      modal: { ondismiss: () => reject(new CheckoutDismissedError()) },
    });
    rz.open();
  });
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}