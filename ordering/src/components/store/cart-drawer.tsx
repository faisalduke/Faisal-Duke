"use client"

import Link from "next/link"
import { Minus, Plus, ShoppingBag, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { formatRM } from "@/lib/money"
import { cartCount, cartSubtotal, useCart } from "@/stores/cart"
import { useHydrated } from "@/lib/client/use-hydrated"

export function CartDrawer({
  open,
  onOpenChange,
  minOrderSen,
  isOpen,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  minOrderSen: number
  isOpen: boolean
}) {
  const { lines, setQty, remove } = useCart()
  const subtotal = cartSubtotal(lines)
  const short = Math.max(0, minOrderSen - subtotal)

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 sm:max-w-md">
        <SheetHeader className="border-b">
          <SheetTitle>Your order</SheetTitle>
          <SheetDescription>{cartCount(lines)} item(s)</SheetDescription>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto">
          {lines.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center text-muted-foreground">
              <ShoppingBag className="size-10" />
              <p>Your cart is empty. Jom pilih makanan!</p>
            </div>
          ) : (
            <ul className="divide-y">
              {lines.map((l) => (
                <li key={l.key} className="flex gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{l.name}</p>
                    {l.optionLabels.length > 0 && <p className="text-sm text-muted-foreground">{l.optionLabels.join(", ")}</p>}
                    {l.remarks && <p className="text-sm text-muted-foreground italic">“{l.remarks}”</p>}
                    <div className="mt-2 flex items-center gap-2">
                      <div className="flex items-center rounded-full border">
                        <Button variant="ghost" size="icon-sm" className="rounded-full" aria-label="Decrease" onClick={() => setQty(l.key, l.quantity - 1)}>
                          <Minus />
                        </Button>
                        <span className="w-6 text-center text-sm font-semibold tabular-nums">{l.quantity}</span>
                        <Button variant="ghost" size="icon-sm" className="rounded-full" aria-label="Increase" onClick={() => setQty(l.key, l.quantity + 1)}>
                          <Plus />
                        </Button>
                      </div>
                      <Button variant="ghost" size="icon-sm" aria-label="Remove" onClick={() => remove(l.key)}>
                        <Trash2 className="text-muted-foreground" />
                      </Button>
                    </div>
                  </div>
                  <p className="font-semibold tabular-nums">{formatRM(l.unitPriceSen * l.quantity)}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="space-y-3 border-t p-4">
          <div className="flex justify-between text-base font-semibold">
            <span>Subtotal</span>
            <span className="tabular-nums">{formatRM(subtotal)}</span>
          </div>
          <p className="text-xs text-muted-foreground">Delivery fee, packaging and SST are calculated at checkout.</p>
          {short > 0 && lines.length > 0 && (
            <p className="rounded-md bg-accent px-3 py-2 text-sm">Add {formatRM(short)} more to reach the minimum order.</p>
          )}
          <Button asChild={lines.length > 0 && short === 0 && isOpen} className="h-11 w-full rounded-full text-base" disabled={!lines.length || short > 0 || !isOpen}>
            {lines.length > 0 && short === 0 && isOpen ? <Link href="/checkout">Checkout</Link> : <span>{isOpen ? "Checkout" : "Shop is closed"}</span>}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}

export function CartBar({ onOpen }: { onOpen: () => void }) {
  const lines = useCart((s) => s.lines)
  const hydrated = useHydrated()
  if (!hydrated || lines.length === 0) return null
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 p-3 sm:p-4">
      <Button onClick={onOpen} className="mx-auto flex h-14 w-full max-w-xl justify-between rounded-full px-6 text-base shadow-lg">
        <span className="flex items-center gap-2">
          <span className="flex size-7 items-center justify-center rounded-full bg-primary-foreground/20 text-sm">{cartCount(lines)}</span>
          View cart
        </span>
        <span className="tabular-nums">{formatRM(cartSubtotal(lines))}</span>
      </Button>
    </div>
  )
}
