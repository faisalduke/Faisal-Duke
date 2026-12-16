import { PrismaClient, type MalaysianState } from "@prisma/client"
import bcrypt from "bcryptjs"

const db = new PrismaClient()

type Opt = [name: string, priceDeltaSen?: number, isDefault?: boolean]
type Group = { name: string; min?: number; max?: number; options: Opt[] }
type Item = {
  name: string
  description: string
  priceSen: number
  isSpicy?: boolean
  isAvailable?: boolean
  groups?: Group[]
}

// ───── Reusable option groups ─────
const SAMBAL: Group = {
  name: "Tahap Pedas (Spice level)",
  min: 1,
  options: [["Tidak pedas"], ["Sederhana", 0, true], ["Pedas"], ["Extra pedas"]],
}
const NASI_LEMAK_ADDONS: Group = {
  name: "Tambahan (Add-ons)",
  max: 5,
  options: [
    ["Extra sambal", 100],
    ["Telur mata", 150],
    ["Telur rebus", 120],
    ["Extra ikan bilis & kacang", 100],
    ["Ayam goreng berempah (1 pc)", 700],
    ["Rendang daging", 800],
  ],
}
const TELUR_ADDON: Group = { name: "Tambahan (Add-ons)", max: 3, options: [["Telur mata", 150], ["Extra sayur", 100], ["Extra sambal", 100]] }
const HOT_COLD: Group = { name: "Panas / Ais", min: 1, options: [["Panas", 0, true], ["Ais", 50]] }
const ICE_LEVEL: Group = {
  name: "Ice level (for Ais)",
  options: [["Ais normal", 0, true], ["Kurang ais"], ["Lebih ais"]],
}
const SUGAR: Group = {
  name: "Kemanisan (Sweetness)",
  min: 1,
  options: [["Normal", 0, true], ["Kurang manis"], ["Kosong (no sugar)"]],
}
const COLD_ICE: Group = { name: "Ice level", min: 1, options: [["Ais normal", 0, true], ["Kurang ais"], ["Lebih ais"]] }

const MENU: { name: string; slug: string; items: Item[] }[] = [
  {
    name: "Nasi Lemak",
    slug: "nasi-lemak",
    items: [
      {
        name: "Nasi Lemak Biasa",
        description: "Santan rice, house sambal, ikan bilis, kacang, timun and half telur rebus.",
        priceSen: 650,
        isSpicy: true,
        groups: [SAMBAL, NASI_LEMAK_ADDONS],
      },
      {
        name: "Nasi Lemak Ayam Goreng Berempah",
        description: "Our signature: nasi lemak with a crispy spiced fried chicken leg and serunding.",
        priceSen: 1490,
        isSpicy: true,
        groups: [
          { name: "Bahagian ayam (Chicken part)", min: 1, options: [["Peha (thigh)", 0, true], ["Dada (breast)"]] },
          SAMBAL,
          NASI_LEMAK_ADDONS,
        ],
      },
      {
        name: "Nasi Lemak Rendang Daging",
        description: "Slow-cooked beef rendang, 6 hours in kerisik and spices.",
        priceSen: 1690,
        isSpicy: true,
        groups: [SAMBAL, NASI_LEMAK_ADDONS],
      },
      {
        name: "Nasi Lemak Sotong Sambal",
        description: "Squid simmered in sweet-spicy sambal tumis.",
        priceSen: 1590,
        isSpicy: true,
        groups: [SAMBAL, NASI_LEMAK_ADDONS],
      },
    ],
  },
  {
    name: "Nasi & Lauk",
    slug: "nasi-lauk",
    items: [
      {
        name: "Ayam Goreng Berempah (2 pcs)",
        description: "Fried chicken marinated in lemongrass, turmeric and curry leaves. Served with sambal.",
        priceSen: 1200,
        groups: [
          { name: "Bahagian ayam (Chicken part)", min: 1, options: [["Campur (mixed)", 0, true], ["Peha sahaja (thigh only)", 100], ["Dada sahaja (breast only)"]] },
          { name: "Tambahan (Add-ons)", max: 2, options: [["Nasi putih", 200], ["Extra sambal", 100]] },
        ],
      },
      {
        name: "Nasi Goreng Kampung",
        description: "Wok-fried rice with ikan bilis, kangkung, bird's eye chilli and egg.",
        priceSen: 1190,
        isSpicy: true,
        groups: [SAMBAL, TELUR_ADDON],
      },
      {
        name: "Nasi Ayam Hainan",
        description: "Poached or roasted chicken with fragrant chicken rice, ginger and chilli sauce.",
        priceSen: 1290,
        groups: [
          { name: "Ayam", min: 1, options: [["Panggang (roasted)", 0, true], ["Rebus (steamed)"]] },
          { name: "Nasi", min: 1, options: [["Nasi minyak", 0, true], ["Nasi putih"]] },
          { name: "Tambahan (Add-ons)", max: 2, options: [["Extra ayam", 500], ["Sup sayur", 300]] },
        ],
      },
      {
        name: "Nasi Kerabu",
        description: "Blue pea rice with ulam, kerisik, budu, fish crackers and ayam bakar.",
        priceSen: 1450,
        groups: [TELUR_ADDON],
      },
    ],
  },
  {
    name: "Mee & Kuey Teow",
    slug: "mee",
    items: [
      {
        name: "Mee Goreng Mamak",
        description: "Yellow noodles wok-fried with potato, tofu, egg and squeeze of limau kasturi.",
        priceSen: 1090,
        isSpicy: true,
        groups: [SAMBAL, TELUR_ADDON],
      },
      {
        name: "Char Kuey Teow",
        description: "Flat rice noodles, prawns, cockles, taugeh and chives with smoky wok hei.",
        priceSen: 1390,
        isSpicy: true,
        groups: [
          SAMBAL,
          { name: "Tambahan (Add-ons)", max: 3, options: [["Extra udang (prawns)", 400], ["Extra kerang (cockles)", 300], ["Telur itik (duck egg)", 200]] },
        ],
      },
      {
        name: "Asam Laksa",
        description: "Tangy mackerel and tamarind broth with thick rice noodles, pineapple, mint and petis.",
        priceSen: 1290,
        isSpicy: true,
      },
      {
        name: "Mee Rebus",
        description: "Yellow noodles in sweet-potato gravy, topped with egg, tauhu and green chilli.",
        priceSen: 990,
      },
    ],
  },
  {
    name: "Roti",
    slug: "roti",
    items: [
      {
        name: "Roti Canai (2 keping)",
        description: "Flaky griddled flatbread.",
        priceSen: 400,
        groups: [
          { name: "Kuah (Gravy)", min: 1, options: [["Dhal", 0, true], ["Kari ayam"], ["Kari ikan"], ["Banjir campur", 50]] },
          { name: "Tambahan (Add-ons)", max: 2, options: [["Telur mata", 150], ["Sambal", 50]] },
        ],
      },
      {
        name: "Roti Telur",
        description: "Roti canai folded with egg and onion.",
        priceSen: 350,
        groups: [{ name: "Kuah (Gravy)", min: 1, options: [["Dhal", 0, true], ["Kari ayam"], ["Kari ikan"]] }],
      },
      {
        name: "Murtabak Ayam",
        description: "Stuffed with spiced minced chicken, egg and onion. Served with acar and kari.",
        priceSen: 1100,
        isAvailable: false,
      },
    ],
  },
  {
    name: "Pencuci Mulut",
    slug: "dessert",
    items: [
      {
        name: "Cendol",
        description: "Shaved ice, pandan jelly, santan and gula Melaka.",
        priceSen: 650,
        groups: [
          { name: "Tambahan (Add-ons)", max: 3, options: [["Pulut (glutinous rice)", 150], ["Kacang merah", 100], ["Durian", 400]] },
        ],
      },
      {
        name: "ABC (Ais Batu Campur)",
        description: "Shaved ice with red beans, sweet corn, attap chee, grass jelly and rose syrup.",
        priceSen: 700,
        groups: [{ name: "Tambahan (Add-ons)", max: 2, options: [["Aiskrim", 200], ["Extra jagung", 100]] }],
      },
      { name: "Pisang Goreng (5 pcs)", description: "Crispy banana fritters.", priceSen: 600 },
      { name: "Kuih Seri Muka (2 pcs)", description: "Pandan custard on steamed glutinous rice.", priceSen: 400 },
    ],
  },
  {
    name: "Minuman",
    slug: "drinks",
    items: [
      { name: "Teh Tarik", description: "Pulled milk tea, frothy and strong.", priceSen: 300, groups: [HOT_COLD, ICE_LEVEL, SUGAR] },
      { name: "Kopi O", description: "Black kopi, Malaysian-roasted.", priceSen: 250, groups: [HOT_COLD, ICE_LEVEL, SUGAR] },
      { name: "Milo Dinosaur", description: "Iced Milo topped with a mountain of Milo powder.", priceSen: 650, groups: [COLD_ICE] },
      { name: "Sirap Bandung", description: "Rose syrup with evaporated milk.", priceSen: 350, groups: [COLD_ICE, SUGAR] },
      { name: "Limau Ais", description: "Fresh calamansi lime juice.", priceSen: 350, groups: [COLD_ICE, SUGAR] },
      { name: "Air Kelapa Muda", description: "Young coconut water, served in the shell.", priceSen: 600 },
    ],
  },
]

// Approximate postcode centroids, Klang Valley (lat, lng)
const POSTCODES: [string, string, string, MalaysianState, number, number][] = [
  ["50000", "Pusat Bandar", "Kuala Lumpur", "KUALA_LUMPUR", 3.1478, 101.6953],
  ["50050", "Jalan Sultan", "Kuala Lumpur", "KUALA_LUMPUR", 3.144, 101.699],
  ["50088", "KL Sentral", "Kuala Lumpur", "KUALA_LUMPUR", 3.134, 101.686],
  ["50100", "Chow Kit", "Kuala Lumpur", "KUALA_LUMPUR", 3.163, 101.698],
  ["50250", "Bukit Bintang", "Kuala Lumpur", "KUALA_LUMPUR", 3.1466, 101.711],
  ["50300", "Kampung Baru", "Kuala Lumpur", "KUALA_LUMPUR", 3.162, 101.705],
  ["50400", "Datuk Keramat", "Kuala Lumpur", "KUALA_LUMPUR", 3.162, 101.725],
  ["50450", "KLCC", "Kuala Lumpur", "KUALA_LUMPUR", 3.157, 101.712],
  ["50460", "Brickfields", "Kuala Lumpur", "KUALA_LUMPUR", 3.13, 101.685],
  ["50470", "Brickfields", "Kuala Lumpur", "KUALA_LUMPUR", 3.131, 101.687],
  ["50480", "Mont Kiara", "Kuala Lumpur", "KUALA_LUMPUR", 3.17, 101.652],
  ["50490", "Bukit Damansara", "Kuala Lumpur", "KUALA_LUMPUR", 3.15, 101.66],
  ["51100", "Jalan Ipoh", "Kuala Lumpur", "KUALA_LUMPUR", 3.188, 101.689],
  ["51200", "Segambut", "Kuala Lumpur", "KUALA_LUMPUR", 3.19, 101.68],
  ["52100", "Kepong", "Kuala Lumpur", "KUALA_LUMPUR", 3.21, 101.634],
  ["53000", "Setapak", "Kuala Lumpur", "KUALA_LUMPUR", 3.2, 101.715],
  ["53300", "Wangsa Maju", "Kuala Lumpur", "KUALA_LUMPUR", 3.206, 101.733],
  ["55100", "Pudu", "Kuala Lumpur", "KUALA_LUMPUR", 3.142, 101.715],
  ["55200", "Cheras", "Kuala Lumpur", "KUALA_LUMPUR", 3.13, 101.72],
  ["56000", "Cheras", "Kuala Lumpur", "KUALA_LUMPUR", 3.106, 101.73],
  ["57000", "Bukit Jalil", "Kuala Lumpur", "KUALA_LUMPUR", 3.067, 101.689],
  ["58000", "Jalan Klang Lama", "Kuala Lumpur", "KUALA_LUMPUR", 3.1, 101.67],
  ["58100", "Taman Desa", "Kuala Lumpur", "KUALA_LUMPUR", 3.102, 101.685],
  ["58200", "Kuchai Lama", "Kuala Lumpur", "KUALA_LUMPUR", 3.09, 101.69],
  ["59000", "Pantai", "Kuala Lumpur", "KUALA_LUMPUR", 3.12, 101.67],
  ["59100", "Bangsar", "Kuala Lumpur", "KUALA_LUMPUR", 3.13, 101.671],
  ["59200", "Bangsar South", "Kuala Lumpur", "KUALA_LUMPUR", 3.11, 101.665],
  ["60000", "Taman Tun Dr Ismail", "Kuala Lumpur", "KUALA_LUMPUR", 3.146, 101.63],
  ["46000", "Petaling Jaya Old Town", "Petaling Jaya", "SELANGOR", 3.092, 101.641],
  ["46050", "Seksyen 14", "Petaling Jaya", "SELANGOR", 3.1, 101.64],
  ["46100", "SS2", "Petaling Jaya", "SELANGOR", 3.118, 101.623],
  ["46200", "Seksyen 17", "Petaling Jaya", "SELANGOR", 3.121, 101.634],
  ["46300", "SS3", "Petaling Jaya", "SELANGOR", 3.096, 101.623],
  ["47301", "Kelana Jaya", "Petaling Jaya", "SELANGOR", 3.103, 101.6],
  ["47400", "Damansara Utama", "Petaling Jaya", "SELANGOR", 3.136, 101.623],
  ["47800", "Ara Damansara", "Petaling Jaya", "SELANGOR", 3.12, 101.585],
  ["47810", "Kota Damansara", "Petaling Jaya", "SELANGOR", 3.158, 101.588],
  ["47500", "Subang Jaya", "Subang Jaya", "SELANGOR", 3.045, 101.585],
  ["47100", "Puchong", "Puchong", "SELANGOR", 3.03, 101.62],
  ["43300", "Seri Kembangan", "Seri Kembangan", "SELANGOR", 3.02, 101.71],
  ["68000", "Ampang", "Ampang", "SELANGOR", 3.15, 101.76],
  ["40000", "Shah Alam", "Shah Alam", "SELANGOR", 3.073, 101.518],
  ["41000", "Klang", "Klang", "SELANGOR", 3.044, 101.445],
  ["62000", "Presint 1", "Putrajaya", "PUTRAJAYA", 2.926, 101.696],
  ["63000", "Cyberjaya", "Cyberjaya", "SELANGOR", 2.921, 101.656],
]

async function main() {
  const pin = process.env.MERCHANT_PIN || "1234"

  // Deploy-time bootstrap: seed only a fresh database, never overwrite a live menu.
  if (process.argv.includes("--if-empty") && (await db.shopSettings.count()) > 0) {
    console.log("Database already seeded; skipping.")
    return
  }

  // Reset menu data (orders are kept unless --reset is passed)
  if (process.argv.includes("--reset")) {
    await db.order.deleteMany()
  }
  await db.menuOption.deleteMany()
  await db.menuOptionGroup.deleteMany()
  await db.orderItem.updateMany({ data: { menuItemId: null } })
  await db.menuItem.deleteMany()
  await db.menuCategory.deleteMany()

  await db.shopSettings.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      name: "Warung Deuk",
      phone: "+60322821234",
      addressLine1: "12, Jalan Telawi 3",
      area: "Bangsar Baru",
      postcode: "59100",
      city: "Kuala Lumpur",
      state: "KUALA_LUMPUR",
      latitude: 3.1307,
      longitude: 101.6709,
      isOpen: true,
      sstEnabled: true,
      sstRateBps: 600,
      packagingFeeSen: 100,
      minOrderSen: 1000,
      deliveryRadiusKm: 12,
      baseDeliveryFeeSen: 500,
      baseDistanceKm: 3,
      perKmFeeSen: 100,
      freeDeliveryMinSen: 8000,
      defaultPrepMinutes: 20,
      deliveryProvider: "INHOUSE",
      enabledPaymentMethods: ["FPX", "DUITNOW_QR", "TNG_EWALLET", "GRABPAY", "COD"],
      merchantPinHash: await bcrypt.hash(pin, 10),
    },
  })

  for (const [ci, cat] of MENU.entries()) {
    await db.menuCategory.create({
      data: {
        name: cat.name,
        slug: cat.slug,
        sortOrder: ci,
        items: {
          create: cat.items.map((item, ii) => ({
            name: item.name,
            description: item.description,
            priceSen: item.priceSen,
            isSpicy: item.isSpicy ?? false,
            isAvailable: item.isAvailable ?? true,
            sortOrder: ii,
            optionGroups: {
              create: (item.groups ?? []).map((g, gi) => ({
                name: g.name,
                minSelect: g.min ?? 0,
                maxSelect: g.max ?? 1,
                sortOrder: gi,
                options: {
                  create: g.options.map(([name, priceDeltaSen = 0, isDefault = false], oi) => ({
                    name,
                    priceDeltaSen,
                    isDefault,
                    sortOrder: oi,
                  })),
                },
              })),
            },
          })),
        },
      },
    })
  }

  for (const [postcode, area, city, state, latitude, longitude] of POSTCODES) {
    await db.postcode.upsert({
      where: { postcode },
      update: { area, city, state, latitude, longitude },
      create: { postcode, area, city, state, latitude, longitude },
    })
  }

  if ((await db.inHouseRider.count()) === 0) {
    await db.inHouseRider.createMany({
      data: [
        { name: "Ahmad Faizal", phone: "+60123456781", vehiclePlate: "VBK 4521" },
        { name: "Ravi Kumar", phone: "+60167788123", vehiclePlate: "WXY 8830" },
        { name: "Lim Wei Jie", phone: "+60192233445", vehiclePlate: "BMN 2217" },
      ],
    })
  }

  const items = await db.menuItem.count()
  console.log(`Seeded: ${MENU.length} categories, ${items} items, ${POSTCODES.length} postcodes. Merchant PIN: ${pin}`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => db.$disconnect())
