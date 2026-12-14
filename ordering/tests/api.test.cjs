// API-level lifecycle & guard tests. Run against a server with ALLOW_SANDBOX_PAYMENTS=true.
const BASE = process.env.BASE || "http://localhost:3000"
let cookie = ""
let passed = 0
const ok = (c, msg) => {
  if (!c) throw new Error("FAILED: " + msg)
  passed++
  console.log("✓", msg)
}
async function req(method, path, body, { auth = false } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", ...(auth ? { Cookie: cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
  })
  const sc = res.headers.get("set-cookie")
  if (sc) cookie = sc.split(";")[0]
  let data = null
  try {
    data = await res.json()
  } catch {}
  return { status: res.status, data }
}
const m = (method, path, body) => req(method, path, body, { auth: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function phoneToken(phone) {
  const s = await req("POST", "/api/otp/send", { phone })
  const v = await req("POST", "/api/otp/verify", { phone, code: s.data.sandboxCode })
  return v.data.phoneToken
}
async function menuIds() {
  const { data } = await req("GET", "/api/menu")
  const items = data.menu.flatMap((c) => c.items)
  const by = (n) => items.find((i) => i.name === n)
  return { by, items }
}
function defaults(item) {
  return item.optionGroups.flatMap((g) => g.options.filter((o) => o.isDefault).map((o) => o.id))
}
let seq = 0
async function placeOrder(paymentMethod, lines, phone = `017${String(Date.now() % 10000000 + seq++).padStart(7, "0")}`, postcode = "59200") {
  return req("POST", "/api/orders", {
    customerName: "Test Customer",
    phone,
    phoneToken: await phoneToken(phone),
    paymentMethod,
    address: { addressLine1: "No. 5, Jalan Kerinchi", area: "Bangsar South", postcode, city: "Kuala Lumpur", state: "KUALA_LUMPUR" },
    items: lines,
  })
}
const track = (o) => req("GET", `/api/orders/${o.orderNumber}?t=${o.trackingToken}`)

;(async () => {
  const { by } = await menuIds()
  const roti = by("Roti Canai (2 keping)")
  const nasi = by("Nasi Lemak Biasa")
  const murtabak = by("Murtabak Ayam")
  const basket = [
    { menuItemId: nasi.id, quantity: 2, optionIds: defaults(nasi) },
    { menuItemId: roti.id, quantity: 1, optionIds: defaults(roti) },
  ]

  // ── Auth guards ──
  ok((await req("GET", "/api/merchant/orders")).status === 401, "merchant API rejects without session")
  ok((await req("POST", "/api/orders", { ...{} })).status === 400, "order create validates input")
  const noTok = await req("POST", "/api/orders", {
    customerName: "X Y", phone: "0123456789", paymentMethod: "COD",
    address: { addressLine1: "abc street", area: "Bangsar", postcode: "59100", city: "KL", state: "KUALA_LUMPUR" }, items: basket,
  })
  ok(noTok.status === 401, "order requires verified phone token")
  ok((await req("POST", "/api/otp/verify", { phone: "0123456789", code: "000000" })).status >= 400, "wrong OTP rejected")
  await req("POST", "/api/merchant/login", { pin: "1234" })
  ok((await m("GET", "/api/merchant/orders")).status === 200, "merchant login sets session cookie")

  // ── Guards: sold out, missing required option, price tampering ──
  const so = await placeOrder("COD", [{ menuItemId: murtabak.id, quantity: 1, optionIds: [] }])
  ok(so.status === 422 && /sold out/i.test(so.data.error), "sold-out item cannot be ordered")
  const missing = await placeOrder("COD", [{ menuItemId: roti.id, quantity: 1, optionIds: [] }])
  ok(missing.status === 422 && /choose/i.test(missing.data.error), "required option group enforced")
  const tooSmall = await placeOrder("COD", [{ menuItemId: by("Kopi O").id, quantity: 1, optionIds: defaults(by("Kopi O")) }])
  ok(tooSmall.status === 422 && /Minimum order/.test(tooSmall.data.error), "minimum order enforced")

  // ── COD + in-house rider happy path ──
  const cod = await placeOrder("COD", basket)
  ok(cod.status === 201 && cod.data.redirectUrl.startsWith("/orders/"), "COD order skips payment page")
  let t = (await track(cod.data)).data
  ok(t.status === "PLACED" && t.paymentStatus === "COD_PENDING", "COD order is PLACED / COD_PENDING")
  // 2×6.50 + 4.00 = 17.00; pack 1.00; SST 6% of 18.00 = 1.08; Bangsar South ~2.7km → RM5.00
  ok(t.subtotalSen === 1700 && t.packagingFeeSen === 100 && t.sstSen === 108, "server-side subtotal/packaging/SST correct")
  ok(t.totalSen === t.subtotalSen + t.packagingFeeSen + t.sstSen + t.deliveryFeeSen, `total adds up (${t.totalSen} sen, delivery ${t.deliveryFeeSen})`)

  const { data: board } = await m("GET", "/api/merchant/orders")
  const codId = board.orders.find((o) => o.orderNumber === cod.data.orderNumber).id
  ok((await m("POST", `/api/merchant/orders/${codId}/action`, { action: "ready" })).status === 409, "illegal transition PLACED→READY refused (409)")
  ok((await m("POST", `/api/merchant/orders/${codId}/quote`)).status === 409, "cannot find rider before accepting")
  await m("POST", `/api/merchant/orders/${codId}/action`, { action: "accept", prepMinutes: 20, startPreparing: false })
  t = (await track(cod.data)).data
  ok(t.status === "CONFIRMED" && t.prepMinutes === 20 && t.step === 1, "accept → CONFIRMED with prep time")
  await m("POST", `/api/merchant/orders/${codId}/action`, { action: "start" })
  await m("POST", `/api/merchant/orders/${codId}/action`, { action: "ready" })
  ok((await track(cod.data)).data.status === "READY_FOR_PICKUP", "start → PREPARING → READY_FOR_PICKUP")

  const q = await m("POST", `/api/merchant/orders/${codId}/quote`)
  const inh = q.data.quotes.find((x) => x.provider === "INHOUSE")
  const lal = q.data.quotes.find((x) => x.provider === "LALAMOVE")
  ok(inh.ok && lal.ok && inh.dispatch.quotedFeeSen > 0 && lal.dispatch.distanceMeters > 0, "quotes from both providers (distance, fee, ETA)")
  const { data: riders } = await m("GET", "/api/merchant/riders")
  const rider = riders.riders[0]
  await m("POST", `/api/merchant/dispatch/${inh.dispatch.id}/confirm`, { riderId: rider.id })
  t = (await track(cod.data)).data
  ok(t.delivery.status === "DRIVER_ASSIGNED" && t.delivery.rider.vehiclePlate === rider.vehiclePlate, "in-house rider assigned in one click; plate on tracking")
  ok(t.step === 3, "tracker step = Rider Assigned")
  const dupQuote = await m("POST", `/api/merchant/orders/${codId}/quote`)
  ok(dupQuote.status === 409, "second dispatch blocked while one is active")
  await m("POST", `/api/merchant/dispatch/${inh.dispatch.id}/advance`, { to: "PICKED_UP" })
  ok((await track(cod.data)).data.status === "OUT_FOR_DELIVERY", "rider picked up → OUT_FOR_DELIVERY")
  await m("POST", `/api/merchant/dispatch/${inh.dispatch.id}/advance`, { to: "COMPLETED" })
  t = (await track(cod.data)).data
  ok(t.status === "DELIVERED" && t.paymentStatus === "COD_COLLECTED" && t.step === 5, "delivered → COD_COLLECTED")

  // ── Tracking access control ──
  ok((await req("GET", `/api/orders/${cod.data.orderNumber}`)).status === 404, "tracking without token/phone denied")
  ok((await req("GET", `/api/orders/${cod.data.orderNumber}?phone=0111111111`)).status === 404, "tracking with wrong phone denied")
  const codPhone = (await track(cod.data)).data.customerPhone
  ok((await req("GET", `/api/orders/${cod.data.orderNumber}?phone=${encodeURIComponent(codPhone.replace("+60", "0"))}`)).status === 200, "tracking with order no. + phone allowed")

  // ── Payment failure → retry ──
  const fpx = await placeOrder("TNG_EWALLET", basket)
  const payId = fpx.data.redirectUrl.split("/").pop()
  await req("POST", `/api/payments/${payId}/simulate`, { outcome: "fail" })
  t = (await track(fpx.data)).data
  ok(t.status === "PAYMENT_FAILED" && t.paymentStatus === "FAILED", "declined e-wallet payment → PAYMENT_FAILED")
  ok(!(await m("GET", "/api/merchant/orders")).data.orders.some((o) => o.orderNumber === fpx.data.orderNumber), "unpaid orders hidden from shop board")
  const retry = await req("POST", `/api/orders/${fpx.data.orderNumber}/retry-payment`, { t: fpx.data.trackingToken, method: "DUITNOW_QR" })
  const pay2 = retry.data.redirectUrl.split("/").pop()
  ok((await req("GET", `/api/payments/${pay2}`)).data.method === "DUITNOW_QR", "retry with DuitNow QR creates new payment")
  await req("POST", `/api/payments/${pay2}/simulate`, { outcome: "success" })
  ok((await req("POST", `/api/payments/${pay2}/simulate`, { outcome: "fail" })).data.status === "PLACED", "payment callback is idempotent")
  t = (await track(fpx.data)).data
  ok(t.status === "PLACED" && t.paymentStatus === "PAID" && t.paymentMethod === "DUITNOW_QR", "retry paid → PLACED")

  // ── Reject paid order → refund ──
  const fpxId = (await m("GET", "/api/merchant/orders")).data.orders.find((o) => o.orderNumber === fpx.data.orderNumber).id
  await m("POST", `/api/merchant/orders/${fpxId}/action`, { action: "reject", reason: "Kitchen too busy" })
  t = (await track(fpx.data)).data
  ok(t.status === "REJECTED" && t.rejectReason === "Kitchen too busy" && t.paymentStatus === "REFUNDED", "reject with reason → refunded")

  // ── Lalamove webhook security / idempotency / failure ──
  const lo = await placeOrder("COD", basket)
  const loId = (await m("GET", "/api/merchant/orders")).data.orders.find((o) => o.orderNumber === lo.data.orderNumber).id
  await m("POST", `/api/merchant/orders/${loId}/action`, { action: "accept", prepMinutes: 15 })
  const lq = (await m("POST", `/api/merchant/orders/${loId}/quote`)).data.quotes.find((x) => x.provider === "LALAMOVE")
  const disp = (await m("POST", `/api/merchant/dispatch/${lq.dispatch.id}/confirm`, {})).data
  ok(disp.status === "ASSIGNING_DRIVER" && disp.externalOrderId, "Lalamove order placed (ASSIGNING_DRIVER)")
  const forged = await req("POST", "/api/webhooks/lalamove", {
    eventId: "forged-1", eventType: "ORDER_STATUS_CHANGED", timestamp: 1, signature: "deadbeef",
    data: { order: { orderId: disp.externalOrderId, status: "COMPLETED" } },
  })
  ok(forged.status === 401, "forged (bad signature) webhook rejected")
  ok((await track(lo.data)).data.status === "PREPARING", "forged webhook changed nothing")
  ok((await req("POST", "/api/webhooks/lalamove", {})).status === 200, "empty verification ping acknowledged")
  await m("POST", `/api/merchant/dispatch/${disp.id}/simulate-webhook`, { status: "EXPIRED" })
  const after = (await m("GET", `/api/merchant/orders/${loId}`)).data
  ok(!after.activeDispatch && after.lastFailedDispatch?.status === "EXPIRED", "EXPIRED webhook frees order for re-dispatch")
  const lq2 = (await m("POST", `/api/merchant/orders/${loId}/quote`)).data.quotes.find((x) => x.provider === "INHOUSE")
  const sim = (await m("POST", `/api/merchant/dispatch/${lq2.dispatch.id}/confirm`, { simulate: true })).data
  ok(sim.status === "ASSIGNING_DRIVER", "re-dispatched with in-house auto-simulation")
  for (let i = 0; i < 40; i++) {
    if ((await track(lo.data)).data.status === "DELIVERED") break
    await sleep(1000)
  }
  t = (await track(lo.data)).data
  ok(t.status === "DELIVERED" && t.delivery.rider, "auto-simulated rider completed the delivery")

  // ── Shop controls ──
  await m("PATCH", `/api/merchant/menu/${murtabak.id}`, { isAvailable: true })
  ok((await menuIds()).by("Murtabak Ayam").isAvailable === true, "merchant toggles item back in stock")
  await m("PATCH", `/api/merchant/menu/${murtabak.id}`, { isAvailable: false })
  await m("PATCH", "/api/merchant/settings", { isOpen: false })
  const closed = await placeOrder("COD", basket)
  ok(closed.status === 409 && /closed/i.test(closed.data.error), "closed shop refuses orders")
  await m("PATCH", "/api/merchant/settings", { isOpen: true })
  const created = await m("POST", "/api/merchant/menu", {
    categoryId: nasi.categoryId, name: "Nasi Lemak Test", priceSen: 990,
    optionGroups: [{ name: "Size", minSelect: 1, maxSelect: 1, options: [{ name: "Regular", priceDeltaSen: 0 }, { name: "Large", priceDeltaSen: 200 }] }],
  })
  ok(created.status === 201, "merchant adds a menu item with options")
  await m("DELETE", `/api/merchant/menu/${created.data.id}`)
  ok(!(await menuIds()).by("Nasi Lemak Test"), "deleted item hidden from storefront")

  console.log(`\nAll ${passed} API checks passed`)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
