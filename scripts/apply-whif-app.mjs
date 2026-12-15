import fs from 'node:fs'
import path from 'node:path'

const upstreamRoot = process.argv[2] || 'upstream'

function writeFile(relPath, text) {
    const absPath = path.join(upstreamRoot, relPath)
    fs.mkdirSync(path.dirname(absPath), { recursive: true })
    fs.writeFileSync(absPath, text, 'utf8')
    console.log('[OK] Wrote ' + relPath)
}

// แก้ไฟล์ของ ChatterUI: ถ้าหา anchor ไม่เจอ (หรือเจอมากกว่า 1 ที่) ให้ล้มทันที จะได้ไม่ build ผ่านแบบเงียบๆ
function patchFile(relPath, steps) {
    const absPath = path.join(upstreamRoot, relPath)
    if (!fs.existsSync(absPath)) throw new Error('ไม่พบไฟล์ ' + relPath)
    let content = fs.readFileSync(absPath, 'utf8')
    for (const step of steps) {
        if (content.includes(step.guard)) {
            console.log('[SKIP] ' + relPath + ' (' + step.label + ') patched already')
            continue
        }
        if (step.regex) {
            const matches = content.match(new RegExp(step.regex.source, 'g')) || []
            if (matches.length !== 1) {
                throw new Error('Anchor ผิดพลาดใน ' + relPath + ' [' + step.label + '] เจอ ' + matches.length + ' ที่ (ต้องเจอ 1 ที่) — ChatterUI เวอร์ชันนี้โค้ดไม่ตรงกับที่สคริปต์คาดไว้')
            }
            content = content.replace(new RegExp(step.regex.source), (_m, indent, expr) => step.to(indent, expr))
            console.log('[OK] ' + relPath + ' (' + step.label + ')')
            continue
        }
        const count = content.split(step.from).length - 1
        if (count !== 1) {
            throw new Error('Anchor ผิดพลาดใน ' + relPath + ' [' + step.label + '] เจอ ' + count + ' ที่ (ต้องเจอ 1 ที่) — ChatterUI เวอร์ชันนี้โค้ดไม่ตรงกับที่สคริปต์คาดไว้')
        }
        content = content.replace(step.from, () => step.to)
        console.log('[OK] ' + relPath + ' (' + step.label + ')')
    }
    fs.writeFileSync(absPath, content, 'utf8')
}

writeFile('lib/whif/types.ts', `export const WHIF_STATUS_KEYS = [
    'affection',
    'trust',
    'shyness',
    'boldness',
    'desire',
    'comfort',
    'arousal',
] as const

export type WhifStatusKey = (typeof WHIF_STATUS_KEYS)[number]
export type WhifStatusMap = Record<WhifStatusKey, number>

export const WHIF_STATUS_TH: Record<WhifStatusKey, string> = {
    affection: 'สนิท',
    trust: 'ไว้ใจ',
    shyness: 'เขิน',
    boldness: 'กล้า',
    desire: 'ปรารถนา',
    comfort: 'สบายใจ',
    arousal: 'เงี่ยน',
}

export type WhifTraitItem = {
    id: string
    label: string
    nsfw?: boolean
    bias: Partial<WhifStatusMap>
}

export type WhifPersonaProfile = {
    id: string
    name: string
    age: number
    traits: string[]
    canRefuse: boolean
    baseValues: WhifStatusMap
}

export type WhifGuestCharacter = {
    id: string
    name: string
    roleHint: string
    traits: string[]
}

export type WhifSceneRoom = {
    chatId: string
    mainName: string
    guests: WhifGuestCharacter[]
    values: WhifStatusMap
    history: WhifStatusMap[]
    persona?: WhifPersonaProfile
}

/** ค่าที่ Auto-Tune คำนวณได้ ใช้ปรับ sampler/config ตอนสร้างข้อความ (ไม่แก้ค่าที่ผู้ใช้เซฟไว้) */
export type WhifTunePreset = {
    totalCast: number
    /** เพดาน context ตามแรมเครื่อง (ใช้ลดลงเท่านั้น ไม่เคยเพิ่ม) */
    contextCap: number
    tempBoost: number
    topPBoost: number
    repBoost: number
    /** ตัวละครเพิ่ม -> ให้ตอบยาวขึ้นได้ */
    genBoost: number
    /** เพดานความยาวคำตอบสูงสุด */
    maxTokens: number
    ramMb?: number
    deviceName?: string
    summary: string
}
`)

writeFile('lib/whif/device.ts', `import * as Device from 'expo-device'

export type WhifDeviceProfile = {
    ramMb?: number
    deviceName?: string
}

let cached: WhifDeviceProfile | undefined

export function getWhifDeviceProfile(): WhifDeviceProfile {
    if (cached) return cached
    try {
        const total = Device.totalMemory
        const ramMb = typeof total === 'number' && total > 0 ? Math.round(total / 1048576) : undefined
        const name = [Device.brand, Device.modelName].filter(Boolean).join(' ')
        cached = { ramMb, deviceName: name || undefined }
    } catch {
        cached = {}
    }
    return cached
}
`)

writeFile('lib/whif/contextScaler.ts', `import type { WhifTunePreset } from './types'

const round2 = (n: number) => Math.round(n * 100) / 100

export function computeSceneTune(params: {
    guestCount: number
    ramMb?: number
    deviceName?: string
}): WhifTunePreset {
    const guests = Math.max(0, Math.floor(params.guestCount || 0))
    const totalCast = 1 + guests
    const ramMb = typeof params.ramMb === 'number' && params.ramMb > 0 ? params.ramMb : undefined

    // เพดานตามแรมเครื่อง (แรมที่ระบบรายงานมักน้อยกว่าที่ขายจริงเล็กน้อย)
    const contextCap = !ramMb ? 4096 : ramMb >= 11000 ? 8192 : ramMb >= 7000 ? 4096 : 2048
    const maxTokens = ramMb && ramMb < 7000 ? 512 : 1024

    const tempBoost = round2(Math.min(0.2, guests * 0.05))
    const topPBoost = round2(Math.min(0.06, guests * 0.02))
    const repBoost = round2(Math.min(0.1, guests * 0.02))
    const genBoost = guests * 128

    const ramText = ramMb ? Math.round(ramMb / 1024) + 'GB' : 'ไม่ทราบแรม'
    const summary =
        (guests === 0 ? 'ฉากเดี่ยว' : 'ร่วมฉาก ' + totalCast + ' ตัวละคร') +
        ' • ' +
        (params.deviceName ? params.deviceName + ' ' : '') +
        ramText +
        ' • Ctx ≤' +
        contextCap +
        (guests > 0 ? ' • Temp +' + tempBoost + ' • Rep +' + repBoost : '')

    return {
        totalCast,
        contextCap,
        tempBoost,
        topPBoost,
        repBoost,
        genBoost,
        maxTokens,
        ramMb,
        deviceName: params.deviceName,
        summary,
    }
}
`)

writeFile('lib/whif/store.ts', `import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'

import { mmkvStorage } from '@lib/storage/MMKV'

import { computeSceneTune } from './contextScaler'
import { getWhifDeviceProfile } from './device'
import {
    WHIF_STATUS_KEYS,
    WHIF_STATUS_TH,
    type WhifGuestCharacter,
    type WhifPersonaProfile,
    type WhifSceneRoom,
    type WhifStatusKey,
    type WhifStatusMap,
    type WhifTraitItem,
    type WhifTunePreset,
} from './types'

export const WHIF_TRAIT_POOL: WhifTraitItem[] = [
    { id: 'clingy', label: 'ขี้อ้อน', bias: { affection: 15, comfort: 10 } },
    { id: 'tsundere', label: 'ปากแข็งใจอ่อน', bias: { shyness: 25, desire: 10, comfort: -5 } },
    { id: 'jealous', label: 'ขี้หึง', bias: { affection: 10, trust: -10 } },
    { id: 'teasing', label: 'ชอบแกล้ง', bias: { boldness: 20, comfort: 10 } },
    { id: 'dominant', label: 'ชอบเป็นฝ่ายนำ', bias: { boldness: 25, desire: 15 } },
    { id: 'submissive', label: 'ชอบให้อีกฝ่ายนำ', bias: { shyness: 15, comfort: 10 } },
    { id: 'hidden_bold', label: 'ขี้อายแต่ลึกๆ กล้า', bias: { shyness: 20, boldness: 15 } },
    {
        id: 'nsfw_flirt',
        label: 'ยั่วยวนเปิดเผย (NSFW)',
        nsfw: true,
        bias: { desire: 25, arousal: 20, boldness: 15 },
    },
    {
        id: 'nsfw_shy_kink',
        label: 'เขินง่ายแต่ใฝ่รู้เรื่องบนเตียง (NSFW)',
        nsfw: true,
        bias: { shyness: 25, desire: 20, arousal: 10 },
    },
    {
        id: 'nsfw_heat',
        label: 'เร่าร้อนตามอารมณ์เมื่อสบายใจ (NSFW)',
        nsfw: true,
        bias: { desire: 20, arousal: 25, comfort: 15 },
    },
]

export const WHIF_GUEST_PRESETS: WhifGuestCharacter[] = [
    { id: 'guest_bestie', name: 'เพื่อนสนิทตัวป่วน', roleHint: 'คอยแซวและเปิดประเด็น', traits: ['ชอบแกล้ง', 'ขี้อ้อน'] },
    { id: 'guest_senpai', name: 'รุ่นพี่สายยั่ว', roleHint: 'ยั่วเก่งและคุมจังหวะบทสนทนา', traits: ['ชอบเป็นฝ่ายนำ', 'ยั่วยวนเปิดเผย (NSFW)'] },
    { id: 'guest_ally', name: 'คนคุ้นเคยสายซัพพอร์ต', roleHint: 'ช่วยคลายบรรยากาศและรับฟัง', traits: ['ขี้อายแต่ลึกๆ กล้า'] },
]

const NAME_TO_KEY: Record<string, WhifStatusKey> = {
    สนิท: 'affection',
    affection: 'affection',
    closeness: 'affection',
    ไว้ใจ: 'trust',
    trust: 'trust',
    เขิน: 'shyness',
    shyness: 'shyness',
    กล้า: 'boldness',
    boldness: 'boldness',
    ปรารถนา: 'desire',
    desire: 'desire',
    สบายใจ: 'comfort',
    comfort: 'comfort',
    เงี่ยน: 'arousal',
    arousal: 'arousal',
}

export function clamp100(n: number): number {
    if (typeof n !== 'number' || Number.isNaN(n)) return 0
    return Math.max(0, Math.min(100, Math.round(n)))
}

export function levelLabelTh(v: number): 'ต่ำ' | 'กลาง' | 'สูง' {
    if (v >= 67) return 'สูง'
    if (v >= 34) return 'กลาง'
    return 'ต่ำ'
}

export function defaultStatusMap(base?: Partial<WhifStatusMap>): WhifStatusMap {
    return {
        affection: 0,
        trust: 0,
        shyness: 30,
        boldness: 30,
        desire: 0,
        comfort: 40,
        arousal: 0,
        ...(base ?? {}),
    }
}

/** ลบ thinking, แท็กสถานะ และแท็กที่ยังพิมพ์ไม่จบ ออกจากข้อความที่จะแสดง/เก็บ */
export function cleanWhifReplyText(raw: string): string {
    let out = String(raw ?? '')
    out = out.replace(/<think>[\\s\\S]*?<\\/think>/gi, '')
    return out
        .replace(/<<[^<>]*>>/g, '')
        .replace(/<<[^<>]*$/, '')
        .trim()
}

function normalizeTagBody(body: string): string {
    return body
        .replace(/[＋]/g, '+')
        .replace(/[－−–—]/g, '-')
        .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
}

type TagChange = { key: WhifStatusKey; delta: number }

export function parseWhifTags(rawText: string): { found: boolean; noChange: boolean; changes: TagChange[] } {
    const src = String(rawText ?? '').replace(/<think>[\\s\\S]*?<\\/think>/gi, '')
    const tags = [...src.matchAll(/<<([^<>]*)>>/g)]
    if (tags.length === 0) return { found: false, noChange: false, changes: [] }

    const changes: TagChange[] = []
    let noChange = false
    // ใช้เฉพาะแท็กสุดท้ายของข้อความ กันโมเดลพิมพ์ตัวอย่างซ้ำหลายอัน
    const body = normalizeTagBody(String(tags[tags.length - 1][1] ?? ''))
    if (body.includes('ไม่เปลี่ยน')) noChange = true

    const re = /([\\u0E00-\\u0E7Fa-zA-Z_]+)\\s*[:=]?\\s*([+-])\\s*(\\d+(?:\\.\\d+)?)/g
    for (const m of body.matchAll(re)) {
        const name = m[1].replace(/^ความ/, '').toLowerCase()
        const key = NAME_TO_KEY[name]
        if (!key) continue
        const mag = Math.min(10, Math.max(1, Math.round(parseFloat(m[3]))))
        if (Number.isNaN(mag)) continue
        changes.push({ key, delta: m[2] === '-' ? -mag : mag })
    }
    return { found: true, noChange, changes }
}

type WhifStore = {
    personas: Record<string, WhifPersonaProfile>
    rooms: Record<string, WhifSceneRoom>
    tune: WhifTunePreset
    autoTuneEnabled: boolean
    /** แรม (MB) ที่ใช้ตั้งค่าโมเดลอัตโนมัติไปแล้ว กันตั้งซ้ำทุกครั้งที่เปิดแอป */
    modelSetupRamMb?: number
    setAutoTuneEnabled: (enabled: boolean) => void
    setModelSetupRamMb: (ram?: number) => void
    randomizePersona: (id: string | number, name?: string, includeNsfw?: boolean) => WhifPersonaProfile
    ensureRoom: (chatId: string | number, mainId?: string | number, mainName?: string) => WhifSceneRoom
    toggleGuest: (chatId: string | number, guest: WhifGuestCharacter) => void
    adjustStatus: (chatId: string | number, key: WhifStatusKey, delta: number, mainId?: string | number) => void
    undoStatus: (chatId: string | number) => void
    resetStatus: (chatId: string | number, mainId?: string | number) => void
    applyReplyTags: (chatId: string | number, rawText: string) => string
    runSceneAutoTune: (chatId: string | number) => WhifTunePreset
    buildScenePrompt: (chatId: string | number, characterName?: string, characterId?: string | number) => string
}

const makeInitialRoom = (chatId: string, mainName: string, persona?: WhifPersonaProfile): WhifSceneRoom => ({
    chatId,
    mainName,
    guests: [],
    values: defaultStatusMap(persona?.baseValues),
    history: [],
    persona,
})

const computeTuneFor = (guestCount: number): WhifTunePreset => {
    const dev = getWhifDeviceProfile()
    return computeSceneTune({ guestCount, ramMb: dev.ramMb, deviceName: dev.deviceName })
}

export const useWhifStore = create<WhifStore>()(
    persist(
        (set, get) => ({
            personas: {},
            rooms: {},
            tune: computeTuneFor(0),
            autoTuneEnabled: true,

            setAutoTuneEnabled: (enabled) => set({ autoTuneEnabled: Boolean(enabled) }),
            setModelSetupRamMb: (ram) => set({ modelSetupRamMb: ram }),

            randomizePersona: (id, name = 'ตัวละคร', includeNsfw = true) => {
                const safeId = String(id || 'draft-char')
                const pool = WHIF_TRAIT_POOL.filter((t) => includeNsfw || !t.nsfw)
                const activePool = pool.length > 0 ? pool : WHIF_TRAIT_POOL
                const count = Math.random() < 0.5 ? 1 : 2
                const picked = [...activePool].sort(() => Math.random() - 0.5).slice(0, count)
                const age = 18 + Math.floor(Math.random() * 16)

                const baseValues: WhifStatusMap = {
                    affection: 0,
                    trust: 0,
                    shyness: 25 + Math.floor(Math.random() * 25),
                    boldness: 25 + Math.floor(Math.random() * 25),
                    desire: 0,
                    comfort: 35 + Math.floor(Math.random() * 20),
                    arousal: 0,
                }
                for (const item of picked) {
                    for (const k of WHIF_STATUS_KEYS) {
                        const b = item.bias[k]
                        if (typeof b === 'number') baseValues[k] = clamp100(baseValues[k] + b)
                    }
                }

                const existing = get().personas[safeId]
                const profile: WhifPersonaProfile = {
                    id: safeId,
                    name: String(name || existing?.name || 'ตัวละคร'),
                    age,
                    traits: picked.map((p) => p.label),
                    canRefuse: true,
                    baseValues,
                }
                set((state) => ({ personas: { ...state.personas, [safeId]: profile } }))
                return profile
            },

            ensureRoom: (chatId, mainId, mainName = 'ตัวละครหลัก') => {
                const safeChat = String(chatId ?? 'default-chat')
                const current = get().rooms[safeChat]
                if (current) return current
                const persona = mainId !== undefined ? get().personas[String(mainId)] : undefined
                const room = makeInitialRoom(safeChat, String(mainName || 'ตัวละครหลัก'), persona)
                set((state) => ({ rooms: { ...state.rooms, [safeChat]: room } }))
                return room
            },

            toggleGuest: (chatId, guest) => {
                const safeChat = String(chatId ?? 'default-chat')
                set((state) => {
                    const room = state.rooms[safeChat] ?? makeInitialRoom(safeChat, 'ตัวละครหลัก')
                    const exists = room.guests.some((g) => g.id === guest.id)
                    const nextGuests = exists
                        ? room.guests.filter((g) => g.id !== guest.id)
                        : [...room.guests, guest]
                    return {
                        tune: computeTuneFor(nextGuests.length),
                        rooms: { ...state.rooms, [safeChat]: { ...room, guests: nextGuests } },
                    }
                })
            },

            adjustStatus: (chatId, key, delta, mainId) => {
                const safeChat = String(chatId ?? 'default-chat')
                set((state) => {
                    const persona = mainId !== undefined ? state.personas[String(mainId)] : undefined
                    const room = state.rooms[safeChat] ?? makeInitialRoom(safeChat, 'ตัวละครหลัก', persona)
                    const nextVal = clamp100((room.values[key] ?? 0) + delta)
                    if (nextVal === room.values[key]) return state
                    return {
                        rooms: {
                            ...state.rooms,
                            [safeChat]: {
                                ...room,
                                history: [...room.history.slice(-19), { ...room.values }],
                                values: { ...room.values, [key]: nextVal },
                            },
                        },
                    }
                })
            },

            undoStatus: (chatId) => {
                const safeChat = String(chatId ?? 'default-chat')
                set((state) => {
                    const room = state.rooms[safeChat]
                    if (!room || room.history.length === 0) return state
                    const prev = room.history[room.history.length - 1]
                    return {
                        rooms: {
                            ...state.rooms,
                            [safeChat]: { ...room, values: prev, history: room.history.slice(0, -1) },
                        },
                    }
                })
            },

            resetStatus: (chatId, mainId) => {
                const safeChat = String(chatId ?? 'default-chat')
                set((state) => {
                    const persona = mainId !== undefined ? state.personas[String(mainId)] : undefined
                    const room = state.rooms[safeChat] ?? makeInitialRoom(safeChat, 'ตัวละครหลัก', persona)
                    const fresh = defaultStatusMap(room.persona?.baseValues ?? persona?.baseValues)
                    return {
                        rooms: {
                            ...state.rooms,
                            [safeChat]: {
                                ...room,
                                history: [...room.history.slice(-19), { ...room.values }],
                                values: fresh,
                            },
                        },
                    }
                })
            },

            // อ่านแท็ก <<สนิท+2|เขิน-1>> ท้ายคำตอบ แล้วปรับค่า คืนข้อความที่ตัดแท็ก/thinking ออกแล้ว
            applyReplyTags: (chatId, rawText) => {
                const safeChat = String(chatId ?? 'default-chat')
                const src = String(rawText ?? '')
                const cleaned = cleanWhifReplyText(src)
                if (!cleaned) return cleaned

                const parsed = parseWhifTags(src)
                let changes = parsed.changes
                // โมเดลเล็กมักลืมแท็ก: ถ้าไม่มีแท็กเลย ให้ขยับเล็กน้อยตามที่คุยต่อเนื่อง
                if (!parsed.found) {
                    changes = [
                        { key: 'affection', delta: 1 },
                        { key: 'comfort', delta: 1 },
                    ]
                } else if (parsed.noChange && changes.length === 0) {
                    return cleaned
                }
                if (changes.length === 0) return cleaned

                set((state) => {
                    const room = state.rooms[safeChat] ?? makeInitialRoom(safeChat, 'ตัวละครหลัก')
                    const next: WhifStatusMap = { ...room.values }
                    let positiveBudget = 15
                    let changed = false
                    for (const c of changes) {
                        let delta = c.delta
                        if (delta > 0) {
                            delta = Math.min(delta, positiveBudget)
                            positiveBudget -= delta
                            if (delta <= 0) continue
                        }
                        const updated = clamp100(next[c.key] + delta)
                        if (updated !== next[c.key]) {
                            next[c.key] = updated
                            changed = true
                        }
                    }
                    if (!changed) return state
                    return {
                        rooms: {
                            ...state.rooms,
                            [safeChat]: {
                                ...room,
                                history: [...room.history.slice(-19), { ...room.values }],
                                values: next,
                            },
                        },
                    }
                })
                return cleaned
            },

            // คำนวณค่าจูนใหม่ (อ่านแรม/รุ่นเครื่อง + จำนวนตัวละครในฉาก) เก็บไว้โชว์ และคืนให้ใช้งาน
            runSceneAutoTune: (chatId) => {
                const safeChat = String(chatId ?? 'default-chat')
                const guestCount = get().rooms[safeChat]?.guests?.length ?? 0
                const preset = computeTuneFor(guestCount)
                if (preset.summary !== get().tune.summary) set({ tune: preset })
                return preset
            },

            buildScenePrompt: (chatId, characterName = 'ตัวละคร', characterId) => {
                const safeChat = String(chatId ?? 'default-chat')
                const state = get()
                const persona = characterId !== undefined ? state.personas[String(characterId)] : undefined
                const room = state.rooms[safeChat] ?? makeInitialRoom(safeChat, characterName, persona)
                const v = room.values

                const statusLine = WHIF_STATUS_KEYS.map(
                    (k) => WHIF_STATUS_TH[k] + ':' + levelLabelTh(v[k]) + '(' + v[k] + ')'
                ).join(' | ')

                const traits = room.persona?.traits?.length ? room.persona.traits : persona?.traits ?? []
                const traitText =
                    traits.length > 0
                        ? 'นิสัย ' + traits.join(', ') + ' (อายุ 18+, ปฏิเสธได้ตามความสบายใจ)'
                        : 'อายุ 18+, ปฏิเสธได้ตามความสบายใจ'

                const guestText =
                    room.guests.length > 0
                        ? 'ตัวละครในฉาก: ' +
                          characterName +
                          ' (หลัก) + ' +
                          room.guests
                              .map((g) => g.name + ' [' + (g.traits.join(', ') || g.roleHint) + ']')
                              .join(' / ') +
                          ' (แยกบทพูดแต่ละคนให้ชัดเจน)'
                        : 'ตัวละครในฉาก: ' + characterName + ' (หลัก)'

                return [
                    '[' + guestText + ']',
                    '[สถานะความสัมพันธ์ของ ' + characterName + ' ต่อผู้ใช้ตอนนี้ (0-100): ' + statusLine + ' | ' + traitText + ']',
                    '[ปรารถนา=ใจชอบ, เงี่ยน=อารมณ์ทางกาย, สบายใจ=ตัวคุมจังหวะและการยินยอม ให้แสดงออกสอดคล้องกับระดับค่า ถ้าสบายใจหรือไว้ใจต่ำให้ปฏิเสธได้ ตอบเป็นบทพูด/ท่าทางภาษาไทยทันที ห้ามเขียนวิเคราะห์หรือ thinking]',
                    '[ท้ายข้อความทุกครั้งต้องมีแท็กสรุปผลของเทิร์นนี้ รูปแบบ <<ชื่อค่า+จำนวน|ชื่อค่า-จำนวน>> จำนวน 1-5 เช่น <<สนิท+2|เขิน-1>> เลือกเฉพาะค่าที่เปลี่ยนจริงตามเหตุการณ์ในเทิร์นนี้ ถ้าไม่มีอะไรเปลี่ยนให้ใช้ <<ไม่เปลี่ยน>> ห้ามอธิบายแท็ก]',
                ].join('\\n')
            },
        }),
        {
            name: 'whif-ai-store-v2',
            version: 2,
            storage: createJSONStorage(() => mmkvStorage as StateStorage),
            partialize: (state) => ({
                personas: state.personas,
                rooms: state.rooms,
                autoTuneEnabled: state.autoTuneEnabled,
                modelSetupRamMb: state.modelSetupRamMb,
            }),
        }
    )
)

// ---------- จุดเชื่อมกับโค้ดของ ChatterUI ----------

export function processWhifModelReply(chatId: string | number, rawText: string): string {
    try {
        return useWhifStore.getState().applyReplyTags(chatId, rawText)
    } catch {
        return cleanWhifReplyText(String(rawText ?? ''))
    }
}

/** ต่อบล็อกสถานะท้าย description ของสำเนาตัวละครที่ใช้สร้าง prompt (ไม่แก้ข้อมูลที่เซฟในฐานข้อมูล) */
export function withWhifScene<T>(chatId: number | string, character: T): T {
    try {
        const c = character as any
        if (!c || typeof c !== 'object') return character
        const store = useWhifStore.getState()
        const name = String(c.name ?? 'ตัวละคร')
        store.ensureRoom(chatId, c.id, name)
        const block = store.buildScenePrompt(chatId, name, c.id)
        const desc = typeof c.description === 'string' ? c.description : ''
        return { ...c, description: desc ? desc + '\\n\\n' + block : block } as T
    } catch {
        return character
    }
}

function activeTune(chatId: number | string): WhifTunePreset | null {
    try {
        const store = useWhifStore.getState()
        if (!store.autoTuneEnabled) return null
        return store.runSceneAutoTune(chatId)
    } catch {
        return null
    }
}

const round2 = (n: number) => Math.round(n * 100) / 100

/** ปรับสำเนา sampler ของการสร้างข้อความครั้งนี้ตามจำนวนตัวละครและความแรงเครื่อง */
export function applyWhifSamplerTune<T>(chatId: number | string, samplers: T): T {
    const tune = activeTune(chatId)
    const s = samplers as any
    if (!tune || !s || typeof s !== 'object') return samplers
    const bump = (key: string, delta: number, max: number) => {
        if (delta > 0 && typeof s[key] === 'number') s[key] = round2(Math.min(max, s[key] + delta))
    }
    bump('temp', tune.tempBoost, 1.5)
    bump('top_p', tune.topPBoost, 0.99)
    for (const repKey of ['rep_pen', 'penalty_repeat', 'repeat_penalty']) {
        bump(repKey, tune.repBoost, 1.3)
    }
    if (typeof s.genamt === 'number') {
        s.genamt = Math.min(tune.maxTokens, Math.max(1, s.genamt + tune.genBoost))
    }
    return samplers
}

/** ลดความยาว context ของการสร้างข้อความครั้งนี้ให้ไม่เกินเพดานตามแรม (ลดอย่างเดียว ไม่เพิ่ม) */
export function applyWhifConfigTune<T>(chatId: number | string, config: T): T {
    const tune = activeTune(chatId)
    const c = config as any
    if (!tune || !c || typeof c !== 'object') return config
    if (typeof c.context_length === 'number' && c.context_length > tune.contextCap) {
        c.context_length = tune.contextCap
    }
    return config
}
`)

writeFile('lib/whif/modelTune.ts', `import { useLocalPreferences } from '@lib/engine/Local/preferences'

import { getWhifDeviceProfile } from './device'
import { useWhifStore } from './store'

export type WhifModelSetup = {
    context_length: number
    threads: number
    batch: number
    summary: string
}

/** ค่าโมเดลในเครื่องที่แนะนำตามแรม (ไม่แตะ GPU layers/devices เพราะขึ้นกับ backend ของเครื่อง) */
export function recommendLocalSetup(ramMb?: number): WhifModelSetup {
    let context_length = 4096
    let threads = 4
    let batch = 512
    if (ramMb && ramMb < 7000) {
        context_length = 2048
        batch = 256
    } else if (ramMb && ramMb >= 11000) {
        context_length = 8192
        threads = 6
    }
    const ramText = ramMb ? Math.round(ramMb / 1024) + 'GB' : 'ไม่ทราบแรม'
    return {
        context_length,
        threads,
        batch,
        summary: ramText + ' → Ctx ' + context_length + ' • Threads ' + threads + ' • Batch ' + batch,
    }
}

/**
 * ตั้งค่าโมเดลในเครื่องให้เหมาะกับเครื่อง
 * force=false: ทำครั้งเดียวต่อแรมที่ตรวจเจอ และเฉพาะเมื่อผู้ใช้ยังไม่เคยแก้ค่า (ยังเป็นค่าเริ่มต้นของแอป)
 * force=true : ตั้งทับทันที (ปุ่มกดเอง)
 */
export function applyWhifModelSetup(force: boolean): { applied: boolean; summary: string } {
    const dev = getWhifDeviceProfile()
    const rec = recommendLocalSetup(dev.ramMb)
    const prefs = useLocalPreferences.getState()
    const cfg = prefs.config
    const whif = useWhifStore.getState()

    if (!force) {
        if (!whif.autoTuneEnabled) return { applied: false, summary: rec.summary }
        if (dev.ramMb && whif.modelSetupRamMb === dev.ramMb) return { applied: false, summary: rec.summary }
        const untouched =
            cfg.context_length === 4096 && cfg.threads === 4 && cfg.batch === 512 && cfg.gpu_layers === 0
        if (!untouched) {
            whif.setModelSetupRamMb(dev.ramMb)
            return { applied: false, summary: rec.summary }
        }
    }

    prefs.setConfig({
        ...cfg,
        context_length: rec.context_length,
        threads: rec.threads,
        batch: rec.batch,
    })
    whif.setModelSetupRamMb(dev.ramMb)
    return { applied: true, summary: rec.summary }
}
`)

writeFile('lib/whif/WhifSceneHeader.tsx', `import { useEffect, useState } from 'react'
import { Modal, Pressable, ScrollView, Text, View } from 'react-native'

import { Characters } from '@lib/state/characters'
import { useChatState } from '@lib/state/chat/state'

import { applyWhifModelSetup } from './modelTune'
import { clamp100, defaultStatusMap, levelLabelTh, useWhifStore, WHIF_GUEST_PRESETS } from './store'
import { WHIF_STATUS_KEYS, WHIF_STATUS_TH, type WhifStatusKey } from './types'

const STEP = 5

const card = {
    backgroundColor: 'rgba(15, 23, 42, 0.96)',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 14,
} as const

const smallBtn = (bg: string, border?: string) =>
    ({
        backgroundColor: bg,
        paddingHorizontal: 8,
        paddingVertical: 5,
        borderRadius: 9,
        borderWidth: border ? 1 : 0,
        borderColor: border,
    }) as const

export default function WhifSceneHeader() {
    const chatId = useChatState((s) => s.id)
    const characterId = Characters.useCharacterState((s) => s.id)
    const characterName = Characters.useCharacterState((s) => s.card?.name ?? 'ตัวละคร')

    const [expanded, setExpanded] = useState(false)
    const [guestModalOpen, setGuestModalOpen] = useState(false)
    const [modelNote, setModelNote] = useState('')

    const roomId = String(chatId ?? 'default-chat')
    const room = useWhifStore((s) => s.rooms[roomId])
    const tune = useWhifStore((s) => s.tune)
    const autoTuneEnabled = useWhifStore((s) => s.autoTuneEnabled)
    const setAutoTuneEnabled = useWhifStore((s) => s.setAutoTuneEnabled)
    const ensureRoom = useWhifStore((s) => s.ensureRoom)
    const toggleGuest = useWhifStore((s) => s.toggleGuest)
    const adjustStatus = useWhifStore((s) => s.adjustStatus)
    const undoStatus = useWhifStore((s) => s.undoStatus)
    const resetStatus = useWhifStore((s) => s.resetStatus)
    const runSceneAutoTune = useWhifStore((s) => s.runSceneAutoTune)

    // ตั้งค่าโมเดลในเครื่องตามแรมให้อัตโนมัติ (ครั้งเดียว และเฉพาะเมื่อยังไม่เคยแก้ค่า)
    useEffect(() => {
        try {
            const r = applyWhifModelSetup(false)
            if (r.applied) setModelNote('ตั้งค่าโมเดลให้แล้ว: ' + r.summary)
        } catch {
            // ไม่ให้การตั้งค่าอัตโนมัติทำให้หน้าแชทพัง
        }
    }, [])

    useEffect(() => {
        if (chatId !== undefined) {
            ensureRoom(chatId, characterId, characterName)
            runSceneAutoTune(chatId)
        }
    }, [chatId, characterId, characterName, ensureRoom, runSceneAutoTune])

    if (chatId === undefined) return null

    const values = room?.values ?? defaultStatusMap()
    const guests = room?.guests ?? []
    const canUndo = (room?.history?.length ?? 0) > 0

    return (
        <View pointerEvents="box-none" style={{ position: 'absolute', top: 6, left: 8, right: 8, zIndex: 60 }}>
            <View
                style={{
                    ...card,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                    gap: 6,
                }}>
                <View style={{ flex: 1 }}>
                    <Text style={{ color: '#f8fafc', fontSize: 12, fontWeight: '700' }} numberOfLines={1}>
                        {'Whif AI • ' + characterName}
                    </Text>
                    <Text style={{ color: '#94a3b8', fontSize: 10 }} numberOfLines={1}>
                        {autoTuneEnabled ? tune.summary : 'Auto-Tune ปิดอยู่'}
                    </Text>
                </View>
                <Pressable onPress={() => setGuestModalOpen(true)} style={smallBtn('#4338ca')}>
                    <Text style={{ color: '#ffffff', fontSize: 11, fontWeight: '700' }}>
                        {'+ ฉาก (' + guests.length + ')'}
                    </Text>
                </Pressable>
                <Pressable onPress={() => setExpanded((v) => !v)} style={smallBtn('#1e293b', '#475569')}>
                    <Text style={{ color: '#e2e8f0', fontSize: 11, fontWeight: '700' }}>
                        {expanded ? 'ซ่อน ▲' : 'สเตตัส ▼'}
                    </Text>
                </Pressable>
            </View>

            {expanded && (
                <View style={{ ...card, marginTop: 6, padding: 10, gap: 6 }}>
                    {WHIF_STATUS_KEYS.map((key: WhifStatusKey) => {
                        const val = clamp100(values[key] ?? 0)
                        return (
                            <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                                <Text style={{ color: '#e2e8f0', fontSize: 11, width: 104 }}>
                                    {WHIF_STATUS_TH[key] + ' ' + val + ' (' + levelLabelTh(val) + ')'}
                                </Text>
                                <View
                                    style={{
                                        flex: 1,
                                        height: 7,
                                        borderRadius: 4,
                                        backgroundColor: '#1e293b',
                                        overflow: 'hidden',
                                        flexDirection: 'row',
                                    }}>
                                    <View style={{ flex: Math.max(0.001, val), backgroundColor: '#6366f1' }} />
                                    <View style={{ flex: Math.max(0.001, 100 - val) }} />
                                </View>
                                <Pressable
                                    onPress={() => adjustStatus(chatId, key, -STEP, characterId)}
                                    hitSlop={6}
                                    style={stepBtn('#7f1d1d')}>
                                    <Text style={{ color: '#fecaca', fontSize: 13, fontWeight: '700' }}>-</Text>
                                </Pressable>
                                <Pressable
                                    onPress={() => adjustStatus(chatId, key, STEP, characterId)}
                                    hitSlop={6}
                                    style={stepBtn('#14532d')}>
                                    <Text style={{ color: '#bbf7d0', fontSize: 13, fontWeight: '700' }}>+</Text>
                                </Pressable>
                            </View>
                        )
                    })}

                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                        <Pressable
                            onPress={() => undoStatus(chatId)}
                            disabled={!canUndo}
                            style={{ ...actionBtn('#1e293b', '#475569'), opacity: canUndo ? 1 : 0.4 }}>
                            <Text style={{ color: '#f8fafc', fontSize: 11, fontWeight: '600' }}>ย้อนกลับ</Text>
                        </Pressable>
                        <Pressable
                            onPress={() => resetStatus(chatId, characterId)}
                            style={actionBtn('#1e293b', '#475569')}>
                            <Text style={{ color: '#f8fafc', fontSize: 11, fontWeight: '600' }}>รีเซ็ตค่า</Text>
                        </Pressable>
                        <Pressable
                            onPress={() => setAutoTuneEnabled(!autoTuneEnabled)}
                            style={actionBtn(autoTuneEnabled ? '#065f46' : '#334155', autoTuneEnabled ? '#34d399' : '#475569')}>
                            <Text style={{ color: '#ecfdf5', fontSize: 11, fontWeight: '700' }}>
                                {autoTuneEnabled ? 'Auto-Tune: เปิด' : 'Auto-Tune: ปิด'}
                            </Text>
                        </Pressable>
                    </View>
                    <Pressable
                        onPress={() => {
                            const r = applyWhifModelSetup(true)
                            setModelNote('ตั้งค่าโมเดลแล้ว: ' + r.summary + ' (มีผลตอนโหลดโมเดลครั้งถัดไป)')
                        }}
                        style={actionBtn('#1e293b', '#475569')}>
                        <Text style={{ color: '#f8fafc', fontSize: 11, fontWeight: '600' }}>
                            ตั้งค่าโมเดลตามเครื่องนี้ (Ctx / Threads / Batch)
                        </Text>
                    </Pressable>
                    {modelNote !== '' && <Text style={{ color: '#6ee7b7', fontSize: 10 }}>{modelNote}</Text>}
                    <Text style={{ color: '#64748b', fontSize: 10 }}>
                        Auto-Tune ปรับ temp/top-p/rep/ความยาวตอบ ตามจำนวนตัวละคร และลดความยาว context ไม่ให้เกินแรมเครื่อง (ปิดเพื่อใช้ค่า sampler ของคุณล้วนๆ)
                    </Text>
                </View>
            )}

            <Modal
                visible={guestModalOpen}
                transparent
                animationType="fade"
                onRequestClose={() => setGuestModalOpen(false)}>
                <View style={{ flex: 1, backgroundColor: 'rgba(2, 6, 23, 0.75)', justifyContent: 'center', padding: 18 }}>
                    <View
                        style={{
                            backgroundColor: '#0f172a',
                            borderRadius: 16,
                            borderWidth: 1,
                            borderColor: '#334155',
                            padding: 16,
                            gap: 10,
                        }}>
                        <Text style={{ color: '#f8fafc', fontSize: 15, fontWeight: '700' }}>
                            ดึงตัวละครเข้ามามีส่วนร่วมในฉาก
                        </Text>
                        <Text style={{ color: '#94a3b8', fontSize: 12 }}>{tune.summary}</Text>
                        <ScrollView style={{ maxHeight: 260 }} contentContainerStyle={{ gap: 8 }}>
                            {WHIF_GUEST_PRESETS.map((guest) => {
                                const active = guests.some((g) => g.id === guest.id)
                                return (
                                    <Pressable
                                        key={guest.id}
                                        onPress={() => toggleGuest(chatId, guest)}
                                        style={{
                                            padding: 11,
                                            borderRadius: 11,
                                            backgroundColor: active ? '#312e81' : '#1e293b',
                                            borderWidth: 1,
                                            borderColor: active ? '#818cf8' : '#334155',
                                            flexDirection: 'row',
                                            justifyContent: 'space-between',
                                            alignItems: 'center',
                                            gap: 8,
                                        }}>
                                        <View style={{ flex: 1 }}>
                                            <Text style={{ color: '#f8fafc', fontSize: 13, fontWeight: '700' }}>
                                                {guest.name}
                                            </Text>
                                            <Text style={{ color: '#cbd5e1', fontSize: 11 }}>
                                                {guest.roleHint + ' • ' + guest.traits.join(', ')}
                                            </Text>
                                        </View>
                                        <Text
                                            style={{
                                                color: active ? '#c7d2fe' : '#94a3b8',
                                                fontSize: 11,
                                                fontWeight: '700',
                                            }}>
                                            {active ? 'อยู่ในฉาก ✓' : '+ ดึงเข้า'}
                                        </Text>
                                    </Pressable>
                                )
                            })}
                        </ScrollView>
                        <Pressable
                            onPress={() => setGuestModalOpen(false)}
                            style={{ marginTop: 4, paddingVertical: 10, borderRadius: 10, backgroundColor: '#4f46e5', alignItems: 'center' }}>
                            <Text style={{ color: '#ffffff', fontSize: 13, fontWeight: '700' }}>ยืนยันฉาก</Text>
                        </Pressable>
                    </View>
                </View>
            </Modal>
        </View>
    )
}

const stepBtn = (bg: string) =>
    ({
        width: 26,
        height: 22,
        borderRadius: 6,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
    }) as const

const actionBtn = (bg: string, border: string) =>
    ({
        flex: 1,
        paddingVertical: 7,
        borderRadius: 9,
        backgroundColor: bg,
        borderWidth: 1,
        borderColor: border,
        alignItems: 'center',
    }) as const
`)

writeFile('lib/whif/WhifTraitCard.tsx', `import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'

import type { CharacterCard } from '@lib/state/characters'

import { useWhifStore } from './store'

const TRAIT_MARKER = /\\n?\\[นิสัยเริ่มต้น:[^\\]]*\\]/g

type Props = {
    characterId: number | string
    card: CharacterCard
    onChange: (card: CharacterCard) => void
}

export default function WhifTraitCard({ characterId, card, onChange }: Props) {
    const [includeNsfw, setIncludeNsfw] = useState(true)
    const safeId = String(characterId || 'draft-char')
    const persona = useWhifStore((s) => s.personas[safeId])
    const randomizePersona = useWhifStore((s) => s.randomizePersona)

    const handleRandomize = () => {
        const profile = randomizePersona(safeId, card?.name || 'ตัวละคร', includeNsfw)
        const line = '[นิสัยเริ่มต้น: ' + profile.traits.join(', ') + ' (อายุ ' + profile.age + '+, ปฏิเสธได้)]'
        const baseDesc = String(card?.description ?? '').replace(TRAIT_MARKER, '').trimEnd()
        onChange({ ...card, description: baseDesc ? baseDesc + '\\n' + line : line })
    }

    return (
        <View
            style={{
                marginHorizontal: 16,
                padding: 14,
                borderRadius: 14,
                backgroundColor: '#0f172a',
                borderWidth: 1,
                borderColor: '#334155',
                gap: 10,
            }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ color: '#f8fafc', fontSize: 14, fontWeight: '700' }}>
                    Whif AI • สุ่มนิสัยและค่าเริ่มต้น
                </Text>
                <Pressable
                    onPress={() => setIncludeNsfw((v) => !v)}
                    style={{
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 8,
                        backgroundColor: includeNsfw ? '#881337' : '#1e293b',
                        borderWidth: 1,
                        borderColor: includeNsfw ? '#fb7185' : '#475569',
                    }}>
                    <Text style={{ color: '#ffffff', fontSize: 11, fontWeight: '700' }}>
                        {includeNsfw ? 'โหมด NSFW: เปิด' : 'โหมด NSFW: ปิด'}
                    </Text>
                </Pressable>
            </View>

            <Pressable
                onPress={handleRandomize}
                style={{ paddingVertical: 10, borderRadius: 10, backgroundColor: '#4f46e5', alignItems: 'center' }}>
                <Text style={{ color: '#ffffff', fontSize: 13, fontWeight: '700' }}>สุ่มนิสัยใหม่</Text>
            </Pressable>

            <Text style={{ color: '#cbd5e1', fontSize: 12, lineHeight: 17 }}>
                {persona && persona.traits.length > 0
                    ? 'นิสัยปัจจุบัน: ' + persona.traits.join(', ') + ' (แนบเข้าท้าย Description แล้ว กด Save เพื่อบันทึก)'
                    : 'กด "สุ่มนิสัยใหม่" เพื่อกำหนดนิสัยเริ่มต้นและค่าสเตตัสให้ตัวละครนี้'}
            </Text>
        </View>
    )
}
`)

writeFile('app/chat.tsx', `import { View } from 'react-native'

import ChatScreen from '@screens/ChatScreen'

import WhifSceneHeader from '@lib/whif/WhifSceneHeader'

export default function ChatRoute() {
    return (
        <View style={{ flex: 1 }}>
            <ChatScreen />
            <WhifSceneHeader />
        </View>
    )
}
`)

// ---- patch โค้ด ChatterUI ----
patchFile('lib/engine/generation/inputs.ts', [
    {
        label: 'import whif',
        from: "import { getDataSources } from '../DataSources'\n",
        to: "import { getDataSources } from '../DataSources'\nimport { applyWhifConfigTune, applyWhifSamplerTune, withWhifScene } from '@lib/whif/store'\n",
        guard: 'withWhifScene } from',
    },
    {
        label: 'ฉีดสถานะ/คำสั่งแท็กเข้า prompt ของตัวละคร',
        from: '        character: copyInputs(character),',
        to: '        character: withWhifScene(chatId, copyInputs(character)),',
        guard: 'withWhifScene(chatId',
    },
    {
        label: 'auto-tune sampler',
        from: '        samplers: copyInputs(getCurrentSampler()),',
        to: '        samplers: applyWhifSamplerTune(chatId, copyInputs(getCurrentSampler())),',
        guard: 'applyWhifSamplerTune(chatId',
    },
    {
        label: 'auto-tune context',
        regex: /( +)localConfig: (copyInputs\([A-Za-z.]+\.getState\(\)\.config\)),/,
        to: (indent, expr) => indent + 'localConfig: applyWhifConfigTune(chatId, ' + expr + '),',
        guard: 'applyWhifConfigTune(chatId',
    },
])

patchFile('lib/engine/generation/lifecycle.ts', [
    {
        label: 'import whif',
        from: "import { mmkv } from '@lib/storage/MMKV'\n",
        to: "import { mmkv } from '@lib/storage/MMKV'\nimport { cleanWhifReplyText, processWhifModelReply } from '@lib/whif/store'\n",
        guard: 'processWhifModelReply }',
    },
    {
        label: 'อ่านแท็กสถานะตอนเซฟคำตอบ',
        from: 'updateSwipe(generation.swipeId, generation.text, {',
        to: 'updateSwipe(generation.swipeId, processWhifModelReply(generation.chatId, generation.text), {',
        guard: 'processWhifModelReply(generation.chatId',
    },
    {
        label: 'ตัดแท็กออกจากข้อความแจ้งเตือน',
        from: '                text: generation.text,',
        to: '                text: cleanWhifReplyText(generation.text),',
        guard: 'cleanWhifReplyText(generation.text)',
    },
])

patchFile('screens/CharacterEditorScreen.tsx', [
    {
        label: 'import WhifTraitCard',
        from: "import { Theme } from '@lib/theme/ThemeManager'\n",
        to: "import { Theme } from '@lib/theme/ThemeManager'\nimport WhifTraitCard from '@lib/whif/WhifTraitCard'\n",
        guard: 'import WhifTraitCard',
    },
    {
        label: 'วางการ์ดสุ่มนิสัย',
        from: 'contentContainerStyle={{ rowGap: 8, paddingBottom: 24 }}>',
        to: 'contentContainerStyle={{ rowGap: 8, paddingBottom: 24 }}>\n                        <WhifTraitCard\n                            characterId={characterId}\n                            card={cardDraft}\n                            onChange={updateCardDraft}\n                        />',
        guard: '<WhifTraitCard',
    },
])

// ---- ชื่อแอป / package / SDK ----
const configPath = ['app.config.ts', 'app.config.js', 'app.config.mjs']
    .map((f) => path.join(upstreamRoot, f))
    .find((p) => fs.existsSync(p))
if (configPath) {
    let cfg = fs.readFileSync(configPath, 'utf8')
    const before = cfg
    const appName = process.env.APP_NAME || 'Whif AI'
    const appPackage = process.env.APP_PACKAGE || 'com.whifai.chat'
    const minSdk = Number(process.env.MIN_SDK || 34)
    const compileSdk = Number(process.env.COMPILE_SDK || 37)
    const targetSdk = Number(process.env.TARGET_SDK || 37)

    cfg = cfg
        .split("'com.Vali98.ChatterUIDev'").join("'" + appPackage + ".dev'")
        .split("'com.Vali98.ChatterUI'").join("'" + appPackage + "'")
        .split("IS_DEV ? 'ChatterUI (DEV)' : 'ChatterUI'").join("IS_DEV ? '" + appName + " (DEV)' : '" + appName + "'")

    if (!cfg.includes('minSdkVersion: ' + minSdk) && cfg.includes('largeHeap: true,')) {
        cfg = cfg.split('largeHeap: true,').join(
            'largeHeap: true,\n                        minSdkVersion: ' + minSdk + ',\n                        compileSdkVersion: ' + compileSdk + ',\n                        targetSdkVersion: ' + targetSdk + ','
        )
    }
    if (cfg === before) console.warn('[WARN] ไม่พบข้อความชื่อแอป/package ใน ' + configPath + ' ชื่อแอปอาจยังเป็น ChatterUI')
    fs.writeFileSync(configPath, cfg, 'utf8')
    console.log('[OK] Customized ' + path.basename(configPath))
} else {
    console.warn('[WARN] ไม่พบ app.config.* ข้ามการตั้งชื่อแอป')
}

console.log('[DONE] Whif AI patch completed.')
