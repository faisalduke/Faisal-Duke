import type { Order, Payment, PaymentMethod } from "@prisma/client"

export type InitiateResult =
  | { kind: "redirect"; url: string } // send the customer to a gateway page
  | { kind: "none" } // e.g. COD: nothing to pay now

export interface PaymentProvider {
  readonly id: string
  readonly methods: readonly PaymentMethod[]
  initiate(order: Order, payment: Payment): Promise<InitiateResult>
}

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  FPX: "FPX Online Banking",
  DUITNOW_QR: "DuitNow QR",
  TNG_EWALLET: "Touch 'n Go eWallet",
  GRABPAY: "GrabPay",
  COD: "Cash on Delivery",
}

export const PAYMENT_METHOD_HINT: Record<PaymentMethod, string> = {
  FPX: "Maybank2u, CIMB Clicks, Public Bank & more",
  DUITNOW_QR: "Scan with any banking or e-wallet app",
  TNG_EWALLET: "Pay with your TNG eWallet balance",
  GRABPAY: "Pay with GrabPay wallet",
  COD: "Pay the rider in cash on arrival",
}

/** Banks shown on the sandbox FPX screen (code, name). */
export const FPX_BANKS: [string, string][] = [
  ["MB2U0227", "Maybank2u"],
  ["BCBB0235", "CIMB Clicks"],
  ["PBB0233", "Public Bank"],
  ["RHB0218", "RHB Now"],
  ["HLB0224", "Hong Leong Connect"],
  ["AMBB0209", "AmBank"],
  ["BIMB0340", "Bank Islam"],
  ["BSN0601", "BSN"],
]
