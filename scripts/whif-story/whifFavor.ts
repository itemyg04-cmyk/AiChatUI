// ระบบความสัมพันธ์เดียวแบบ BagelChat: เลเวล + % แยกต่อตัวละคร และแผงท้ายข้อความ
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

import { mmkvStorage } from '@lib/storage/MMKV'

import { useWhifPlaceStore } from './whifBond'

const NAMES = ['คนแปลกหน้า', 'คนคุ้นเคย', 'ความชอบ', 'คนพิเศษ', 'คนรัก']
const ACT = [
    'ยังไม่รู้จักกันดี สุภาพแต่ระวังตัว ตอบสั้น เว้นระยะ ปฏิเสธการแตะต้องและคำชวนใกล้ชิด',
    'คุยเป็นกันเองขึ้นแต่ยังลังเลและเก้อเขิน ปฏิเสธสิ่งที่เกินกว่าคนรู้จัก',
    'ใส่ใจผู้ใช้ เขินง่าย ยอมใกล้ชิดขึ้นบ้าง แต่ยังมีขอบเขตของตัวเองและบอกตรงๆ',
    'เปิดใจ อ่อนโยน ห่วงใยชัดเจน เป็นฝ่ายเข้าหาก่อนได้',
    'ไว้ใจเต็มที่ แสดงความรักเปิดเผย ยังมีความคิดและสิทธิ์ปฏิเสธของตัวเอง',
]
const MAX = 499

type Last = { d: number; why: string }
type State = { points: Record<string, number>; last: Record<string, Last>; turns: Record<string, number> }

export const useFavor = create<State>()(
    persist((): State => ({ points: {}, last: {}, turns: {} }), {
        name: 'whif-favor',
        storage: createJSONStorage(() => mmkvStorage),
    })
)

const key = (chat: string, actor: string) => chat + ':' + actor
export const pointsOf = (chat: string, actor: string, seed = 0) =>
    useFavor.getState().points[key(chat, actor)] ?? Math.min(MAX, Math.max(0, seed * 4))
const level = (p: number) => Math.floor(p / 100)
const label = (p: number) => `[Lv.${level(p) + 1}(${NAMES[level(p)]})] ${p % 100}%`

/** คำสั่งท้าย prompt: บอกพฤติกรรมตามเลเวล ไม่ใช่แค่ตัวเลข */
export function favorRule(chat: string, actor: string, name: string, seed?: number): string {
    const p = pointsOf(chat, actor, seed)
    const last = useFavor.getState().last[key(chat, actor)]
    const mood = !last?.d
        ? ''
        : last.d > 0
          ? ` เมื่อครู่ ${name} รู้สึกดีขึ้น (${last.why}) ให้น้ำเสียงอ่อนลง`
          : ` เมื่อครู่ ${name} รู้สึกแย่ (${last.why}) ต้องเย็นชาหรือโกรธให้เห็นในคำตอบนี้`
    return (
        `[สำคัญกว่าท่าทีในข้อความก่อนหน้า: ${name} ต้องแสดงออกตามนี้ — ${ACT[level(p)]}.${mood} ` +
        `ตัวละครอายุต่ำกว่า 18 ปี ความสนิทหมายถึงมิตรภาพเท่านั้น ห้ามโรแมนติกหรือทางเพศ]\n` +
        `[บรรทัดสุดท้ายต้องเป็นแท็ก <<ใจ+3|เหตุผลสั้นๆ>> ค่าตั้งแต่ -15 ถึง +10: ผู้ใช้ทำดีได้บวก ฝืนใจ หยาบคาย หรือข้ามขอบเขตได้ลบ เฉยๆ ใช้ <<ใจ+0|ปกติ>>]`
    )
}

type Actor = { id: string; name: string; seed?: number }

/** อ่านแท็ก ปรับคะแนน แล้วต่อหัวฉากกับแผงความประทับใจ */
export function finishTurn(chat: string, speaker: string, actors: Actor[], raw: string, text: string) {
    if (!text) return text
    const s = useFavor.getState()
    const points = { ...s.points }
    const last = { ...s.last }
    const changed: Record<string, string> = {}

    const tags = [...raw.matchAll(/<<\s*(?:@\s*([^:<>|]+?)\s*:\s*)?ใจ\s*([+\-−])\s*(\d+)\s*(?:\|([^<>]*))?>>/g)]
    for (const a of actors) {
        const tag = tags
            .filter((t) => (t[1] ? t[1].trim() === a.name : a.id === speaker))
            .pop()
        const before = pointsOf(chat, a.id, a.seed)
        const d = tag ? Math.max(-15, Math.min(10, (tag[2] === '+' ? 1 : -1) * Number(tag[3]))) : 0
        const after = Math.max(0, Math.min(MAX, before + d))
        const why = tag?.[4]?.trim().slice(0, 60) ?? ''
        points[key(chat, a.id)] = after
        if (a.id === speaker) last[key(chat, a.id)] = { d: after - before, why }
        if (after !== before)
            changed[a.id] = `${label(before)} ${after > before ? '+' : ''}${after - before}% → ${label(after)}${why ? ` (${why})` : ''}`
    }

    const turn = s.turns[chat] ?? 0
    useFavor.setState({ points, last, turns: { ...s.turns, [chat]: turn + 1 } })

    const min = 19 * 60 + turn * 15
    const clock = `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
    const places = useWhifPlaceStore.getState().places
    const head = [`⏰ เวลา: วันที่ ${Math.floor(min / 1440) + 1} | ${clock}`]
    const here = places[key(chat, speaker)]
    if (here) head.push(`🏠 สถานที่: ${here}`)

    const rows = actors.map((a) => {
        const place = places[key(chat, a.id)]
        return `📋 ${a.name}\n${changed[a.id] ?? label(points[key(chat, a.id)])}${place ? `\n📍 ${place}` : ''}`
    })
    // ตัดหัวฉาก/แผงที่โมเดลลอกมาจากข้อความก่อนหน้า
    const body = text.split(/\n\s*━/)[0].replace(/^(⏰|🏠|🌤️).*$/gm, '').trim()
    return `${head.join('\n')}\n\n${body}\n\n━━ 💗 ความประทับใจ ━━\n${rows.join('\n')}`
}
