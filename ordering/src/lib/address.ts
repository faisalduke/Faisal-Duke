import { z } from "zod"

export const MALAYSIAN_STATES = {
  JOHOR: "Johor",
  KEDAH: "Kedah",
  KELANTAN: "Kelantan",
  MELAKA: "Melaka",
  NEGERI_SEMBILAN: "Negeri Sembilan",
  PAHANG: "Pahang",
  PERAK: "Perak",
  PERLIS: "Perlis",
  PULAU_PINANG: "Pulau Pinang",
  SABAH: "Sabah",
  SARAWAK: "Sarawak",
  SELANGOR: "Selangor",
  TERENGGANU: "Terengganu",
  KUALA_LUMPUR: "W.P. Kuala Lumpur",
  LABUAN: "W.P. Labuan",
  PUTRAJAYA: "W.P. Putrajaya",
} as const

export type MalaysianStateKey = keyof typeof MALAYSIAN_STATES
export const STATE_KEYS = Object.keys(MALAYSIAN_STATES) as [MalaysianStateKey, ...MalaysianStateKey[]]

export const postcodeSchema = z.string().trim().regex(/^\d{5}$/, "Postcode must be 5 digits")

export const addressSchema = z.object({
  addressLine1: z.string().trim().min(3, "Enter unit / house no. and street").max(120),
  addressLine2: z.string().trim().max(120).optional().or(z.literal("")),
  area: z.string().trim().min(2, "Enter Taman / area").max(80),
  postcode: postcodeSchema,
  city: z.string().trim().min(2, "Enter city").max(60),
  state: z.enum(STATE_KEYS),
  deliveryNotes: z.string().trim().max(200).optional().or(z.literal("")),
})

export type AddressInput = z.infer<typeof addressSchema>

export function formatAddress(a: {
  addressLine1: string
  addressLine2?: string | null
  area: string
  postcode: string
  city: string
  state: string
}): string[] {
  return [
    a.addressLine1,
    a.addressLine2 || null,
    a.area,
    `${a.postcode} ${a.city}`,
    MALAYSIAN_STATES[a.state as MalaysianStateKey] ?? a.state,
  ].filter(Boolean) as string[]
}
