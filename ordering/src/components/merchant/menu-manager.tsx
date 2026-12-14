"use client"

import { useCallback, useEffect, useState } from "react"
import { EyeOff, Loader2, Pencil, Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { api } from "@/lib/client/api"
import { formatRM, parseRM } from "@/lib/money"
import { cn } from "@/lib/utils"

type Option = { id?: string; name: string; priceDeltaSen: number; isDefault: boolean; isAvailable: boolean }
type Group = { id?: string; name: string; minSelect: number; maxSelect: number; options: Option[] }
type Item = {
  id: string
  categoryId: string
  name: string
  description: string | null
  priceSen: number
  isAvailable: boolean
  isActive: boolean
  isSpicy: boolean
  optionGroups: Group[]
}
type Category = { id: string; name: string; items: Item[] }

export function MenuManager() {
  const [categories, setCategories] = useState<Category[] | null>(null)
  const [editing, setEditing] = useState<Partial<Item> | null>(null)
  const [showHidden, setShowHidden] = useState(false)

  const load = useCallback(() => api<{ categories: Category[] }>("/api/merchant/menu").then((r) => setCategories(r.categories)), [])
  useEffect(() => {
    load()
  }, [load])

  async function patch(item: Item, data: Partial<Item>, msg?: string) {
    setCategories((cs) => cs?.map((c) => ({ ...c, items: c.items.map((i) => (i.id === item.id ? { ...i, ...data } : i)) })) ?? null)
    try {
      await api(`/api/merchant/menu/${item.id}`, { method: "PATCH", json: data })
      if (msg) toast.success(msg)
    } catch (e) {
      toast.error((e as Error).message)
      load()
    }
  }

  const soldOut = categories?.flatMap((c) => c.items).filter((i) => i.isActive && !i.isAvailable).length ?? 0

  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-lg font-bold">Menu</h1>
        {soldOut > 0 && <span className="rounded-full bg-destructive/10 px-2.5 py-0.5 text-xs font-semibold text-destructive">{soldOut} sold out</span>}
        <label className="ml-auto flex items-center gap-2 text-sm">
          <Switch checked={showHidden} onCheckedChange={setShowHidden} /> Show hidden
        </label>
        <Button size="sm" onClick={() => setEditing({ categoryId: categories?.[0]?.id, optionGroups: [], isAvailable: true, isActive: true })}>
          <Plus /> Add item
        </Button>
      </div>

      {!categories && <div className="h-64 animate-pulse rounded-lg bg-muted" />}
      {categories?.map((c) => (
        <section key={c.id} className="overflow-hidden rounded-lg border bg-card">
          <h2 className="border-b bg-muted/50 px-3 py-2 text-sm font-semibold">{c.name}</h2>
          <ul className="divide-y">
            {c.items
              .filter((i) => showHidden || i.isActive)
              .map((i) => (
                <li key={i.id} className={cn("flex items-center gap-3 px-3 py-2 text-sm", !i.isActive && "opacity-50")}>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">
                      {i.name} {!i.isActive && <EyeOff className="inline size-3.5" />}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatRM(i.priceSen)}
                      {i.optionGroups.length > 0 && ` · ${i.optionGroups.length} option group(s)`}
                    </p>
                  </div>
                  <label className="flex items-center gap-2">
                    <span className={cn("w-16 text-right text-xs font-semibold", i.isAvailable ? "text-success" : "text-destructive")}>
                      {i.isAvailable ? "Available" : "Sold out"}
                    </span>
                    <Switch
                      checked={i.isAvailable}
                      onCheckedChange={(v) => patch(i, { isAvailable: v }, `${i.name} ${v ? "available" : "marked sold out"}`)}
                      aria-label={`${i.name} available`}
                    />
                  </label>
                  <Button size="icon-sm" variant="ghost" aria-label={`Edit ${i.name}`} onClick={() => setEditing(i)}>
                    <Pencil />
                  </Button>
                </li>
              ))}
          </ul>
        </section>
      ))}

      {editing && categories && (
        <ItemEditor
          item={editing}
          categories={categories}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            load()
          }}
        />
      )}
    </div>
  )
}

function ItemEditor({
  item,
  categories,
  onClose,
  onSaved,
}: {
  item: Partial<Item>
  categories: Category[]
  onClose: () => void
  onSaved: () => void
}) {
  const [name, setName] = useState(item.name ?? "")
  const [description, setDescription] = useState(item.description ?? "")
  const [price, setPrice] = useState(item.priceSen != null ? (item.priceSen / 100).toFixed(2) : "")
  const [categoryId, setCategoryId] = useState(item.categoryId ?? categories[0].id)
  const [isSpicy, setIsSpicy] = useState(item.isSpicy ?? false)
  const [isActive, setIsActive] = useState(item.isActive ?? true)
  const [groups, setGroups] = useState<Group[]>(item.optionGroups ?? [])
  const [busy, setBusy] = useState(false)

  const updateGroup = (gi: number, g: Partial<Group>) => setGroups((gs) => gs.map((x, i) => (i === gi ? { ...x, ...g } : x)))
  const updateOption = (gi: number, oi: number, o: Partial<Option>) =>
    setGroups((gs) => gs.map((x, i) => (i === gi ? { ...x, options: x.options.map((y, j) => (j === oi ? { ...y, ...o } : y)) } : x)))

  async function save() {
    const priceSen = parseRM(price)
    if (!priceSen) return toast.error("Enter a valid price, e.g. 12.50")
    if (name.trim().length < 2) return toast.error("Enter a name")
    setBusy(true)
    const body = {
      name,
      description: description || null,
      priceSen,
      categoryId,
      isSpicy,
      isActive,
      optionGroups: groups
        .filter((g) => g.name.trim() && g.options.some((o) => o.name.trim()))
        .map((g) => ({
          name: g.name,
          minSelect: g.minSelect,
          maxSelect: Math.max(1, g.maxSelect),
          options: g.options
            .filter((o) => o.name.trim())
            .map(({ name, priceDeltaSen, isDefault, isAvailable }) => ({ name, priceDeltaSen, isDefault, isAvailable })),
        })),
    }
    try {
      if (item.id) await api(`/api/merchant/menu/${item.id}`, { method: "PATCH", json: body })
      else await api("/api/merchant/menu", { method: "POST", json: body })
      toast.success("Menu saved")
      onSaved()
    } catch (e) {
      toast.error((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{item.id ? `Edit ${item.name}` : "Add menu item"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 text-sm">
          <div className="grid grid-cols-[1fr_120px] gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="name">Name</Label>
              <Input id="name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="price">Price (RM)</Label>
              <Input id="price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0.00" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="desc">Description</Label>
            <Textarea id="desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} />
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2">
              Category
              <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="h-9 rounded-md border bg-background px-2">
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2">
              <Switch checked={isSpicy} onCheckedChange={setIsSpicy} /> Spicy
            </label>
            <label className="flex items-center gap-2">
              <Switch checked={isActive} onCheckedChange={setIsActive} /> Show on menu
            </label>
          </div>

          <div className="space-y-2 border-t pt-3">
            <div className="flex items-center justify-between">
              <p className="font-semibold">Options & add-ons</p>
              <Button
                size="xs"
                variant="outline"
                onClick={() => setGroups((g) => [...g, { name: "", minSelect: 0, maxSelect: 1, options: [{ name: "", priceDeltaSen: 0, isDefault: false, isAvailable: true }] }])}
              >
                <Plus /> Group
              </Button>
            </div>
            {groups.map((g, gi) => (
              <div key={gi} className="space-y-2 rounded-md border p-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Input className="h-8 flex-1" placeholder="Group name, e.g. Ice level" value={g.name} onChange={(e) => updateGroup(gi, { name: e.target.value })} />
                  <label className="flex items-center gap-1 text-xs">
                    Required
                    <Switch checked={g.minSelect > 0} onCheckedChange={(v) => updateGroup(gi, { minSelect: v ? 1 : 0 })} />
                  </label>
                  <label className="flex items-center gap-1 text-xs">
                    Max
                    <Input
                      type="number"
                      min={1}
                      max={20}
                      className="h-8 w-14"
                      value={g.maxSelect}
                      onChange={(e) => updateGroup(gi, { maxSelect: Number(e.target.value) || 1 })}
                    />
                  </label>
                  <Button size="icon-xs" variant="ghost" aria-label="Remove group" onClick={() => setGroups((gs) => gs.filter((_, i) => i !== gi))}>
                    <Trash2 />
                  </Button>
                </div>
                {g.options.map((o, oi) => (
                  <div key={oi} className="flex items-center gap-2 pl-2">
                    <Input className="h-8 flex-1" placeholder="Option name" value={o.name} onChange={(e) => updateOption(gi, oi, { name: e.target.value })} />
                    <span className="text-xs text-muted-foreground">+RM</span>
                    <Input
                      className="h-8 w-20"
                      inputMode="decimal"
                      defaultValue={(o.priceDeltaSen / 100).toFixed(2)}
                      onBlur={(e) => updateOption(gi, oi, { priceDeltaSen: parseRM(e.target.value) ?? 0 })}
                      aria-label="Extra price"
                    />
                    <label className="flex items-center gap-1 text-xs" title="Available">
                      <Switch checked={o.isAvailable} onCheckedChange={(v) => updateOption(gi, oi, { isAvailable: v })} />
                    </label>
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      aria-label="Remove option"
                      onClick={() => updateGroup(gi, { options: g.options.filter((_, j) => j !== oi) })}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                ))}
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => updateGroup(gi, { options: [...g.options, { name: "", priceDeltaSen: 0, isDefault: false, isAvailable: true }] })}
                >
                  <Plus /> Option
                </Button>
              </div>
            ))}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={busy}>
            {busy && <Loader2 className="animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
