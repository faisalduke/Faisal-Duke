import type { PaymentProvider } from "@/lib/payments/types"

export const codProvider: PaymentProvider = {
  id: "cod",
  methods: ["COD"],
  async initiate() {
    return { kind: "none" }
  },
}
