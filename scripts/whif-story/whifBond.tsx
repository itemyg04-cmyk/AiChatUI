// ค่าความสนิท (เลเวล + %) และสถานที่ แยกรายตัวละคร
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

import { mmkvStorage } from '@lib/storage/MMKV'

type PlaceState = {
    places: Record<string, string>
    setPlace: (chatId: string | number, actor: string, place: string) => void
}

const keyOf = (chatId: string | number, actor: string) => String(chatId) + ':' + actor

export const useWhifPlaceStore = create<PlaceState>()(
    persist(
        (set) => ({
            places: {},
            setPlace: (chatId, actor, place) =>
                set((s) => ({
                    places: { ...s.places, [keyOf(chatId, actor)]: place.trim().slice(0, 40) },
                })),
        }),
        { name: 'whif-places', storage: createJSONStorage(() => mmkvStorage) }
    )
)

/** คำสั่งให้โมเดลรายงานสถานที่ */
export function placeRule(chatId: string | number, actor: string, name: string): string {
    const now = useWhifPlaceStore.getState().places[keyOf(chatId, actor)]
    return (
        (now ? '[ตอนนี้ ' + name + ' อยู่ที่: ' + now + '] ' : '') +
        '[ท้ายคำตอบใส่ <<ที่:สถานที่ที่ ' + name + ' อยู่ตอนนี้>> เสมอ]'
    )
}

const MOVE =
    /(?:เดิน|เข้า|ออก|มา|ไป|อยู่|นั่ง|นอน|ยืน|ถึง)[^\n.!?]{0,14}?(ห้องนอน|ห้องนั่งเล่น|ห้องครัว|ห้องน้ำ|ระเบียง|สวนสาธารณะ|สวน|หน้าบ้าน|ร้านกาแฟ|ร้านอาหาร|ห้างสรรพสินค้า|โรงหนัง|ชายหาด|ออฟฟิศ|ที่ทำงาน|มหาวิทยาลัย|บ้าน)/g

/** เก็บสถานที่จากคำตอบ แล้วตัดแท็กออก (ถ้าโมเดลไม่ใส่แท็ก จะเดาจากคำบรรยาย) */
export function takePlace(chatId: string | number, actor: string, raw: string): string {
    const tag = /<<\s*ที่\s*[:：]\s*([^<>]*)>>/g
    const tagged = [...raw.matchAll(tag)].pop()?.[1]?.trim()
    const text = raw.replace(tag, '').trimEnd()
    const place = tagged || [...text.matchAll(MOVE)].pop()?.[1]
    if (place) useWhifPlaceStore.getState().setPlace(chatId, actor, place)
    return text
}

