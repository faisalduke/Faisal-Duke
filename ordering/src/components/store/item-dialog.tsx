"use client"

import { useMemo, useState } from "react"
import { Minus, Plus } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { foodEmoji } from "@/lib/client/emoji"
import type { MenuItemData } from "@/lib/menu"
import { formatRM } from "@/lib/money"
import { cn } from "@/lib/utils"
import { useCart } from "@/stores/cart"

function defaultSelection(item: MenuItemData): Record<string, string[]> {
  return Object.fromEntries(
    item.optionGroups.map((g) => [
      g.id,
      g.options.filter((o) => o.isDefault && o.isAvailable).map((o) => o.id).slice(0, g.maxSelect),
    ]),
  )
}

export function ItemDialog({
  item,
  open,
  onOpenChange,
  disabled,
}: {
  item: MenuItemData | null
  open: boolean
  onOpenChange: (o: boolean) => void
  disabled?: boolean
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] gap-0 overflow-hidden p-0 sm:max-w-lg">
        {item && <ItemForm key={item.id} item={item} disabled={disabled} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

function ItemForm({ item, disabled, onDone }: { item: MenuItemData; disabled?: boolean; onDone: () => void }) {
  const add = useCart((s) => s.add)
  const [selected, setSelected] = useState<Record<string, string[]>>(() => defaultSelection(item))
  const [qty, setQty] = useState(1)
  const [remarks, setRemarks] = useState("")
  const [showErrors, setShowErrors] = useState(false)

  const optionById = useMemo(
    () => new Map(item.optionGroups.flatMap((g) => g.options.map((o) => [o.id, { ...o, group: g.name }] as const))),
    [item],
  )
  const chosenIds = Object.values(selected).flat()
  const unitPriceSen = item.priceSen + chosenIds.reduce((s, id) => s + (optionById.get(id)?.priceDeltaSen ?? 0), 0)
  const missing = item.optionGroups.filter((g) => (selected[g.id]?.length ?? 0) < g.minSelect)

  function toggle(groupId: string, optionId: string, max: number) {
    setSelected((s) => {
      const cur = s[groupId] ?? []
      if (max === 1) return { ...s, [groupId]: cur[0] === optionId ? [] : [optionId] }
      if (cur.includes(optionId)) return { ...s, [groupId]: cur.filter((x) => x !== optionId) }
      if (cur.length >= max) {
        toast.info(`Choose up to ${max}`)
        return s
      }
      return { ...s, [groupId]: [...cur, optionId] }
    })
  }

  function addToCart() {
    if (missing.length) {
      setShowErrors(true)
      toast.error(`Please choose: ${missing.map((g) => g.name).join(", ")}`)
      return
    }
    add({
      menuItemId: item.id,
      name: item.name,
      quantity: qty,
      optionIds: chosenIds,
      optionLabels: chosenIds.map((id) => optionById.get(id)!.name),
      unitPriceSen,
      remarks: remarks.trim() || undefined,
    })
    toast.success(`${qty} × ${item.name} added to cart`)
    onDone()
  }

  return (
    <div className="flex max-h-[92dvh] flex-col">
      <div className="flex h-36 shrink-0 items-center justify-center bg-gradient-to-br from-accent to-secondary text-7xl">
        {foodEmoji(item.name)}
      </div>
      <div className="flex-1 overflow-y-auto px-5 pt-4 pb-2">
        <DialogHeader className="text-left">
          <DialogTitle className="text-xl">{item.name}</DialogTitle>
          <DialogDescription>{item.description}</DialogDescription>
          <p className="font-semibold text-primary">{formatRM(item.priceSen)}</p>
        </DialogHeader>

        {item.optionGroups.map((g) => {
          const required = g.minSelect > 0
          const err = showErrors && (selected[g.id]?.length ?? 0) < g.minSelect
          return (
            <fieldset key={g.id} className="mt-5">
              <legend className="mb-2 flex w-full items-center justify-between text-sm font-semibold">
                <span>{g.name}</span>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-xs font-medium",
                    err ? "bg-destructive/10 text-destructive" : required ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
                  )}
                >
                  {required ? "Required" : g.maxSelect > 1 ? `Optional · up to ${g.maxSelect}` : "Optional"}
                </span>
              </legend>
              <div className="divide-y rounded-lg border">
                {g.options.map((o) => {
                  const checked = selected[g.id]?.includes(o.id) ?? false
                  return (
                    <label
                      key={o.id}
                      className={cn(
                        "flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm",
                        !o.isAvailable && "cursor-not-allowed opacity-50",
                      )}
                    >
                      <input
                        type={g.maxSelect === 1 ? "radio" : "checkbox"}
                        name={g.id}
                        className="size-4 accent-[var(--primary)]"
                        checked={checked}
                        disabled={!o.isAvailable}
                        onChange={() => toggle(g.id, o.id, g.maxSelect)}
                        onClick={(e) => {
                          // allow un-selecting an optional radio
                          if (g.maxSelect === 1 && checked && !required) {
                            e.preventDefault()
                            toggle(g.id, o.id, 1)
                          }
                        }}
                      />
                      <span className="flex-1">{o.name}</span>
                      {o.priceDeltaSen > 0 && <span className="text-muted-foreground">+{formatRM(o.priceDeltaSen)}</span>}
                      {!o.isAvailable && <span className="text-xs">Habis</span>}
                    </label>
                  )
                })}
              </div>
            </fieldset>
          )
        })}

        <div className="mt-5">
          <label htmlFor="remarks" className="mb-2 block text-sm font-semibold">
            Remarks <span className="font-normal text-muted-foreground">(optional)</span>
          </label>
          <Textarea
            id="remarks"
            maxLength={140}
            placeholder="e.g. tak nak timun, sambal asing"
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
          />
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-3 border-t bg-card p-4">
        <div className="flex items-center rounded-full border">
          <Button variant="ghost" size="icon" className="rounded-full" aria-label="Decrease" onClick={() => setQty((q) => Math.max(1, q - 1))}>
            <Minus />
          </Button>
          <span className="w-8 text-center font-semibold tabular-nums">{qty}</span>
          <Button variant="ghost" size="icon" className="rounded-full" aria-label="Increase" onClick={() => setQty((q) => Math.min(50, q + 1))}>
            <Plus />
          </Button>
        </div>
        <Button className="h-11 flex-1 rounded-full text-base" disabled={disabled || !item.isAvailable} onClick={addToCart}>
          {!item.isAvailable ? "Sold out" : disabled ? "Shop closed" : `Add · ${formatRM(unitPriceSen * qty)}`}
        </Button>
      </div>
    </div>
  )
}
