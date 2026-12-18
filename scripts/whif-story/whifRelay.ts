// ตอบต่อกันหลายตัวละคร: ถ้าผู้ใช้เอ่ยชื่อหลายคนในข้อความเดียว คนแรกตอบก่อน แล้วคนถัดไปตอบต่อทันที (ตามลำดับที่เอ่ยชื่อ)
import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'

import { mmkvStorage } from '@lib/storage/MMKV'

import { normName } from './whifSpeaker'

/** จำนวนคนสูงสุดที่ตอบต่อกันในข้อความเดียว (ตั้งสูงไว้ เพื่อให้ทุกคนที่ถูกเรียกได้ตอบครบ ไม่ถูกตัดทิ้ง) */
export const RELAY_MAX_SPEAKERS = 10

type RelayStore = {
    enabled: boolean
    setEnabled: (enabled: boolean) => void
}

export const useWhifRelayStore = create<RelayStore>()(
    persist(
        (set) => ({
            enabled: true,
            setEnabled: (enabled) => set({ enabled: Boolean(enabled) }),
        }),
        {
            name: 'whif-relay',
            version: 1,
            storage: createJSONStorage(() => mmkvStorage as StateStorage),
            partialize: (state) => ({ enabled: state.enabled }),
        }
    )
)

export type RelaySpeaker = { id: string; terms: string[] }

/** เรียงผู้พูดตามลำดับที่ถูกเอ่ยชื่อในข้อความ (คนที่ไม่ถูกเอ่ยไม่ติดมา) */
export function mentionOrder(text: string, speakers: RelaySpeaker[]): string[] {
    const t = normName(text)
    if (!t) return []
    const hits: { id: string; pos: number }[] = []
    for (const s of speakers) {
        let best = -1
        for (const term of s.terms) {
            if (term.length < 2) continue
            const pos = t.indexOf(term)
            if (pos >= 0 && (best < 0 || pos < best)) best = pos
        }
        if (best >= 0) hits.push({ id: s.id, pos: best })
    }
    hits.sort((a, b) => a.pos - b.pos)
    return hits.map((h) => h.id)
}

export type RelayState = {
    /** ผู้พูดที่รอคิว (ยังไม่ได้ตอบ) */
    queue: string[]
    /** ผู้พูดของข้อความที่กำลังสร้างหรือเพิ่งสร้างเสร็จ */
    current: string
    /** ผู้พูดคนก่อนหน้าในลำดับเดียวกัน (ถ้ามี) */
    prevId?: string
}

const states: Record<string, RelayState> = {}

export const getRelay = (chatId: string): RelayState | undefined => states[chatId]
export const dropRelay = (chatId: string) => {
    delete states[chatId]
}

/** วางแผนลำดับตอบ: order คือรายชื่อผู้พูดตามลำดับที่เอ่ย; ต้องมีอย่างน้อย 2 คนและเปิดใช้งานอยู่ */
export function planRelay(chatId: string, order: string[]): void {
    const unique = order.filter((id, i) => order.indexOf(id) === i).slice(0, RELAY_MAX_SPEAKERS)
    // ไม่ดูสวิตช์เปิด/ปิดแล้ว: ถ้าเรียกหลายคน ต้องตอบครบตามลำดับเสมอ ห้ามให้คนหนึ่งเขียนแทนอีกคน
    if (unique.length < 2) {
        delete states[chatId]
        return
    }
    states[chatId] = { current: unique[0], queue: unique.slice(1) }
}

/** ดึงคนถัดไปจากคิว และตั้งเป็นผู้พูดปัจจุบัน */
export function popRelay(chatId: string): { id: string; prevId: string } | undefined {
    const st = states[chatId]
    if (!st || st.queue.length === 0) return undefined
    const prevId = st.current
    const id = st.queue[0]
    states[chatId] = { current: id, prevId, queue: st.queue.slice(1) }
    return { id, prevId }
}

export type RelayStarter = (chatId: number, speakerName: string) => Promise<void>
let starter: RelayStarter | null = null
export const registerWhifRelayStarter = (fn: RelayStarter) => {
    starter = fn
}
export const getWhifRelayStarter = () => starter
