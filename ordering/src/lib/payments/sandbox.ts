import type { PaymentProvider } from "@/lib/payments/types"

/**
 * Simulated gateway for local testing. The customer is sent to /pay/[paymentId],
 * which mimics the FPX bank picker / DuitNow QR / e-wallet approval and then
 * calls /api/payments/[id]/simulate. Replace with a real gateway (Billplz,
 * iPay88, Razer MS, Stripe FPX...) by implementing PaymentProvider.
 */
export const sandboxProvider: PaymentProvider = {
  id: "sandbox",
  methods: ["FPX", "DUITNOW_QR", "TNG_EWALLET", "GRABPAY"],
  async initiate(_order, payment) {
    return { kind: "redirect", url: `/pay/${payment.id}` }
  },
}
