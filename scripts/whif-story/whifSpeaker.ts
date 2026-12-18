// สลับผู้พูดอัตโนมัติ: เมื่อผู้ใช้พูดถึงตัวละครที่ดึงมาจากคลัง คำตอบจะเป็นของตัวละครนั้น (ใช้การ์ดและชื่อของเขาเอง)
import { behaviorLine, statusLine } from './logic'
import type { WhifDialoguePct, WhifStatusMap, WhifTone } from './types'

export type SpeakerGuest = {
    id: string
    name: string
    libraryId?: number
    terms: string[]
}

export type SpeakerOverride = { chatId: string; guestId: string } | null

let override: SpeakerOverride = null
/** ผู้พูดล่าสุดของแต่ละแชท (guest id หรือ 'main') เก็บในหน่วยความจำ ใช้ต่อบทสนทนาเมื่อผู้ใช้ไม่เอ่ยชื่อใคร */
const lastSpeaker: Record<string, string> = {}
/** ถ้าเป็นเทิร์นของผู้ร่วมฉาก จะจำไว้จนกว่าจะอ่านแท็กตอนเซฟคำตอบ */
let pendingGuestTurn: { chatId: string; guestId: string; guestName: string } | null = null

export const setSpeakerOverride = (o: SpeakerOverride) => {
    override = o
}
export const getSpeakerOverride = () => override
export const getLastSpeaker = (chatId: string) => lastSpeaker[chatId]
export const setLastSpeaker = (chatId: string, id: string) => {
    lastSpeaker[chatId] = id
}
export const setPendingGuestTurn = (v: typeof pendingGuestTurn) => {
    pendingGuestTurn = v
}
export const takePendingGuestTurn = (chatId: string) => {
    const p = pendingGuestTurn
    if (p && p.chatId === chatId) {
        pendingGuestTurn = null
        return p
    }
    return null
}

/** ตัดวรรณยุกต์/ไม้ไต่คู้/การันต์และช่องว่าง เพื่อจับชื่อได้แม้พิมพ์ไม่ตรงเป๊ะ */
export const normName = (t: string) =>
    String(t ?? '')
        .toLowerCase()
        .replace(/[\u0E47-\u0E4E]/g, '')
        .replace(/\s+/g, '')

/**
 * หาว่าข้อความของผู้ใช้เอ่ยถึงใครก่อน
 * คืน 'main' ถ้าเอ่ยตัวหลักก่อน, guest ถ้าเอ่ยผู้ร่วมฉาก (เฉพาะที่ดึงจากคลัง), 'none' ถ้าไม่เอ่ยใครเลย
 */
export function pickSpeaker(
    mainName: string,
    guests: SpeakerGuest[],
    text: string
): { kind: 'main' } | { kind: 'guest'; guest: SpeakerGuest } | { kind: 'none' } {
    const t = normName(text)
    if (!t) return { kind: 'none' }
    let best: { pos: number; who: SpeakerGuest | 'main' } | null = null
    const consider = (pos: number, who: SpeakerGuest | 'main') => {
        if (pos < 0) return
        if (!best || pos < best.pos) best = { pos, who }
    }
    const mainTerm = normName(mainName)
    if (mainTerm.length >= 2) consider(t.indexOf(mainTerm), 'main')
    for (const g of guests) {
        if (g.libraryId === undefined) continue
        for (const term of g.terms) {
            if (term.length >= 2) consider(t.indexOf(term), g)
        }
    }
    const found = best as { pos: number; who: SpeakerGuest | 'main' } | null
    if (!found) return { kind: 'none' }
    return found.who === 'main' ? { kind: 'main' } : { kind: 'guest', guest: found.who }
}

const TONE_LINE: Record<WhifTone, string> = {
    auto: '',
    hl: 'แนวเรื่อง: โรแมนซ์ชาย-หญิง (HL)',
    bl: 'แนวเรื่อง: โรแมนซ์ชาย-ชาย (BL)',
    gl: 'แนวเรื่อง: โรแมนซ์หญิง-หญิง (GL)',
}

const RATIO_LINE: Record<WhifDialoguePct, string> = {
    90: 'เน้นบทพูดต่อเนื่อง แทบไม่บรรยาย แทรกท่าทางสั้นๆ ไม่เกิน 1 ประโยคต่อช่วง',
    70: 'บทพูดเป็นหลัก คำบรรยายสั้นๆ ห้ามบรรยายยาวติดกันเกิน 2 ประโยค',
    50: 'บทพูดกับคำบรรยายสัดส่วนพอๆ กัน',
    30: 'เน้นบรรยายความรู้สึกและบรรยากาศแบบนิยาย แทรกบทพูดสั้นๆ',
}

export type GuestTurnInput = {
    guestName: string
    mainName: string
    otherNames: string[]
    values: WhifStatusMap
    tone: WhifTone
    dialoguePct: WhifDialoguePct
    choicesEnabled: boolean
}

/** บล็อกที่ต่อท้าย description ของการ์ดผู้ร่วมฉาก (ส่วนที่แทบไม่เปลี่ยน) และบล็อกค่าสถานะที่ต่อท้ายข้อความผู้ใช้ */
export function buildGuestTurnBlocks(p: GuestTurnInput): { staticBlock: string; tail: string } {
    const others = [p.mainName, ...p.otherNames].filter(Boolean)
    const lines: string[] = []
    lines.push(
        '[เทิร์นนี้ไม่ใช่ตาของ ' +
            p.mainName +
            ' ให้ข้ามคำสั่งแท็กและค่าความรู้สึกของ ' +
            p.mainName +
            ' ที่อยู่ก่อนหน้า ข้อมูลตัวตนของ ' +
            p.guestName +
            ' ดูได้จากส่วนข้อมูลผู้ร่วมฉาก]'
    )
    lines.push(
        '[ฉากนี้มีหลายตัวละคร: คุณคือ ' +
            p.guestName +
            ' อยู่กับผู้ใช้และ ' +
            others.join(', ') +
            ' ตอนนี้ถึงตาคุณตอบ เขียนเฉพาะบทพูด ท่าทาง และความรู้สึกของ ' +
            p.guestName +
            ' เท่านั้น ห้ามเขียนบทพูด ความคิด หรือการกระทำของ ' +
            others.join(' หรือ ') +
            ' และห้ามเขียนแทนผู้ใช้ ห้ามขึ้นต้นด้วยชื่อตัวเอง ทุกตัวละครเป็นผู้ใหญ่ 18+ ปฏิเสธได้ตามความรู้สึก]'
    )
    lines.push(
        '[รัก=ผูกพันอบอุ่น, หลงใหล=ติดพันอยากครอบครอง, ไว้ใจ=เปิดใจ, ชื่นชอบ=ถูกใจเอ็นดู, รังเกียจ=ไม่ชอบ, กลัว=หวาดระแวง ให้แสดงออกสอดคล้องกับระดับค่าความรู้สึกของ ' +
            p.guestName +
            ' ที่มีต่อผู้ใช้ ตอบเป็นภาษาไทยทันที ห้ามเขียนวิเคราะห์หรือ thinking]'
    )
    const style = [
        TONE_LINE[p.tone],
        'สัดส่วนการเขียน บทพูดประมาณ ' + p.dialoguePct + '% คำบรรยายประมาณ ' + (100 - p.dialoguePct) + '%: ' + RATIO_LINE[p.dialoguePct],
    ]
        .filter(Boolean)
        .join(' | ')
    lines.push('[' + style + ']')
    lines.push('[ความยาวคำตอบ: ตอบกระชับ 2 ย่อหน้า รวมไม่เกินประมาณ 100 คำ จบประโยคและจบย่อหน้าให้สมบูรณ์]')
    const tagParts = [
        'ท้ายข้อความต้องมีแท็กสรุปผลของเทิร์นนี้ รูปแบบ <<@' +
            p.guestName +
            ':ชื่อค่า+จำนวน|ชื่อค่า-จำนวน>> จำนวน 1-5 ชื่อค่าใช้ได้เฉพาะ รัก/หลงใหล/ไว้ใจ/ชื่นชอบ/รังเกียจ/กลัว เช่น <<@' +
            p.guestName +
            ':รัก+2|กลัว-1>> ถ้าไม่มีอะไรเปลี่ยนใช้ <<@' +
            p.guestName +
            ':ไม่เปลี่ยน>>',
    ]
    if (p.choicesEnabled) {
        tagParts.push(
            'จากนั้นปิดท้ายด้วย <<ตัวเลือก: ข้อ 1 | ข้อ 2 | ข้อ 3>> เป็นสิ่งที่ผู้ใช้พูดหรือทำต่อได้ ข้อละไม่เกิน 1 ประโยค'
        )
    }
    tagParts.push('ห้ามอธิบายแท็ก')
    lines.push('[' + tagParts.join(' ') + ']')

    const tail = '[ความรู้สึกของ ' + p.guestName + ' ต่อผู้ใช้ตอนนี้ (0-100): ' + statusLine(p.values) + ']\n' + behaviorLine(p.guestName, p.values)
    return { staticBlock: lines.join('\n'), tail }
}
