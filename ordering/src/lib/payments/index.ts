import type { PaymentMethod } from "@prisma/client"
import { db } from "@/lib/db"
import { HttpError } from "@/lib/api"
import { transitionOrderTx } from "@/lib/orders/service"
import { codProvider } from "@/lib/payments/cod"
import { sandboxProvider } from "@/lib/payments/sandbox"
import type { PaymentProvider } from "@/lib/payments/types"

const providers: PaymentProvider[] = [sandboxProvider, codProvider]

export function providerFor(method: PaymentMethod): PaymentProvider {
  const p = providers.find((x) => x.methods.includes(method))
  if (!p) throw new Error(`No payment provider for ${method}`)
  return p
}

/** Gateway callback: marks a payment as paid/failed and moves the order on. */
export async function completePayment(paymentId: string, outcome: "success" | "fail", extra: { bankCode?: string } = {}) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${paymentId} FOR UPDATE`
    const payment = await tx.payment.findUnique({ where: { id: paymentId }, include: { order: true } })
    if (!payment) throw new HttpError(404, "Payment not found")
    if (payment.status !== "PENDING") return payment.order // idempotent
    const providerRef = `SBX${Date.now().toString(36).toUpperCase()}`
    if (outcome === "success") {
      await tx.payment.update({ where: { id: paymentId }, data: { status: "PAID", providerRef, bankCode: extra.bankCode } })
      return transitionOrderTx(tx, payment.orderId, "PLACED", {
        actor: "system",
        data: { paymentStatus: "PAID" },
        payload: { paymentId, providerRef },
      })
    }
    await tx.payment.update({ where: { id: paymentId }, data: { status: "FAILED", providerRef, bankCode: extra.bankCode } })
    return transitionOrderTx(tx, payment.orderId, "PAYMENT_FAILED", {
      actor: "system",
      data: { paymentStatus: "FAILED" },
      payload: { paymentId },
    })
  })
}

/** Lets a customer retry after a failed payment (optionally with another method). */
export async function retryPayment(orderId: string, method: PaymentMethod) {
  return db.$transaction(async (tx) => {
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } })
    if (order.status !== "PAYMENT_FAILED" && order.status !== "PENDING_PAYMENT") {
      throw new HttpError(409, "This order does not need payment.")
    }
    const shop = await tx.shopSettings.findUniqueOrThrow({ where: { id: 1 } })
    if (!shop.enabledPaymentMethods.includes(method)) throw new HttpError(422, "That payment method is not available.")
    if (method === "COD") {
      await tx.payment.create({ data: { orderId, method, provider: "cod", status: "COD_PENDING", amountSen: order.totalSen } })
      if (order.status === "PAYMENT_FAILED") {
        await transitionOrderTx(tx, orderId, "PENDING_PAYMENT", { actor: "customer" })
      }
      await transitionOrderTx(tx, orderId, "PLACED", {
        actor: "customer",
        data: { paymentMethod: "COD", paymentStatus: "COD_PENDING" },
      })
      return { kind: "none" as const }
    }
    const payment = await tx.payment.create({
      data: { orderId, method, provider: providerFor(method).id, amountSen: order.totalSen },
    })
    if (order.status === "PAYMENT_FAILED") {
      await transitionOrderTx(tx, orderId, "PENDING_PAYMENT", {
        actor: "customer",
        data: { paymentMethod: method, paymentStatus: "PENDING" },
      })
    } else {
      await tx.order.update({ where: { id: orderId }, data: { paymentMethod: method } })
    }
    return providerFor(method).initiate(order, payment)
  })
}
