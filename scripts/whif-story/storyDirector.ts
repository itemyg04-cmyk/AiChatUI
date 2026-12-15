import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'

import { mmkvStorage } from '@lib/storage/MMKV'

import type { DayPart, StoryIdea, StoryKind } from './storyIdeas'
import { NSFW_IDEAS, SFW_IDEAS } from './storyLibrary'
import type { WhifStatusMap } from './types'

type PendingIdea = { id: string; label: string; text: string; kind?: StoryKind }

type ChatDirector = {
    /** จำนวนคำตอบที่ตัวละครตอบไปแล้ว */
    turns: number
    /** คำตอบติดกันที่ตัวละครไม่ได้ริเริ่มอะไรเอง */
    quiet: number
    /** คำตอบนับจากครั้งที่แล้วที่ขยับเรื่อง */
    since: number
    recent: string[]
    done: string[]
    pending?: PendingIdea
    updated: number
}

type DirectorStore = {
    enabled: boolean
    /** เปิดเหตุการณ์ 18+ (ปิดไว้เป็นค่าเริ่มต้น) */
    nsfw: boolean
    chats: Record<string, ChatDirector>
    setEnabled: (enabled: boolean) => void
    setNsfw: (nsfw: boolean) => void
    /** สั่งให้ข้อความถัดไปขยับเรื่องใหม่ทันที */
    nudgeNow: (chatId: string | number, values?: WhifStatusMap) => void
    resetChat: (chatId: string | number) => void
    onReply: (chatId: string | number, text: string, values?: WhifStatusMap) => void
}

const MAX_CHATS = 40
/** จำเหตุการณ์ล่าสุดไว้กี่อัน จะได้ไม่หยิบซ้ำเร็วเกินไป (คลังมีหลายร้อยอัน) */
const RECENT_LIMIT = 40
const DONE_LIMIT = 2
/** ต้องห่างจากครั้งที่แล้วอย่างน้อยกี่คำตอบ */
const COOLDOWN = 3
/** ถึงไม่เงียบก็ขยับเรื่องใหม่ทุกกี่คำตอบ */
const REFRESH_EVERY = 8
/** เมื่อเปิดโหมด 18+ โอกาสที่เหตุการณ์ที่สุ่มได้จะมาจากชุด 18+ (ถ้าค่าสถานะถึงเกณฑ์) */
const NSFW_CHANCE = 0.4

export function partOfDay(hour: number): DayPart {
    if (hour >= 5 && hour < 11) return 'morning'
    if (hour >= 11 && hour < 16) return 'afternoon'
    if (hour >= 16 && hour < 21) return 'evening'
    return 'night'
}

const DAY_PART_TH: Record<DayPart, string> = {
    morning: 'เช้า',
    afternoon: 'บ่าย',
    evening: 'เย็น',
    night: 'ดึก',
}

const SUGGEST_RE = /(ไปกัน|ไปด้วยกัน|ชวน|ไปไหม|ไปมั้ย|ไปเถอะ|ลอง[^.!?\n]{0,30}(ไหม|มั้ย)|เดี๋ยว[^.!?\n]{0,20}(พา|ไป|ทำ)|มาทำ|ไป[ก-๙]{1,12}กัน|พา[^.!?\n]{0,12}ไป)/
const CLOSING_RE = /(ราตรีสวัสดิ์|ฝันดี|ไว้เจอกัน|แล้วเจอกัน|ไปก่อนนะ|บายนะ|พักผ่อนเถอะ)/

/** ตัวละครขยับเรื่องเองในช่วงท้ายคำตอบหรือเปล่า */
export function detectInitiative(text: string): boolean {
    const tail = String(text ?? '').trim().slice(-180)
    if (!tail) return false
    if (CLOSING_RE.test(tail)) return false
    return SUGGEST_RE.test(tail)
}

type Rand = () => number

function ideaAllowed(idea: StoryIdea, values: WhifStatusMap | undefined, part: DayPart): boolean {
    if (idea.when && !idea.when.includes(part)) return false
    if (!values) return !idea.min
    for (const [k, v] of Object.entries(idea.min ?? {})) {
        if ((values as Record<string, number>)[k] < (v as number)) return false
    }
    for (const [k, v] of Object.entries(idea.max ?? {})) {
        if ((values as Record<string, number>)[k] > (v as number)) return false
    }
    return true
}

export function isGuardedMood(values?: WhifStatusMap): boolean {
    if (!values) return false
    return values.fear >= 60 || values.aversion >= 60
}

function kindWeight(kind: StoryKind, values?: WhifStatusMap): number {
    if (!values) return 1
    switch (kind) {
        case 'talk':
            return 1 + values.trust / 60
        case 'activity':
        case 'place':
            return 1 + (values.affection + values.fondness) / 120
        case 'tension':
            return values.obsession >= 60 ? 2 : 0.4
        case 'comfort':
            return 0.6 + values.affection / 100
        case 'nsfw':
            return 0.6 + (values.affection + values.trust) / 200
        case 'guarded':
            return 1
        default:
            return 1
    }
}

function drawFrom(
    source: StoryIdea[],
    guarded: boolean,
    values: WhifStatusMap | undefined,
    recent: string[],
    part: DayPart,
    rand: Rand
): StoryIdea | undefined {
    let pool = source.filter((i) => (i.kind === 'guarded') === guarded && ideaAllowed(i, values, part))
    // ถ้าหมดเพราะเงื่อนไขเวลา ให้ผ่อนเรื่องช่วงเวลา
    if (pool.length === 0) {
        pool = source.filter((i) => (i.kind === 'guarded') === guarded && ideaAllowed({ ...i, when: undefined }, values, part))
    }
    const fresh = pool.filter((i) => !recent.includes(i.id))
    if (fresh.length > 0) pool = fresh
    if (pool.length === 0) return undefined
    const weights = pool.map((i) => kindWeight(i.kind, values))
    let roll = rand() * weights.reduce((a, b) => a + b, 0)
    for (let i = 0; i < pool.length; i++) {
        roll -= weights[i]
        if (roll <= 0) return pool[i]
    }
    return pool[pool.length - 1]
}

export function pickIdea(
    values: WhifStatusMap | undefined,
    recent: string[],
    hour: number,
    rand: Rand = Math.random,
    nsfw = false
): StoryIdea | undefined {
    const part = partOfDay(hour)
    const guarded = isGuardedMood(values)
    // 18+ ใช้เมื่อผู้ใช้เปิดโหมดเอง ไม่อยู่ในอารมณ์ระแวง และมีค่าสถานะ (values) ให้ตรวจเกณฑ์
    if (nsfw && !guarded && values && rand() < NSFW_CHANCE) {
        const hot = drawFrom(NSFW_IDEAS, false, values, recent, part, rand)
        if (hot) return hot
    }
    return drawFrom(SFW_IDEAS, guarded, values, recent, part, rand)
}

const emptyChat = (): ChatDirector => ({ turns: 0, quiet: 0, since: 0, recent: [], done: [], updated: Date.now() })

function toPending(idea: StoryIdea): PendingIdea {
    return { id: idea.id, label: idea.label, text: idea.text, kind: idea.kind }
}

function prune(chats: Record<string, ChatDirector>): Record<string, ChatDirector> {
    const keys = Object.keys(chats)
    if (keys.length <= MAX_CHATS) return chats
    const keep = keys.sort((a, b) => (chats[b].updated ?? 0) - (chats[a].updated ?? 0)).slice(0, MAX_CHATS)
    const next: Record<string, ChatDirector> = {}
    for (const k of keep) next[k] = chats[k]
    return next
}

export const useDirectorStore = create<DirectorStore>()(
    persist(
        (set, get) => ({
            enabled: true,
            nsfw: false,
            chats: {},

            setEnabled: (enabled) => set({ enabled: Boolean(enabled) }),

            setNsfw: (nsfw) => set({ nsfw: Boolean(nsfw) }),

            nudgeNow: (chatId, values) => {
                const key = String(chatId ?? 'default-chat')
                const cur = get().chats[key] ?? emptyChat()
                const idea = pickIdea(values, cur.recent, new Date().getHours(), Math.random, get().nsfw)
                if (!idea) return
                set((s) => ({
                    chats: prune({ ...s.chats, [key]: { ...cur, pending: toPending(idea), updated: Date.now() } }),
                }))
            },

            resetChat: (chatId) => {
                const key = String(chatId ?? 'default-chat')
                set((s) => {
                    const next = { ...s.chats }
                    delete next[key]
                    return { chats: next }
                })
            },

            onReply: (chatId, text, values) => {
                if (!get().enabled) return
                const key = String(chatId ?? 'default-chat')
                const cur = get().chats[key] ?? emptyChat()
                let next: ChatDirector

                if (cur.pending) {
                    // คำตอบนี้สร้างภายใต้สถานการณ์ที่ฉีดไว้ -> นับว่าเริ่มเรื่องใหม่แล้ว
                    next = {
                        ...cur,
                        turns: cur.turns + 1,
                        quiet: 0,
                        since: 0,
                        recent: [...cur.recent, cur.pending.id].slice(-RECENT_LIMIT),
                        done: [...cur.done, cur.pending.label].slice(-DONE_LIMIT),
                        pending: undefined,
                        updated: Date.now(),
                    }
                } else {
                    const initiative = detectInitiative(text)
                    next = {
                        ...cur,
                        turns: cur.turns + 1,
                        since: cur.since + 1,
                        quiet: initiative ? 0 : cur.quiet + 1,
                        updated: Date.now(),
                    }
                    const stalled = next.quiet >= 2 && next.since >= COOLDOWN
                    const periodic = next.since >= REFRESH_EVERY
                    if (stalled || periodic) {
                        const idea = pickIdea(values, next.recent, new Date().getHours(), Math.random, get().nsfw)
                        if (idea) next.pending = toPending(idea)
                    }
                }
                set((s) => ({ chats: prune({ ...s.chats, [key]: next }) }))
            },
        }),
        {
            name: 'whif-story-director',
            version: 1,
            storage: createJSONStorage(() => mmkvStorage as StateStorage),
            partialize: (state) => ({ enabled: state.enabled, nsfw: state.nsfw, chats: state.chats }),
        }
    )
)

/** บล็อกพรอมต์ที่ต่อท้ายคำอธิบายตัวละคร: นิสัยริเริ่มเอง + สถานการณ์ที่เลือกไว้ (ถ้ามี) */
export function buildDirectorBlock(
    chatId: string | number,
    characterName: string,
    values?: WhifStatusMap
): string {
    const state = useDirectorStore.getState()
    if (!state.enabled) return ''
    const chat = state.chats[String(chatId ?? 'default-chat')]
    const name = characterName || 'ตัวละคร'
    const lines: string[] = []

    if (isGuardedMood(values)) {
        lines.push('[ตอนนี้ ' + name + ' ไม่ไว้ใจหรือไม่สบายใจกับผู้ใช้ ไม่ต้องชวนทำกิจกรรมใกล้ชิด ให้แสดงท่าทีตามความรู้สึกจริง]')
    } else {
        lines.push(
            '[นิสัยริเริ่ม: ' +
                name +
                ' คิดและขยับเรื่องต่อเองเสมอ ท้ายคำตอบให้ทำหรือเสนอสิ่งต่อไปของตัวเอง 1 อย่าง (ชวนไปทำ/พาไปที่ใหม่/เล่าเรื่อง/เปลี่ยนบรรยากาศ) ต่างจากครั้งก่อน อย่าปิดบทสนทนาและอย่าถามกลับเฉยๆ]'
        )
    }

    if (chat && chat.done.length > 0) {
        lines.push('[ที่เพิ่งทำด้วยกัน: ' + chat.done.join(', ') + ' ต่อยอดหรืออ้างถึงได้]')
    }

    if (chat?.pending) {
        const part = DAY_PART_TH[partOfDay(new Date().getHours())]
        lines.push(
            '[เริ่มสิ่งนี้ในคำตอบนี้ (ตอนนี้ช่วง' +
                part +
                '): ' +
                chat.pending.text.split('{name}').join(name) +
                ' เชื่อมกับเรื่องที่คุยค้างอยู่ให้ลื่น ถ้าผู้ใช้เพิ่งเริ่มเรื่องใหม่เองให้ตอบเรื่องนั้นก่อนแล้วค่อยพาไปต่อ]'
        )
        if (chat.pending.kind === 'nsfw' && state.nsfw) {
            lines.push(
                '[ฉาก 18+: ตัวละครทั้งคู่เป็นผู้ใหญ่และยินยอมพร้อมใจ ค่อยๆ เล่นตามบริบทและความรู้สึกของ ' +
                    name +
                    ' ถ้าผู้ใช้ปฏิเสธ ลังเล หรือบอกให้หยุด ให้หยุดทันทีแล้วกลับมาเป็นบรรยากาศอบอุ่นธรรมดา]'
            )
        }
    }
    return lines.join('\n')
}

export function onDirectorReply(chatId: string | number, text: string, values?: WhifStatusMap): void {
    try {
        useDirectorStore.getState().onReply(chatId, text, values)
    } catch {
        // ระบบเสริม ห้ามทำให้การตอบพัง
    }
}
