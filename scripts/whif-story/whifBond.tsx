// ค่าความสนิท (เลเวล + %) และสถานที่ แยกรายตัวละคร
import { useState } from 'react'
import { Pressable, Text, TextInput, View } from 'react-native'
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

const LEVELS = ['ปกติ', 'คุ้นเคย', 'สนิท', 'ผูกพัน', 'รักมาก']

/** คิดจากค่า รัก + ไว้ใจ + เอ็นดู หักด้วยรังเกียจ: ทุก 20 แต้มขึ้นหนึ่งเลเวล */
export function bondOf(v: Record<string, number> | undefined) {
    const warm = ((v?.affection ?? 0) + (v?.trust ?? 0) + (v?.fondness ?? 0)) / 3
    const score = Math.max(0, Math.min(100, warm - (v?.aversion ?? 0) / 2))
    const i = Math.min(4, Math.floor(score / 20))
    return { level: i + 1, label: LEVELS[i], percent: Math.round((score - i * 20) * 5) }
}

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

type Actor = { id: string; name: string; values?: Record<string, number> }

export function WhifBondList({ chatId, actors }: { chatId: string; actors: Actor[] }) {
    const places = useWhifPlaceStore((s) => s.places)
    const setPlace = useWhifPlaceStore((s) => s.setPlace)
    const [editing, setEditing] = useState<string>()
    const [draft, setDraft] = useState('')
    const save = (id: string) => {
        setPlace(chatId, id, draft)
        setEditing(undefined)
    }
    return (
        <View style={{ gap: 8 }}>
            {actors.map((a) => {
                const b = bondOf(a.values)
                const place = places[keyOf(chatId, a.id)]
                return (
                    <View key={a.id} style={{ gap: 3 }}>
                        <Text style={{ color: '#f8fafc', fontSize: 12, fontWeight: '700' }}>
                            {a.name}
                        </Text>
                        <Text style={{ color: '#f9a8d4', fontSize: 11 }}>
                            Lv.{b.level} ({b.label}) {b.percent}%
                        </Text>
                        <View style={{ height: 4, borderRadius: 2, backgroundColor: '#334155' }}>
                            <View
                                style={{
                                    width: `${b.percent}%`,
                                    height: 4,
                                    borderRadius: 2,
                                    backgroundColor: '#ec4899',
                                }}
                            />
                        </View>
                        {editing === a.id ? (
                            <TextInput
                                autoFocus
                                value={draft}
                                onChangeText={setDraft}
                                onSubmitEditing={() => save(a.id)}
                                onBlur={() => save(a.id)}
                                style={{ color: '#f8fafc', fontSize: 11, padding: 0 }}
                            />
                        ) : (
                            <Pressable
                                onPress={() => {
                                    setDraft(place ?? '')
                                    setEditing(a.id)
                                }}>
                                <Text style={{ color: '#cbd5e1', fontSize: 11 }}>
                                    📍 {place || 'แตะเพื่อใส่สถานที่'}
                                </Text>
                            </Pressable>
                        )}
                    </View>
                )
            })}
        </View>
    )
}
