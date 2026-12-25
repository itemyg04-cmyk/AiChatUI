// จุดเชื่อมระหว่าง ChatterUI กับระบบสลับผู้พูด (ไฟล์นี้เรียก store ได้ แต่ store ไม่เรียกไฟล์นี้ เพื่อเลี่ยง import วนกัน)
import { Characters } from '@lib/state/characters'

import { cleanWhifReplyText } from './logic'
import {
    appendWhifTail,
    clearWhifGuestHints,
    processWhifModelReply,
    setWhifTailOverride,
    useWhifStore,
    withWhifScene,
} from './store'
import { placeRule, takePlace } from './whifBond'
import { favorRule, finishTurn, pointsOf } from './whifFavor'
import { dropRelay, getRelay, getWhifRelayStarter, mentionOrder, planRelay, popRelay } from './whifRelay'
import {
    buildGuestTurnBlocks,
    getLastSpeaker,
    getSpeakerOverride,
    normName,
    pickSpeaker,
    setLastSpeaker,
    setPendingGuestTurn,
    setSpeakerOverride,
    takePendingGuestTurn,
} from './whifSpeaker'

const safeId = (chatId: number | string) => String(chatId ?? 'default-chat')

function roomOf(chatId: number | string) {
    return useWhifStore.getState().rooms[safeId(chatId)]
}

/** เรียกก่อนสร้างคำตอบของข้อความใหม่: เลือกผู้พูดจากสิ่งที่ผู้ใช้พิมพ์ (เอ่ยชื่อ/คำเรียกของใคร คนนั้นตอบ) */
export function setWhifSpeakerFromText(chatId: number | string, text: string): void {
    try {
        const safe = safeId(chatId)
        const room = roomOf(chatId)
        setPendingGuestTurn(null)
        dropWhifRelay(safe)
        if (!room || room.guests.length === 0) {
            setSpeakerOverride(null)
            return
        }
        const terms = (g: (typeof room.guests)[number]) =>
            [g.name, ...(g.aliases ?? [])].map(normName).filter(Boolean)
        const picked = pickSpeaker(
            room.mainName,
            room.guests.map((g) => ({ id: g.id, name: g.name, libraryId: g.libraryId, terms: terms(g) })),
            text
        )
        planRelayFromText(chatId, room, text)
        let who = 'main'
        if (picked.kind === 'guest') who = picked.guest.id
        else if (picked.kind === 'none') who = getLastSpeaker(safe) ?? 'main'
        const usable = room.guests.some((g) => g.id === who && g.libraryId !== undefined)
        if (who !== 'main' && usable) {
            setSpeakerOverride({ chatId: safe, guestId: who })
            setLastSpeaker(safe, who)
        } else {
            setSpeakerOverride(null)
            setLastSpeaker(safe, 'main')
        }
    } catch {
        setSpeakerOverride(null)
    }
}

/** สร้างข้อความซ้ำ/ต่อข้อความเดิม: ใช้ผู้พูดตามชื่อที่หัวข้อความนั้น */
export function setWhifSpeakerForSwipe(chatId: number | string, swipeId: number, messages: any[]): void {
    try {
        const safe = safeId(chatId)
        const room = roomOf(chatId)
        setPendingGuestTurn(null)
        const msg = (messages ?? []).find(
            (m) => Array.isArray(m?.swipes) && m.swipes.some((s: any) => s?.id === swipeId)
        )
        if (!room || !msg || msg.is_user) {
            setSpeakerOverride(null)
            return
        }
        const n = normName(String(msg.name ?? ''))
        const guest = room.guests.find((g) => g.libraryId !== undefined && normName(g.name) === n)
        setSpeakerOverride(guest ? { chatId: safe, guestId: guest.id } : null)
    } catch {
        setSpeakerOverride(null)
    }
}

/** วางคิวผู้พูดจากข้อความผู้ใช้: เอ่ยหลายคน -> คนแรกตอบทันที ที่เหลือตอบต่อกันอัตโนมัติ */
function planRelayFromText(chatId: number | string, room: NonNullable<ReturnType<typeof roomOf>>, text: string): void {
    const safe = safeId(chatId)
    const speakers = [
        { id: 'main', terms: [normName(room.mainName)] },
        ...room.guests
            .filter((g) => g.libraryId !== undefined)
            .map((g) => ({ id: g.id, terms: [g.name, ...(g.aliases ?? [])].map(normName).filter(Boolean) })),
    ]
    planRelay(safe, mentionOrder(text, speakers))
}

export function dropWhifRelay(chatId: number | string): void {
    dropRelay(safeId(chatId))
}

const relayNameOf = (chatId: number | string, id?: string): string | undefined => {
    if (!id) return undefined
    const room = roomOf(chatId)
    if (!room) return undefined
    return id === 'main' ? room.mainName : room.guests.find((g) => g.id === id)?.name
}

async function runWhifRelay(chatId: number | string): Promise<void> {
    const safe = safeId(chatId)
    try {
        const step = popRelay(safe)
        const name = relayNameOf(chatId, step?.id)
        const start = getWhifRelayStarter()
        if (!step || !name || !start) {
            dropRelay(safe)
            return
        }
        await start(Number(chatId), name)
    } catch {
        dropRelay(safe)
    }
}

/** เรียกหลังคำตอบหนึ่งเสร็จและเซฟแล้ว: ถ้ายังมีคนรอตอบต่อ ให้เริ่มข้อความถัดไป */
export function scheduleWhifRelay(chatId: number | string): void {
    const safe = safeId(chatId)
    const st = getRelay(safe)
    if (!st) return
    if (st.queue.length === 0) {
        dropRelay(safe)
        return
    }
    setTimeout(() => {
        void runWhifRelay(chatId)
    }, 500)
}

/** โน้ตลำดับการตอบ (ใส่ที่ท้าย prompt ไม่ใช่ต้น เพื่อไม่ทำให้แคชพัง) และปิดคำสั่ง "ผู้ร่วมฉากตอบก่อน" ที่ซ้ำซ้อน */
function relayNoteLines(chatId: number | string, me: string): string[] {
    try {
        const st = getRelay(safeId(chatId))
        if (!st) return []
        clearWhifGuestHints()
        const prev = relayNameOf(chatId, st.prevId)
        const others = st.queue.map((id) => relayNameOf(chatId, id)).filter(Boolean) as string[]
        const lines: string[] = []
        if (prev) {
            lines.push(
                '[ฉากต่อเนื่อง: ' +
                    prev +
                    ' เพิ่งพูดไปแล้ว ตอนนี้ถึงตา ' +
                    me +
                    ' ตอบสนองต่อสิ่งที่ ' +
                    prev +
                    ' พูด และตอบเรื่องที่ผู้ใช้ถามด้วยมุมมองของตัวเอง ห้ามพูดซ้ำและห้ามเขียนแทน ' +
                    prev +
                    ']'
            )
        }
        lines.push(
            '[เขียนเฉพาะบทพูด ท่าทาง และความรู้สึกของ ' +
                me +
                ' เท่านั้น' +
                (others.length > 0 ? ' ' + others.join(', ') + ' จะตอบต่อในข้อความถัดไป' : '') +
                ' ตอบสั้นไม่เกินประมาณ 100 คำ]'
        )
        return lines
    } catch {
        return []
    }
}

/** ชื่อผู้พูดของเทิร์นนี้ที่จะต่อท้าย prompt เป็น "ชื่อ: " (บังคับให้โมเดลเขียนต่อจากชื่อที่ถูกต้อง ไม่เลือกชื่อเอง) */
let turnPrefix = ''
export const getWhifTurnPrefix = (): string => turnPrefix

/** คำสั่งปิดท้าย prompt และ stop string ของเทิร์นนี้ (ใช้กับเทมเพลตในตัวของโมเดล) */
let turnDirective = ''
let turnStops: string[] = []
export const getWhifTurnStops = (): string[] => turnStops

function buildTurnDirective(chatId: number | string, meId: string, me: string, libraryId?: number): string {
    const card = libraryId === undefined ? undefined : Characters.db.live.card(libraryId).sync()
    const profile = [card?.description, card?.personality]
        .filter(Boolean)
        .join(' ')
        .replace(/\{\{\s*char\s*\}\}/gi, me)
        .slice(0, 700)
    return [
        '[ตอนนี้ถึงตา ' + me + ' คุณคือ ' + me + ' เท่านั้น ทุกตัวละครเป็นผู้ใหญ่ 18+]',
        profile ? '[ตัวตนของ ' + me + ': ' + profile + ']' : '',
        ownLinesOnlyRule(me, otherCastNames(chatId, meId)),
    ]
        .filter(Boolean)
        .join('\n')
}

/** ใส่คำสั่งไว้ท้ายสุดของบทสนทนา (หลังคำตอบของคนก่อนหน้า) */
export function applyWhifTurnDirective(messages: any[], userRole: string, key: string): void {
    if (!turnDirective) return
    const last = messages[messages.length - 1]
    if (last?.role === userRole && typeof last[key] === 'string') last[key] += '\n\n' + turnDirective
    else messages.push({ role: userRole, [key]: turnDirective })
}

/** กติกาตายตัวทุกเทิร์น: การ์ดนี้เขียนได้เฉพาะบทของตัวเอง ห้ามเขียนแทนคนอื่นในฉาก */
function ownLinesOnlyRule(me: string, others: string[]): string {
    const list = others.filter((n) => n && n !== me)
    if (list.length === 0) return ''
    return (
        '[กติกาฉาก: เขียนเฉพาะบทพูด ท่าทาง ความคิด และความรู้สึกของ ' +
        me +
        ' เท่านั้น ห้ามเขียนบทพูด ความคิด หรือการกระทำของ ' +
        list.join(', ') +
        ' ห้ามขึ้นต้นบรรทัดด้วยชื่อคนอื่น ถ้าต้องพูดถึงคนอื่น ให้เล่าจากมุมของ ' +
        me +
        ' เท่านั้น แล้วหยุดเมื่อจบบทของ ' +
        me +
        ']'
    )
}

/** ชื่อของทุกคนในฉากที่ไม่ใช่ผู้พูดของเทิร์นนี้ (guestId ของผู้พูด หรือ 'main') */
function otherCastNames(chatId: number | string, meId: string): string[] {
    const room = roomOf(chatId)
    if (!room) return []
    const names: string[] = []
    if (meId !== 'main') names.push(room.mainName)
    for (const g of room.guests) if (g.id !== meId) names.push(g.name)
    return names.map((n) => String(n ?? '').trim()).filter((n, i, a) => n.length >= 2 && a.indexOf(n) === i)
}

/** stop string เพิ่มเติม: ถ้าโมเดลขึ้นบรรทัดใหม่ด้วยชื่อคนอื่นในฉาก ให้หยุดสร้างทันที (เรียกตอนผู้พูดของเทิร์นนี้ถูกตั้งแล้ว) */
export function getWhifExtraStops(chatId: number | string): string[] {
    try {
        const room = roomOf(chatId)
        if (!room || room.guests.length === 0) return []
        const sp = getSpeakerOverride()
        const meId = sp && sp.chatId === safeId(chatId) ? sp.guestId : 'main'
        const out: string[] = []
        for (const n of otherCastNames(chatId, meId)) {
            out.push('\n' + n + ':', '\n' + n + '：', '\n' + n + ' :')
        }
        return out
    } catch {
        return []
    }
}

const escapeRe = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** ตาข่ายนิรภัยตอนเซฟ: ถ้าคำตอบมีบรรทัดที่ขึ้นต้นด้วยชื่อคนอื่น (เช่น "โรส: ...") ตัดตั้งแต่ตรงนั้นทิ้ง แต่เก็บแท็กท้ายข้อความไว้ */
function trimOtherSpeakers(chatId: number | string, meId: string, raw: string): string {
    try {
        const names = otherCastNames(chatId, meId)
        if (names.length === 0) return raw
        const tagAt = raw.indexOf('<<')
        const body = tagAt >= 0 ? raw.slice(0, tagAt) : raw
        const tail = tagAt >= 0 ? raw.slice(tagAt) : ''
        let end = body.length
        for (const n of names) {
            const re = new RegExp('\\n[ \\t]*[*_\\[(]*' + escapeRe(n) + '[*_\\])]*[ \\t]*[:：]')
            const m = re.exec(body)
            if (m && m.index > 0 && m.index < end) end = m.index
        }
        if (end >= body.length) return raw
        const kept = body.slice(0, end).trimEnd()
        return tail ? kept + ' ' + tail : kept
    } catch {
        return raw
    }
}

export function clearWhifSpeakerOverride(): void {
    setSpeakerOverride(null)
}

/**
 * เทิร์นของผู้ร่วมฉาก: ไม่สลับการ์ดอีกต่อไป (การสลับทำให้ prompt เปลี่ยนตั้งแต่ต้น แคชของโมเดลใช้ไม่ได้ ต้องอ่านประวัติใหม่ทั้งหมด)
 * ใช้การ์ดตัวหลักเป็นฐานเดิมทุกเทิร์น แล้วบอกว่าใครพูดที่ท้าย prompt แทน
 */
export function resolveWhifSpeakerCard<T>(chatId: number | string, mainCard: T): T {
    try {
        const sp = getSpeakerOverride()
        const safe = safeId(chatId)
        if (!sp || sp.chatId !== safe) return mainCard
        const guest = roomOf(chatId)?.guests.find((g) => g.id === sp.guestId)
        if (!guest || guest.libraryId === undefined) return mainCard
        setPendingGuestTurn({ chatId: safe, guestId: guest.id, guestName: guest.name })
    } catch {
        // ใช้ตัวหลัก
    }
    return mainCard
}

/** ชื่อที่จะใช้เป็นหัวข้อความตอบ (ผู้ร่วมฉากที่ถูกเลือก หรือชื่อตัวหลัก) */
export function getWhifSpeakerName(chatId: number | string, fallback: string): string {
    try {
        const sp = getSpeakerOverride()
        if (!sp || sp.chatId !== safeId(chatId)) return fallback
        return roomOf(chatId)?.guests.find((g) => g.id === sp.guestId)?.name ?? fallback
    } catch {
        return fallback
    }
}

/** ข้อมูลย่อของผู้ร่วมฉากทุกคน ต่อท้ายการ์ดหลักเหมือนกันทุกเทิร์น (ลำดับคงที่ จึงใช้แคชซ้ำได้ไม่ว่าใครพูด) */
function buildCastBlock(chatId: number | string): string {
    try {
        const room = roomOf(chatId)
        if (!room) return ''
        const parts: string[] = []
        for (const g of room.guests) {
            if (g.libraryId === undefined) continue
            const card = Characters.db.live.card(g.libraryId).sync()
            if (!card) continue
            const body = [card.description, card.personality]
                .filter((t) => typeof t === 'string' && t.trim())
                .join(' ')
                .replace(/\{\{\s*char\s*\}\}/gi, g.name)
                .replace(/\s+/g, ' ')
                .trim()
                .slice(0, 700)
            if (body) parts.push('[ข้อมูลผู้ร่วมฉาก ' + g.name + ': ' + body + ']')
        }
        return parts.join('\n')
    } catch {
        return ''
    }
}

/**
 * สร้าง prompt ของเทิร์นนี้: ส่วนต้น (การ์ดหลัก + กติกาฉาก + ข้อมูลย่อผู้ร่วมฉากทุกคน) เหมือนเดิมทุกเทิร์น
 * ส่วนที่ขึ้นกับว่าใครพูด (ค่าความรู้สึก กติกาแท็ก ลำดับตอบต่อ) ไปอยู่ท้ายข้อความผู้ใช้ล่าสุดเท่านั้น
 */
export function withWhifSceneForSpeaker<T>(chatId: number | string, character: T): T {
    turnPrefix = ''
    turnDirective = ''
    turnStops = []
    let out = withWhifScene(chatId, character)
    try {
        const c = out as any
        const cast = buildCastBlock(chatId)
        if (cast && c && typeof c === 'object') {
            const desc = typeof c.description === 'string' ? c.description : ''
            out = { ...c, description: desc ? desc + '\n\n' + cast : cast } as T
        }
        const room = roomOf(chatId)
        const sp = getSpeakerOverride()
        const guest = sp && sp.chatId === safeId(chatId) ? room?.guests.find((g) => g.id === sp.guestId) : undefined
        // ฉากที่มีผู้ร่วมฉากจากคลัง: ต่อ "ชื่อผู้พูด: " ท้าย prompt เสมอ ฉากเดี่ยวไม่ยุ่ง
        const multi = !!room && room.guests.some((g) => g.libraryId !== undefined)
        turnPrefix = multi ? (guest ? guest.name : room!.mainName) + ': ' : ''
        if (room && multi) {
            const me = guest ? guest.name : room.mainName
            turnDirective = buildTurnDirective(chatId, guest ? guest.id : 'main', me, guest?.libraryId)
            turnStops = getWhifExtraStops(chatId)
        }
        if (room && guest) {
            const blocks = buildGuestTurnBlocks({
                guestName: guest.name,
                mainName: room.mainName,
                otherNames: room.guests.filter((g) => g.id !== guest.id).map((g) => g.name),
                values: guest.values,
                tone: room.tone,
                dialoguePct: room.dialoguePct,
                choicesEnabled: room.choicesEnabled,
            })
            const note = relayNoteLines(chatId, guest.name)
            setWhifTailOverride([blocks.staticBlock, blocks.tail, ...note].join('\n'), guest.name)
        } else if (room) {
            const note = relayNoteLines(chatId, room.mainName)
            const rule = ownLinesOnlyRule(room.mainName, room.guests.map((g) => g.name))
            const all = rule ? [rule, ...note] : note
            if (all.length > 0) appendWhifTail(all.join('\n'))
        }
        if (room) {
            const actor = guest ? guest.id : 'main'
            const seed = (guest ? guest.values : room.values)?.affection
            const who = guest ? guest.name : room.mainName
            const rule = favorRule(safeId(chatId), actor, who, seed) + '\n' + placeRule(
                safeId(chatId),
                guest ? guest.id : 'main',
                guest ? guest.name : room.mainName
            )
            if (turnDirective) turnDirective += '\n' + rule
            else appendWhifTail(rule)
        }
    } catch {
        // ใช้ prompt ตัวหลักตามเดิม
    }
    return out
}

/** ปรับคะแนนของผู้พูด แล้วคัดลอกเป็นค่า 0-100 ให้ระบบไอเดียเรื่องใช้ (แหล่งข้อมูลเดียวคือ whifFavor) */
function finish(chatId: string | number, speaker: string, raw: string, text: string): string {
    const id = safeId(chatId)
    const room = roomOf(chatId)
    if (!room) return text
    const actors = [
        { id: 'main', name: room.mainName, seed: room.values?.affection },
        ...room.guests.map((g) => ({ id: g.id, name: g.name, seed: g.values?.affection })),
    ]
    const out = finishTurn(id, speaker, actors, raw, text)
    const mirror = (actor: string) => {
        const v = Math.round(pointsOf(id, actor) / 4.99)
        return { affection: v, trust: v, fondness: v, obsession: 0, aversion: 0, fear: 0 }
    }
    useWhifStore.setState((s) => ({
        rooms: {
            ...s.rooms,
            [id]: {
                ...s.rooms[id],
                values: mirror('main'),
                guests: s.rooms[id].guests.map((g) => ({ ...g, values: mirror(g.id) })),
            },
        },
    }))
    return out
}

/** อ่านแท็กตอนเซฟคำตอบ (รู้จักเทิร์นของผู้ร่วมฉาก) */
export function processWhifSpeakerReply(chatId: string | number, rawText: string): string {
    const turn = takePendingGuestTurn(safeId(chatId))
    if (!turn) {
        const text = takePlace(safeId(chatId), 'main', trimOtherSpeakers(chatId, 'main', String(rawText ?? '')))
        return finish(chatId, 'main', String(rawText ?? ''), processWhifModelReply(chatId, text))
    }
    try {
        const trimmed = takePlace(
            safeId(chatId),
            turn.guestId,
            trimOtherSpeakers(chatId, turn.guestId, String(rawText ?? ''))
        )
        return finish(chatId, turn.guestId, String(rawText ?? ''), processWhifModelReply(chatId, trimmed))
    } catch {
        return cleanWhifReplyText(String(rawText ?? ''))
    }
}
