import fs from 'node:fs'
import path from 'node:path'

const upstreamRoot = process.argv[2] || 'upstream'

function writeFile(relPath, content) {
    const absPath = path.join(upstreamRoot, relPath)
    fs.mkdirSync(path.dirname(absPath), { recursive: true })
    fs.writeFileSync(absPath, content, 'utf8')
    console.log(`[OK] Wrote ${relPath}`)
}

function patchFile(relPath, steps) {
    const absPath = path.join(upstreamRoot, relPath)
    if (!fs.existsSync(absPath)) {
        console.warn(`[WARN] Target not found, skipped: ${relPath}`)
        return
    }
    let content = fs.readFileSync(absPath, 'utf8')
    let modified = false

    for (const step of steps) {
        if (step.guard && content.includes(step.guard)) continue
        if (!content.includes(step.from)) {
            console.warn(`[WARN] Anchor missing in ${relPath} (${step.label})`)
            continue
        }
        content = content.split(step.from).join(step.to)
        modified = true
    }

    if (modified) {
        fs.writeFileSync(absPath, content, 'utf8')
        console.log(`[OK] Patched ${relPath}`)
    }
}

function findSourceFiles(rootDir, matcher) {
    const matches = []
    const ignored = new Set(['node_modules', 'android', 'ios', '.git', '.expo', 'build', 'dist'])

    function scan(dirRel) {
        const dirAbs = path.join(rootDir, dirRel)
        if (!fs.existsSync(dirAbs)) return
        for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
            if (ignored.has(entry.name)) continue
            const nextRel = dirRel ? path.posix.join(dirRel, entry.name) : entry.name
            if (entry.isDirectory()) {
                scan(nextRel)
            } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
                try {
                    const txt = fs.readFileSync(path.join(rootDir, nextRel), 'utf8')
                    if (matcher(nextRel, txt)) matches.push(nextRel)
                } catch {
                    // skip unreadable file
                }
            }
        }
    }

    scan('')
    return matches
}

// 1) Types & Scene Context Scaler
writeFile(
    'lib/whif/types.ts',
    String.raw`export const WHIF_STATUS_KEYS = [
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

export type WhifTunePreset = {
    totalCast: number
    contextLength: number
    temperature: number
    repeatPenalty: number
    summary: string
}
`
)

writeFile(
    'lib/whif/contextScaler.ts',
    String.raw`import type { WhifTunePreset } from './types'

export function computeSceneTune(params: {
    guestCount: number
    currentContext?: number
    modelMaxContext?: number
    ramMb?: number
}): WhifTunePreset {
    const guests = Math.max(0, Math.floor(params.guestCount || 0))
    const totalCast = 1 + guests
    const ramMb = typeof params.ramMb === 'number' && params.ramMb > 0 ? params.ramMb : 8192
    const ramCap = ramMb >= 10000 ? 8192 : ramMb >= 7000 ? 4096 : 2048
    const modelCap =
        typeof params.modelMaxContext === 'number' && params.modelMaxContext > 0
            ? params.modelMaxContext
            : ramCap
    const maxCtx = Math.min(ramCap, modelCap)

    const baseCtx =
        typeof params.currentContext === 'number' && params.currentContext > 0
            ? params.currentContext
            : 2048
    const contextLength = Math.max(1024, Math.min(maxCtx, baseCtx + guests * 1024))
    const temperature = Number(Math.min(1.12, 0.72 + guests * 0.07).toFixed(2))
    const repeatPenalty = Number(Math.min(1.2, 1.06 + guests * 0.025).toFixed(2))

    const summary =
        guests === 0
            ? `ฉากเดี่ยว • Ctx ${contextLength} • Temp ${temperature}`
            : `ร่วมฉาก ${totalCast} ตัวละคร • Ctx ${contextLength} • Temp ${temperature}`

    return {
        totalCast,
        contextLength,
        temperature,
        repeatPenalty,
        summary,
    }
}
`
)

// 2) Core Whif AI Store + Tag Processor + Thinking Filter
writeFile(
    'lib/whif/store.ts',
    String.raw`import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'

import { createMMKVStorage } from '@lib/storage/MMKV'

import { computeSceneTune } from './contextScaler'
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
    { id: 'nsfw_flirt', label: 'ยั่วยวนเปิดเผย (NSFW)', nsfw: true, bias: { desire: 25, arousal: 20, boldness: 15 } },
    { id: 'nsfw_shy_kink', label: 'เขินง่ายแต่ใฝ่รู้เรื่องบนเตียง (NSFW)', nsfw: true, bias: { shyness: 25, desire: 20, arousal: 10 } },
    { id: 'nsfw_heat', label: 'เร่าร้อนตามอารมณ์เมื่อสบายใจ (NSFW)', nsfw: true, bias: { desire: 20, arousal: 25, comfort: 15 } },
]

export const WHIF_GUEST_PRESETS: WhifGuestCharacter[] = [
    { id: 'guest_bestie', name: 'เพื่อนสนิทตัวป่วน', roleHint: 'คอยแซวและเปิดประเด็น', traits: ['ชอบแกล้ง', 'ขี้อ้อน'] },
    { id: 'guest_senpai', name: 'รุ่นพี่สายยั่ว', roleHint: 'ยั่วเก่งและคุมจังหวะบทสนทนา', traits: ['ชอบเป็นฝ่ายนำ', 'ยั่วยวนเปิดเผย (NSFW)'] },
    { id: 'guest_ally', name: 'คนคุ้นเคยสายซัพพอร์ต', roleHint: 'ช่วยคลายบรรยากาศและรับฟัง', traits: ['ขี้อายแต่ลึกๆ กล้า'] },
]

const TH_TO_KEY: Record<string, WhifStatusKey> = {
    สนิท: 'affection',
    ความสนิท: 'affection',
    ไว้ใจ: 'trust',
    ความไว้ใจ: 'trust',
    เขิน: 'shyness',
    ความเขิน: 'shyness',
    กล้า: 'boldness',
    ความกล้า: 'boldness',
    ปรารถนา: 'desire',
    ความปรารถนา: 'desire',
    สบายใจ: 'comfort',
    ความสบายใจ: 'comfort',
    เงี่ยน: 'arousal',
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

export function cleanWhifReplyText(raw: string): string {
    let out = String(raw ?? '')
    out = out.replace(/<think>[\s\S]*?<\/think>/gi, '')
    const trimmed = out.trim()
    if (/^(?:here'?s a thinking process|thinking process|let's analyze|analysis:|1\.\s*analyze)/i.test(trimmed)) {
        const quoted = trimmed.match(/"([^"\n]{3,}(?:\s+[^"\n]+)*)"\s*(?:<<[^>]*>>)?\s*$/m)
        if (quoted) {
            const tag = trimmed.match(/<<[^>]+>>/)
            out = `"${quoted[1]}"${tag ? ` ${tag[0]}` : ''}`
        } else {
            const tagOnly = trimmed.match(/<<[^>]+>>/)
            out = tagOnly ? tagOnly[0] : ''
        }
    }
    return out
        .replace(/<<[^<>]*>>/g, '')
        .replace(/<<[^<>]*$/, '')
        .trim()
}

const memoryFallback = new Map<string, string>()

function safeStorage(): StateStorage {
    let mmkv: StateStorage | null = null
    try {
        mmkv = createMMKVStorage() as unknown as StateStorage
    } catch {
        mmkv = null
    }
    return {
        getItem: (name) => {
            try {
                if (mmkv && typeof mmkv.getItem === 'function') {
                    const val = mmkv.getItem(name)
                    if (val !== null && val !== undefined) return val
                }
            } catch {
                // fallback
            }
            return memoryFallback.get(name) ?? null
        },
        setItem: (name, value) => {
            memoryFallback.set(name, value)
            try {
                if (mmkv && typeof mmkv.setItem === 'function') {
                    mmkv.setItem(name, value)
                }
            } catch {
                // ignore
            }
        },
        removeItem: (name) => {
            memoryFallback.delete(name)
            try {
                if (mmkv && typeof mmkv.removeItem === 'function') {
                    mmkv.removeItem(name)
                }
            } catch {
                // ignore
            }
        },
    }
}

type WhifStore = {
    personas: Record<string, WhifPersonaProfile>
    rooms: Record<string, WhifSceneRoom>
    tune: WhifTunePreset
    randomizePersona: (id: string | number, name?: string, includeNsfw?: boolean) => WhifPersonaProfile
    ensureRoom: (chatId: string | number, mainId?: string | number, mainName?: string) => WhifSceneRoom
    toggleGuest: (chatId: string | number, guest: WhifGuestCharacter) => void
    adjustStatus: (chatId: string | number, key: WhifStatusKey, delta: number, mainId?: string | number) => void
    undoStatus: (chatId: string | number) => void
    resetStatus: (chatId: string | number, mainId?: string | number) => void
    applyReplyTags: (chatId: string | number, rawText: string) => string
    runSceneAutoTune: (chatId: string | number, currentContext?: number) => WhifTunePreset
    buildScenePrompt: (chatId: string | number, characterName?: string, characterId?: string | number) => string
}

const makeInitialRoom = (
    chatId: string,
    mainName: string,
    persona?: WhifPersonaProfile
): WhifSceneRoom => ({
    chatId,
    mainName,
    guests: [],
    values: defaultStatusMap(persona?.baseValues),
    history: [],
    persona,
})

export const useWhifStore = create<WhifStore>()(
    persist(
        (set, get) => ({
            personas: {},
            rooms: {},
            tune: computeSceneTune({ guestCount: 0 }),

            randomizePersona: (id, name = 'ตัวละคร', includeNsfw = true) => {
                const safeId = String(id || 'draft-char')
                const pool = WHIF_TRAIT_POOL.filter((t) => includeNsfw || !t.nsfw)
                const activePool = pool.length > 0 ? pool : WHIF_TRAIT_POOL
                const count = Math.random() < 0.5 ? 1 : 2
                const picked = [...activePool].sort(() => Math.random() - 0.5).slice(0, count)
                const traits = picked.map((p) => p.label)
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
                        const biasVal = item.bias[k]
                        if (typeof biasVal === 'number') {
                            baseValues[k] = clamp100(baseValues[k] + biasVal)
                        }
                    }
                }

                const existing = get().personas[safeId]
                const profile: WhifPersonaProfile = {
                    id: safeId,
                    name: String(name || existing?.name || 'ตัวละคร'),
                    age,
                    traits,
                    canRefuse: true,
                    baseValues,
                }

                set((state) => ({
                    personas: { ...state.personas, [safeId]: profile },
                }))
                return profile
            },

            ensureRoom: (chatId, mainId, mainName = 'ตัวละครหลัก') => {
                const safeChat = String(chatId || 'default-chat')
                const current = get().rooms[safeChat]
                if (current) return current
                const persona = mainId !== undefined ? get().personas[String(mainId)] : undefined
                const room = makeInitialRoom(safeChat, String(mainName || 'ตัวละครหลัก'), persona)
                set((state) => ({
                    rooms: { ...state.rooms, [safeChat]: room },
                }))
                return room
            },

            toggleGuest: (chatId, guest) => {
                const safeChat = String(chatId || 'default-chat')
                set((state) => {
                    const room = state.rooms[safeChat] ?? makeInitialRoom(safeChat, 'ตัวละครหลัก')
                    const exists = room.guests.some((g) => g.id === guest.id)
                    const nextGuests = exists
                        ? room.guests.filter((g) => g.id !== guest.id)
                        : [...room.guests, guest]
                    const nextTune = computeSceneTune({ guestCount: nextGuests.length })
                    return {
                        tune: nextTune,
                        rooms: {
                            ...state.rooms,
                            [safeChat]: { ...room, guests: nextGuests },
                        },
                    }
                })
            },

            adjustStatus: (chatId, key, delta, mainId) => {
                const safeChat = String(chatId || 'default-chat')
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
                const safeChat = String(chatId || 'default-chat')
                set((state) => {
                    const room = state.rooms[safeChat]
                    if (!room || room.history.length === 0) return state
                    const prev = room.history[room.history.length - 1]
                    return {
                        rooms: {
                            ...state.rooms,
                            [safeChat]: {
                                ...room,
                                values: prev,
                                history: room.history.slice(0, -1),
                            },
                        },
                    }
                })
            },

            resetStatus: (chatId, mainId) => {
                const safeChat = String(chatId || 'default-chat')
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

            applyReplyTags: (chatId, rawText) => {
                const safeChat = String(chatId || 'default-chat')
                const src = String(rawText ?? '')
                const tagMatches = [...src.matchAll(/<<([^<>]*)>>/g)]

                if (tagMatches.length > 0) {
                    set((state) => {
                        const room = state.rooms[safeChat] ?? makeInitialRoom(safeChat, 'ตัวละครหลัก')
                        const nextValues: WhifStatusMap = { ...room.values }
                        let positiveBudget = 15
                        let changed = false

                        for (const match of tagMatches) {
                            const body = String(match[1] ?? '').trim()
                            if (!body || body.includes('ไม่เปลี่ยน')) continue

                            for (const part of body.split(/[|,]/)) {
                                const parsed = part.trim().match(/^([^\s+\-0-9]+)\s*([+-])\s*(\d+(?:\.\d+)?)$/)
                                if (!parsed) continue
                                const key = TH_TO_KEY[parsed[1].trim()]
                                if (!key) continue
                                const sign = parsed[2] === '-' ? -1 : 1
                                const magRaw = Math.round(parseFloat(parsed[3]))
                                if (Number.isNaN(magRaw) || magRaw <= 0) continue

                                let mag = Math.min(10, Math.max(1, magRaw))
                                if (sign > 0) {
                                    mag = Math.min(mag, Math.max(1, positiveBudget))
                                    positiveBudget = Math.max(0, positiveBudget - mag)
                                }

                                let updated = clamp100(nextValues[key] + sign * mag)
                                if (updated === nextValues[key]) {
                                    if (sign > 0 && nextValues[key] >= 95) {
                                        updated = clamp100(nextValues[key] - 2)
                                    } else if (sign < 0 && nextValues[key] <= 5) {
                                        updated = clamp100(nextValues[key] + 2)
                                    }
                                }

                                if (updated !== nextValues[key]) {
                                    nextValues[key] = updated
                                    changed = true
                                }
                            }
                        }

                        if (!changed) return state
                        return {
                            rooms: {
                                ...state.rooms,
                                [safeChat]: {
                                    ...room,
                                    history: [...room.history.slice(-19), { ...room.values }],
                                    values: nextValues,
                                },
                            },
                        }
                    })
                }

                return cleanWhifReplyText(src)
            },

            runSceneAutoTune: (chatId, currentContext) => {
                const safeChat = String(chatId || 'default-chat')
                const room = get().rooms[safeChat]
                const guestCount = room?.guests?.length ?? 0
                const preset = computeSceneTune({ guestCount, currentContext })
                set({ tune: preset })
                return preset
            },

            buildScenePrompt: (chatId, characterName = 'ตัวละคร', characterId) => {
                const safeChat = String(chatId || 'default-chat')
                const state = get()
                const persona = characterId !== undefined ? state.personas[String(characterId)] : undefined
                const room = state.rooms[safeChat] ?? makeInitialRoom(safeChat, characterName, persona)
                const v = room.values

                const statusLine = WHIF_STATUS_KEYS.map(
                    (k) => `${WHIF_STATUS_TH[k]}:${levelLabelTh(v[k])}(${v[k]})`
                ).join(' | ')

                const activeTraits = room.persona?.traits?.length
                    ? room.persona.traits
                    : persona?.traits ?? []
                const traitText =
                    activeTraits.length > 0
                        ? `นิสัย ${activeTraits.join(', ')} (อายุ 18+, ปฏิเสธได้ตามความสบายใจ)`
                        : 'อายุ 18+, ปฏิเสธได้ตามความสบายใจ'

                const guestText =
                    room.guests.length > 0
                        ? `ตัวละครในฉาก: ${characterName} (หลัก) + ${room.guests
                              .map((g) => `${g.name} [${g.traits.join(', ') || g.roleHint}]`)
                              .join(' / ')} (แยกบทพูดชัดเจน)`
                        : `ตัวละครในฉาก: ${characterName} (หลัก)`

                return [
                    `[${guestText}]`,
                    `[สถานะ ${characterName}: ${statusLine} | ${traitText}]`,
                    '[ปรารถนา=ใจชอบ, เงี่ยน=อารมณ์ทางกาย, สบายใจ=ตัวคุมจังหวะ/การยินยอม ตอบเป็นบทพูด/ท่าทีตัวละครภาษาไทยทันที ห้ามเขียนวิเคราะห์หรือ thinking]',
                    '[ทุกเทิร์นให้ปิดท้ายด้วยแท็ก <<ชื่อค่า+1..5|ชื่อค่า-1..5>> ตามผลของเทิร์นนี้ หรือ <<ไม่เปลี่ยน>> ห้ามอธิบายแท็ก]',
                ].join('\n')
            },
        }),
        {
            name: 'whif-ai-store-v1',
            version: 1,
            storage: createJSONStorage(() => safeStorage()),
        }
    )
)

export function processWhifModelReply(chatId: string | number, rawText: string): string {
    try {
        return useWhifStore.getState().applyReplyTags(chatId, rawText)
    } catch {
        return cleanWhifReplyText(String(rawText ?? ''))
    }
}

export function injectWhifScenePrompt(
    chatId: string | number,
    userPrompt: string,
    characterName?: string,
    characterId?: string | number
): string {
    try {
        const base = String(userPrompt ?? '').trim()
        const block = useWhifStore.getState().buildScenePrompt(chatId, characterName, characterId)
        if (!block || base.includes('[สถานะ ')) return base
        return base ? `${base}\n\n${block}` : block
    } catch {
        return String(userPrompt ?? '')
    }
}
`
)

// 3) Redesigned Whif Scene Header + 7-Status Bar + Guest Cast Picker
writeFile(
    'lib/whif/WhifSceneHeader.tsx',
    String.raw`import { useEffect, useState } from 'react'
import { Modal, Pressable, ScrollView, Text, View } from 'react-native'

import { Characters } from '@lib/state/characters'
import { useChatState } from '@lib/state/chat/state'

import {
    clamp100,
    defaultStatusMap,
    levelLabelTh,
    useWhifStore,
    WHIF_GUEST_PRESETS,
} from './store'
import { WHIF_STATUS_KEYS, WHIF_STATUS_TH, type WhifStatusKey } from './types'

const STEP = 5

export default function WhifSceneHeader() {
    const chatId = useChatState((s) => s.id)
    const characterId = Characters.useCharacterState((s) => s.id)
    const characterName = Characters.useCharacterState((s) => s.card?.name ?? 'ตัวละคร')

    const [expanded, setExpanded] = useState(true)
    const [guestModalOpen, setGuestModalOpen] = useState(false)

    const roomId = String(chatId ?? 'default-chat')
    const room = useWhifStore((s) => s.rooms[roomId])
    const tune = useWhifStore((s) => s.tune)
    const ensureRoom = useWhifStore((s) => s.ensureRoom)
    const toggleGuest = useWhifStore((s) => s.toggleGuest)
    const adjustStatus = useWhifStore((s) => s.adjustStatus)
    const undoStatus = useWhifStore((s) => s.undoStatus)
    const resetStatus = useWhifStore((s) => s.resetStatus)

    useEffect(() => {
        if (chatId !== undefined) {
            ensureRoom(chatId, characterId, characterName)
        }
    }, [chatId, characterId, characterName, ensureRoom])

    if (chatId === undefined) return null

    const values = room?.values ?? defaultStatusMap()
    const guests = room?.guests ?? []
    const canUndo = (room?.history?.length ?? 0) > 0

    return (
        <View
            pointerEvents="box-none"
            style={{
                position: 'absolute',
                top: 6,
                left: 8,
                right: 8,
                zIndex: 60,
            }}>
            <View
                style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    backgroundColor: 'rgba(15, 23, 42, 0.94)',
                    borderWidth: 1,
                    borderColor: '#334155',
                    borderRadius: 14,
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                    gap: 6,
                }}>
                <View style={{ flex: 1 }}>
                    <Text style={{ color: '#f8fafc', fontSize: 12, fontWeight: '700' }} numberOfLines={1}>
                        Whif AI • {characterName}
                    </Text>
                    <Text style={{ color: '#94a3b8', fontSize: 10 }} numberOfLines={1}>
                        {guests.length > 0 ? `+${guests.length} ตัวละครร่วมฉาก • ` : ''}
                        {tune.summary}
                    </Text>
                </View>

                <Pressable
                    onPress={() => setGuestModalOpen(true)}
                    style={{
                        backgroundColor: '#4338ca',
                        paddingHorizontal: 8,
                        paddingVertical: 5,
                        borderRadius: 9,
                    }}>
                    <Text style={{ color: '#ffffff', fontSize: 11, fontWeight: '700' }}>
                        + ฉาก ({guests.length})
                    </Text>
                </Pressable>

                <Pressable
                    onPress={() => setExpanded((v) => !v)}
                    style={{
                        backgroundColor: '#1e293b',
                        paddingHorizontal: 8,
                        paddingVertical: 5,
                        borderRadius: 9,
                        borderWidth: 1,
                        borderColor: '#475569',
                    }}>
                    <Text style={{ color: '#e2e8f0', fontSize: 11, fontWeight: '700' }}>
                        {expanded ? 'ซ่อน ▲' : 'สเตตัส ▼'}
                    </Text>
                </Pressable>
            </View>

            {expanded && (
                <View
                    style={{
                        marginTop: 6,
                        backgroundColor: 'rgba(15, 23, 42, 0.97)',
                        borderWidth: 1,
                        borderColor: '#334155',
                        borderRadius: 14,
                        padding: 10,
                        gap: 6,
                    }}>
                    {WHIF_STATUS_KEYS.map((key: WhifStatusKey) => {
                        const val = clamp100(values[key] ?? 0)
                        return (
                            <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                                <Text style={{ color: '#e2e8f0', fontSize: 11, width: 96 }}>
                                    {WHIF_STATUS_TH[key]} {val} ({levelLabelTh(val)})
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
                                    <View style={{ flex: Math.max(1, val), backgroundColor: '#6366f1' }} />
                                    <View style={{ flex: Math.max(0, 100 - val) }} />
                                </View>
                                <Pressable
                                    onPress={() => adjustStatus(chatId, key, -STEP, characterId)}
                                    hitSlop={6}
                                    style={{
                                        width: 26,
                                        height: 22,
                                        borderRadius: 6,
                                        backgroundColor: '#7f1d1d',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                    }}>
                                    <Text style={{ color: '#fecaca', fontSize: 13, fontWeight: '700' }}>-</Text>
                                </Pressable>
                                <Pressable
                                    onPress={() => adjustStatus(chatId, key, STEP, characterId)}
                                    hitSlop={6}
                                    style={{
                                        width: 26,
                                        height: 22,
                                        borderRadius: 6,
                                        backgroundColor: '#14532d',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                    }}>
                                    <Text style={{ color: '#bbf7d0', fontSize: 13, fontWeight: '700' }}>+</Text>
                                </Pressable>
                            </View>
                        )
                    })}

                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                        <Pressable
                            onPress={() => undoStatus(chatId)}
                            disabled={!canUndo}
                            style={{
                                flex: 1,
                                paddingVertical: 7,
                                borderRadius: 9,
                                backgroundColor: '#1e293b',
                                borderWidth: 1,
                                borderColor: '#475569',
                                alignItems: 'center',
                                opacity: canUndo ? 1 : 0.4,
                            }}>
                            <Text style={{ color: '#f8fafc', fontSize: 11, fontWeight: '600' }}>ย้อนกลับ</Text>
                        </Pressable>
                        <Pressable
                            onPress={() => resetStatus(chatId, characterId)}
                            style={{
                                flex: 1,
                                paddingVertical: 7,
                                borderRadius: 9,
                                backgroundColor: '#1e293b',
                                borderWidth: 1,
                                borderColor: '#475569',
                                alignItems: 'center',
                            }}>
                            <Text style={{ color: '#f8fafc', fontSize: 11, fontWeight: '600' }}>รีเซ็ตค่า</Text>
                        </Pressable>
                    </View>
                </View>
            )}

            <Modal
                visible={guestModalOpen}
                transparent
                animationType="fade"
                onRequestClose={() => setGuestModalOpen(false)}>
                <View
                    style={{
                        flex: 1,
                        backgroundColor: 'rgba(2, 6, 23, 0.75)',
                        justifyContent: 'center',
                        padding: 18,
                    }}>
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
                                                {guest.roleHint} • {guest.traits.join(', ')}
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
                            style={{
                                marginTop: 4,
                                paddingVertical: 10,
                                borderRadius: 10,
                                backgroundColor: '#4f46e5',
                                alignItems: 'center',
                            }}>
                            <Text style={{ color: '#ffffff', fontSize: 13, fontWeight: '700' }}>ยืนยันฉาก</Text>
                        </Pressable>
                    </View>
                </View>
            </Modal>
        </View>
    )
}
`
)

// 4) Redesigned Trait Randomizer Card for Character Editor
writeFile(
    'lib/whif/WhifTraitCard.tsx',
    String.raw`import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'

import type { CharacterCard } from '@lib/state/characters'

import { useWhifStore } from './store'

const TRAIT_MARKER = /\n?\[นิสัยเริ่มต้น:[^\]]*\]/g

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
        const line = `[นิสัยเริ่มต้น: ${profile.traits.join(', ')} (อายุ ${profile.age}+, ปฏิเสธได้)]`
        const baseDesc = String(card?.description ?? '').replace(TRAIT_MARKER, '').trimEnd()
        onChange({
            ...card,
            description: baseDesc ? `${baseDesc}\n${line}` : line,
        })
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
                style={{
                    paddingVertical: 10,
                    borderRadius: 10,
                    backgroundColor: '#4f46e5',
                    alignItems: 'center',
                }}>
                <Text style={{ color: '#ffffff', fontSize: 13, fontWeight: '700' }}>สุ่มนิสัยใหม่</Text>
            </Pressable>

            <Text style={{ color: '#cbd5e1', fontSize: 12, lineHeight: 17 }}>
                {persona && persona.traits.length > 0
                    ? `นิสัยปัจจุบัน: ${persona.traits.join(', ')} (แนบเข้าท้าย Description แล้ว กด Save เพื่อบันทึก)`
                    : 'กด "สุ่มนิสัยใหม่" เพื่อกำหนดนิสัยเริ่มต้นและค่าสเตตัสให้ตัวละครนี้'}
            </Text>
        </View>
    )
}
`
)

// 5) Redesigned Scene Auto-Tune Card
writeFile(
    'lib/whif/WhifTuneCard.tsx',
    String.raw`import { Pressable, Text, View } from 'react-native'

import { useChatState } from '@lib/state/chat/state'

import { useWhifStore } from './store'

export default function WhifTuneCard() {
    const chatId = useChatState((s) => s.id ?? 'default-chat')
    const tune = useWhifStore((s) => s.tune)
    const runSceneAutoTune = useWhifStore((s) => s.runSceneAutoTune)

    return (
        <View
            style={{
                marginHorizontal: 16,
                marginVertical: 8,
                padding: 14,
                borderRadius: 14,
                backgroundColor: '#0f172a',
                borderWidth: 1,
                borderColor: '#334155',
                gap: 8,
            }}>
            <Text style={{ color: '#f8fafc', fontSize: 13, fontWeight: '700' }}>
                Whif AI • ปรับค่าบริบทตามจำนวนตัวละครในฉาก
            </Text>
            <Text style={{ color: '#cbd5e1', fontSize: 12 }}>{tune.summary}</Text>
            <Pressable
                onPress={() => runSceneAutoTune(chatId)}
                style={{
                    paddingVertical: 9,
                    borderRadius: 10,
                    backgroundColor: '#059669',
                    alignItems: 'center',
                }}>
                <Text style={{ color: '#ffffff', fontSize: 12, fontWeight: '700' }}>
                    คำนวณค่าฉากอัตโนมัติ
                </Text>
            </Pressable>
        </View>
    )
}
`
)

// 6) Chat Route wrapper
writeFile(
    'app/chat.tsx',
    String.raw`import ChatScreen from '@screens/ChatScreen'
import { View } from 'react-native'

import WhifSceneHeader from '@lib/whif/WhifSceneHeader'

export default function ChatRoute() {
    return (
        <View style={{ flex: 1, backgroundColor: '#020617' }}>
            <ChatScreen />
            <WhifSceneHeader />
        </View>
    )
}
`
)

// 7) Patch engine & editor files safely
patchFile('lib/engine/generation/inputs.ts', [
    {
        label: 'import whif store',
        from: "import { getDataSources } from '../DataSources'\n",
        to: "import { getDataSources } from '../DataSources'\nimport { injectWhifScenePrompt } from '@lib/whif/store'\n",
        guard: 'injectWhifScenePrompt',
    },
    {
        label: 'inject scene prompt',
        from: ': getDataSources(chatId, { macros, tokenizer })',
        to: ': getDataSources(chatId, { macros, tokenizer }).then((list) => list.map((item: any) => typeof item?.content === "string" && item?.source === "system" ? { ...item, content: injectWhifScenePrompt(chatId, item.content) } : item))',
        guard: 'injectWhifScenePrompt(chatId',
    },
])

patchFile('lib/engine/generation/lifecycle.ts', [
    {
        label: 'import whif reply processor',
        from: "import { mmkv } from '@lib/storage/MMKV'\n",
        to: "import { mmkv } from '@lib/storage/MMKV'\nimport { cleanWhifReplyText, processWhifModelReply } from '@lib/whif/store'\n",
        guard: 'processWhifModelReply',
    },
    {
        label: 'apply tags on swipe update',
        from: 'updateSwipe(generation.swipeId, generation.text, {',
        to: 'updateSwipe(generation.swipeId, processWhifModelReply(generation.chatId, generation.text), {',
        guard: 'processWhifModelReply(generation.chatId',
    },
    {
        label: 'clean leaked tags/thinking',
        from: 'text: generation.text,',
        to: 'text: cleanWhifReplyText(generation.text),',
        guard: 'cleanWhifReplyText(generation.text)',
    },
])

patchFile('screens/CharacterEditorScreen.tsx', [
    {
        label: 'import WhifTraitCard',
        from: "import { Theme } from '@lib/theme/ThemeManager'\n",
        to: "import { Theme } from '@lib/theme/ThemeManager'\nimport WhifTraitCard from '@lib/whif/WhifTraitCard'\n",
        guard: 'WhifTraitCard',
    },
    {
        label: 'render WhifTraitCard',
        from: 'contentContainerStyle={{ rowGap: 8, paddingBottom: 24 }}>',
        to: 'contentContainerStyle={{ rowGap: 8, paddingBottom: 24 }}>\n                        <WhifTraitCard\n                            characterId={characterId}\n                            card={cardDraft}\n                            onChange={updateCardDraft}\n                        />',
        guard: '<WhifTraitCard',
    },
])

for (const modelFile of findSourceFiles(
    path.join(process.cwd(), upstreamRoot),
    (rel, txt) =>
        /model/i.test(rel) &&
        (txt.includes('Max Context') || txt.includes('GPU Layers') || txt.includes('CPU Settings')) &&
        (txt.includes('</ScrollView>') || txt.includes('</View>'))
)) {
    patchFile(modelFile, [
        {
            label: 'import WhifTuneCard',
            from: 'export default function ',
            to: 'import WhifTuneCard from "@lib/whif/WhifTuneCard"\n\nexport default function ',
            guard: 'WhifTuneCard',
        },
        {
            label: 'insert WhifTuneCard',
            from: '</View>',
            to: '            <WhifTuneCard />\n        </View>',
            guard: '<WhifTuneCard',
        },
    ])
}

console.log('[DONE] Whif AI app patch completed cleanly.')
