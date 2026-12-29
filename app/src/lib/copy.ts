import type { Pet } from '../types'
import { computeBurden, remainingGap, round2 } from './burden'

export type Lang = 'en' | 'ms' | 'zh'

export const LANG_LABEL: Record<Lang, string> = { en: 'English', ms: 'Bahasa Melayu', zh: '中文' }

const healthText: Record<Lang, Record<1 | 2 | 3, string>> = {
  en: { 1: 'healthy', 2: 'recovering from a minor injury', 3: 'recovering from a serious injury' },
  ms: { 1: 'sihat', 2: 'sedang pulih daripada kecederaan ringan', 3: 'sedang pulih daripada kecederaan serius' },
  zh: { 1: '身体健康', 2: '正在从轻伤中康复', 3: '正在从重伤中康复' },
}

function age(lang: Lang, months: number): string {
  if (months < 12) {
    return lang === 'en' ? `${months} months old` : lang === 'ms' ? `berusia ${months} bulan` : `${months} 个月大`
  }
  const y = Math.floor(months / 12)
  return lang === 'en' ? `${y} year${y === 1 ? '' : 's'} old` : lang === 'ms' ? `berusia ${y} tahun` : `${y} 岁`
}

function species(lang: Lang, pet: Pet): string {
  if (lang === 'en') return pet.species.toLowerCase()
  if (lang === 'ms') return pet.species === 'Dog' ? 'anjing' : 'kucing'
  return pet.species === 'Dog' ? '狗狗' : '猫咪'
}

const ITEM_WORDS: Record<Lang, Record<string, string>> = {
  en: {},
  ms: {
    'weeks of food': 'minggu makanan',
    'week of food': 'minggu makanan',
    'weeks of kitten food': 'minggu makanan anak kucing',
    'weeks of puppy food': 'minggu makanan anak anjing',
    'weeks of senior food': 'minggu makanan senior',
    'Basic vaccination': 'Vaksin asas',
    'Puppy vaccine course': 'Siri vaksin anak anjing',
    Neutering: 'Kembiri',
    Spaying: 'Mandul',
    Deworming: 'Ubat cacing',
    'Wound care & follow-up': 'Rawatan luka & susulan',
    'Fracture treatment': 'Rawatan patah tulang',
    'Dental cleaning': 'Pembersihan gigi',
    'Eye infection treatment': 'Rawatan jangkitan mata',
    'Injury treatment': 'Rawatan kecederaan',
    'Medical care': 'Penjagaan perubatan',
  },
  zh: {
    'weeks of food': '周口粮',
    'week of food': '周口粮',
    'weeks of kitten food': '周幼猫口粮',
    'weeks of puppy food': '周幼犬口粮',
    'weeks of senior food': '周高龄口粮',
    'Basic vaccination': '基础疫苗',
    'Puppy vaccine course': '幼犬疫苗全程',
    Neutering: '绝育手术',
    Spaying: '绝育手术',
    Deworming: '驱虫',
    'Wound care & follow-up': '伤口护理与复诊',
    'Fracture treatment': '骨折治疗',
    'Dental cleaning': '洁牙',
    'Eye infection treatment': '眼部感染治疗',
    'Injury treatment': '伤情治疗',
    'Medical care': '医疗护理',
  },
}

function localizeItem(label: string, lang: Lang): string {
  if (lang === 'en') return label
  const dict = ITEM_WORDS[lang]
  if (dict[label]) return dict[label]
  const m = label.match(/^(\d+) (weeks? of (?:kitten |puppy |senior )?food)$/)
  if (m && dict[m[2]]) return lang === 'zh' ? `${m[1]} ${dict[m[2]]}` : `${m[1]} ${dict[m[2]]}`
  return label
}

function openItems(pet: Pet, lang: Lang): string {
  return pet.needs
    .filter((n) => n.target - n.funded > 0.009)
    .map((n) => `${localizeItem(n.label, lang)} (RM ${round2(n.target - n.funded).toFixed(0)})`)
    .join(', ')
}

export interface GeneratedCopy {
  story: string
  whatsapp: string
  social: string
}

/** Template-based, fully local generation. No LLM or paid API is called. */
export function generateCopy(pet: Pet, lang: Lang): GeneratedCopy {
  const gap = remainingGap(pet.needs).toFixed(0)
  const items = openItems(pet, lang) || (lang === 'zh' ? '日常照护' : lang === 'ms' ? 'penjagaan harian' : 'daily care')
  const b = computeBurden(pet)
  const sp = species(lang, pet)
  const a = age(lang, pet.ageMonths)
  const h = healthText[lang][pet.health]
  const senior = pet.species === 'Dog' ? pet.ageMonths >= 84 : pet.ageMonths >= 120

  if (lang === 'ms') {
    const story = `Kenali ${pet.name}, seekor ${sp} ${pet.breed} yang ${a}. ${pet.name} ${h} dan telah menunggu rumah selama ${pet.waitingDays} hari${senior ? `. Haiwan senior seperti ${pet.name} sering terlepas pandang` : ''}. Buat masa ini, ${pet.name} masih memerlukan RM ${gap} untuk: ${items}. Setiap sumbangan direkodkan dalam lejar awam yang telus, jadi anda boleh melihat dengan tepat ke mana wang itu pergi.`
    const whatsapp = `🐾 Bantu ${pet.name}! ${sp.charAt(0).toUpperCase() + sp.slice(1)} comel ini telah menunggu ${pet.waitingDays} hari untuk keluarga baharu. Kami perlukan RM ${gap} lagi untuk ${items}. Kongsi atau tajalah satu item — terima kasih! 💛 #FurPledgeDemo`
    const social = `${pet.name} masih menunggu 🏡\n${pet.waitingDays} hari dan masih berharap. Baki keperluan: RM ${gap}.\nSetiap ringgit direkodkan secara telus. 🐱🐶\n#AdopsiJanganBeli #FurPledgeDemo`
    return { story, whatsapp, social }
  }
  if (lang === 'zh') {
    const story = `认识一下${pet.name}：一只${a}的${pet.breed}${sp}。${pet.name}${h}，已经等待新家 ${pet.waitingDays} 天${senior ? `。像${pet.name}这样的高龄毛孩常常被忽视` : ''}。目前${pet.name}还需要 RM ${gap}，用于：${items}。每一笔善款都会记录在公开透明的账本上，你可以清楚看到资金去向。`
    const whatsapp = `🐾 帮帮${pet.name}！这只可爱的${sp}已经等了 ${pet.waitingDays} 天，还没找到新家。我们还差 RM ${gap}，用于${items}。欢迎转发或认捐一个项目，谢谢你！💛 #FurPledgeDemo`
    const social = `${pet.name}还在等一个家 🏡\n已经等待 ${pet.waitingDays} 天，仍需 RM ${gap}。\n每一分钱都公开透明可查。🐱🐶\n#领养代替购买 #FurPledgeDemo`
    return { story, whatsapp, social }
  }
  const story = `Meet ${pet.name}, a ${a} ${pet.breed} ${sp}. ${pet.name} is ${h} and has been waiting ${pet.waitingDays} days for a home${senior ? `. Seniors like ${pet.name} are often overlooked` : ''}. Right now ${pet.name} still needs RM ${gap} for: ${items}. Every contribution is recorded on a transparent public ledger, so you can see exactly where the money goes.${b.longStayRisk >= 0.7 ? ' Without extra visibility, this wait is likely to stretch past 100 days.' : ''}`
  const whatsapp = `🐾 Help ${pet.name}! This sweet ${sp} has waited ${pet.waitingDays} days for a new family. We still need RM ${gap} for ${items}. Please share or sponsor one item. Thank you! 💛 #FurPledgeDemo`
  const social = `${pet.name} is still waiting 🏡\n${pet.waitingDays} days and counting · RM ${gap} still needed.\nEvery ringgit is tracked on a public ledger. 🐱🐶\n#AdoptDontShop #FurPledgeDemo`
  return { story, whatsapp, social }
}
