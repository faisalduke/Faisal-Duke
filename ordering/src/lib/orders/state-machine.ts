import type { DispatchStatus, OrderStatus } from "@prisma/client"

export const ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING_PAYMENT: ["PLACED", "PAYMENT_FAILED", "CANCELLED"],
  PAYMENT_FAILED: ["PENDING_PAYMENT", "CANCELLED"],
  PLACED: ["CONFIRMED", "REJECTED", "CANCELLED"],
  CONFIRMED: ["PREPARING", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY", "CANCELLED"],
  PREPARING: ["READY_FOR_PICKUP", "OUT_FOR_DELIVERY", "CANCELLED"],
  READY_FOR_PICKUP: ["OUT_FOR_DELIVERY", "CANCELLED"],
  OUT_FOR_DELIVERY: ["DELIVERED"],
  DELIVERED: [],
  REJECTED: [],
  CANCELLED: [],
}

export const DISPATCH_TRANSITIONS: Record<DispatchStatus, readonly DispatchStatus[]> = {
  QUOTED: ["ASSIGNING_DRIVER", "DRIVER_ASSIGNED", "EXPIRED", "CANCELLED"],
  ASSIGNING_DRIVER: ["DRIVER_ASSIGNED", "CANCELLED", "REJECTED", "EXPIRED", "FAILED"],
  // Lalamove may re-assign a driver, which sends the order back to ASSIGNING_DRIVER
  DRIVER_ASSIGNED: ["ASSIGNING_DRIVER", "PICKED_UP", "CANCELLED", "FAILED"],
  PICKED_UP: ["COMPLETED", "FAILED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
  REJECTED: [],
  EXPIRED: [],
  FAILED: [],
}

export const TERMINAL_DISPATCH: readonly DispatchStatus[] = ["COMPLETED", "CANCELLED", "REJECTED", "EXPIRED", "FAILED"]
export const FAILED_DISPATCH: readonly DispatchStatus[] = ["CANCELLED", "REJECTED", "EXPIRED", "FAILED"]

/** Order statuses from which the shop may request a rider. */
export const DISPATCHABLE: readonly OrderStatus[] = ["CONFIRMED", "PREPARING", "READY_FOR_PICKUP"]

export function canTransitionOrder(from: OrderStatus, to: OrderStatus) {
  return ORDER_TRANSITIONS[from].includes(to)
}
export function canTransitionDispatch(from: DispatchStatus, to: DispatchStatus) {
  return from === to || DISPATCH_TRANSITIONS[from].includes(to)
}

/** Timestamp column stamped when an order enters a status. */
export const STATUS_TIMESTAMP: Partial<Record<OrderStatus, "placedAt" | "confirmedAt" | "preparingAt" | "readyAt" | "pickedUpAt" | "deliveredAt">> = {
  PLACED: "placedAt",
  CONFIRMED: "confirmedAt",
  PREPARING: "preparingAt",
  READY_FOR_PICKUP: "readyAt",
  OUT_FOR_DELIVERY: "pickedUpAt",
  DELIVERED: "deliveredAt",
}

// ───── Customer tracker ─────
export const TRACKER_STEPS = [
  "Order Placed",
  "Confirmed by Shop",
  "Preparing",
  "Rider Assigned",
  "Out for Delivery",
  "Delivered",
] as const

/**
 * Index into TRACKER_STEPS (0-5), the furthest of the kitchen and delivery
 * progress. -1 means not yet placed (awaiting payment).
 */
export function trackerStep(status: OrderStatus, activeDispatch?: DispatchStatus | null): number {
  const kitchen: Record<OrderStatus, number> = {
    PENDING_PAYMENT: -1,
    PAYMENT_FAILED: -1,
    PLACED: 0,
    CONFIRMED: 1,
    PREPARING: 2,
    READY_FOR_PICKUP: 2,
    OUT_FOR_DELIVERY: 4,
    DELIVERED: 5,
    REJECTED: 0,
    CANCELLED: 0,
  }
  const delivery = activeDispatch === "DRIVER_ASSIGNED" ? 3 : -1
  return Math.max(kitchen[status], delivery)
}

// ───── Merchant board ─────
export type BoardColumn = "NEW" | "PREPARING" | "READY" | "COMPLETED"
export const BOARD_COLUMNS: { key: BoardColumn; label: string }[] = [
  { key: "NEW", label: "New Orders" },
  { key: "PREPARING", label: "Preparing" },
  { key: "READY", label: "Ready / Rider Dispatched" },
  { key: "COMPLETED", label: "Completed" },
]

export function boardColumn(status: OrderStatus, hasActiveDispatch: boolean): BoardColumn | null {
  switch (status) {
    case "PLACED":
      return "NEW"
    case "CONFIRMED":
    case "PREPARING":
      return hasActiveDispatch ? "READY" : "PREPARING"
    case "READY_FOR_PICKUP":
    case "OUT_FOR_DELIVERY":
      return "READY"
    case "DELIVERED":
    case "REJECTED":
    case "CANCELLED":
      return "COMPLETED"
    default:
      return null // PENDING_PAYMENT / PAYMENT_FAILED are not shown to the shop
  }
}

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  PENDING_PAYMENT: "Awaiting payment",
  PAYMENT_FAILED: "Payment failed",
  PLACED: "New",
  CONFIRMED: "Confirmed",
  PREPARING: "Preparing",
  READY_FOR_PICKUP: "Ready for pickup",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
}

export const DISPATCH_STATUS_LABEL: Record<DispatchStatus, string> = {
  QUOTED: "Quoted",
  ASSIGNING_DRIVER: "Finding rider",
  DRIVER_ASSIGNED: "Rider assigned",
  PICKED_UP: "Picked up",
  COMPLETED: "Delivered",
  CANCELLED: "Cancelled",
  REJECTED: "Rejected",
  EXPIRED: "Expired",
  FAILED: "Failed",
}
