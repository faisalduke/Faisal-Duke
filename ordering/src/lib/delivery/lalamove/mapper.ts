import type { DispatchStatus } from "@prisma/client"

/** Lalamove v3 order status -> our DispatchStatus */
export function mapLalamoveStatus(status: string): DispatchStatus | null {
  switch (status) {
    case "ASSIGNING_DRIVER":
      return "ASSIGNING_DRIVER"
    case "ON_GOING":
      return "DRIVER_ASSIGNED"
    case "PICKED_UP":
      return "PICKED_UP"
    case "COMPLETED":
      return "COMPLETED"
    case "CANCELED":
    case "CANCELLED":
      return "CANCELLED"
    case "REJECTED":
      return "REJECTED"
    case "EXPIRED":
      return "EXPIRED"
    default:
      return null
  }
}

export function toLalamoveStatus(status: DispatchStatus): string {
  return status === "DRIVER_ASSIGNED" ? "ON_GOING" : status === "CANCELLED" ? "CANCELED" : status
}

/** "12.40" (MYR) -> 1240 sen */
export function myrToSen(value: string | number): number {
  return Math.round(Number(value) * 100)
}
