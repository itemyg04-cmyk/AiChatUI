// แยกการ์ดที่มีหลายตัวละครในใบเดียว (เช่น "Jasmine and Anissa") ออกเป็นการ์ดละตัว
// หลักการ: ดึงรายชื่อจากชื่อการ์ด แล้วแบ่งข้อความตามว่าส่วนไหนเป็นของใคร ส่วนที่เป็นของทุกคน (โลก/ฉาก) ใส่ให้ทุกใบ
// ถ้าแบ่งไม่ได้อย่างมั่นใจ จะคืน [] เพื่อให้นำเข้าเป็นการ์ดใบเดียวเหมือนเดิม (ไม่เสี่ยงทำการ์ดพัง)

import type { RawCard } from './whifCardCompact'

const MIN_OWN_CHARS = 30
const MAX_CHARACTERS = 6

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** ดึงรายชื่อตัวละครจากชื่อการ์ด เช่น "A and B", "A & B", "A, B, C", "A/B", "A และ B" */
export function splitNames(cardName: string): string[] {
    const parts = String(cardName ?? '')
        .replace(/[\[\]()（）]/g, ' ')
        .replace(/,\s*(?:and|&|และ)\s+/gi, ', ')
        .split(/\s*(?:,|&|\+|\/|\||；|;|\band\b|\bx\b|และ|กับ)\s*/i)
        .map((p) => p.trim())
        .filter(Boolean)
    const unique = parts.filter((p, i) => parts.findIndex((q) => q.toLowerCase() === p.toLowerCase()) === i)
    if (unique.length < 2 || unique.length > MAX_CHARACTERS) return []
    if (unique.some((p) => p.length < 2 || p.length > 40)) return []
    return unique
}

const emptyOwned = (n: number) => Array.from({ length: n }, () => ({ own: [] as string[] }))

type Split = { own: string[]; shared: string } | null

const ownLen = (own: string[]) => own.join('').replace(/\s+/g, '').length

/** วิธี 1: แท็ก <ชื่อ>...</ชื่อ> หรือ <1>...</1>, <2>...</2> (เรียงตามลำดับชื่อ) */
function byTags(text: string, names: string[]): Split {
    const own: string[] = []
    let rest = text
    for (let k = 0; k < names.length; k++) {
        const candidates = [names[k], String(k + 1)]
        let found = ''
        for (const tag of candidates) {
            const re = new RegExp('<\\s*' + escapeRe(tag).replace(/\s+/g, '\\s*') + '\\s*>([\\s\\S]*?)<\\s*/\\s*' + escapeRe(tag).replace(/\s+/g, '\\s*') + '\\s*>', 'i')
            const m = re.exec(rest)
            if (m && m[1].trim()) {
                found = m[1].trim()
                rest = rest.replace(m[0], '\n')
                break
            }
        }
        if (!found) return null
        own.push(found)
    }
    return { own, shared: rest.trim() }
}

/** วิธี 2: จัดรายบรรทัด — บรรทัดหัวข้อ ("Jasmine:", "# Jasmine", "[Jasmine: ...") ทำให้ส่วนต่อจากนั้นเป็นของคนนั้นจนเจอหัวข้อใหม่
 *  บรรทัดที่เอ่ยชื่อคนเดียวเป็นของคนนั้นในย่อหน้านั้น บรรทัดที่เอ่ยหลายคนหรือไม่เอ่ยใครก่อนมีเจ้าของเป็นส่วนกลาง */
function byLines(text: string, names: string[]): Split {
    // ชื่อละติน: ต้องเป็นคำเต็ม (กัน "Ann" ไปชน "Anna") ชื่อไทย: ภาษาไทยไม่เว้นวรรค จึงจับตรงๆ ไม่ใช้ขอบคำ
    const reName = names.map((n) =>
        /[\u0E00-\u0E7F]/.test(n)
            ? new RegExp(escapeRe(n), 'i')
            : new RegExp('(?:^|[^A-Za-z0-9_])' + escapeRe(n) + '(?![A-Za-z0-9_])', 'i')
    )
    const reHeader = names.map(
        (n) =>
            new RegExp(
                '^[\\s#>*_\\-\\[<{]*(?:\\{\\{\\s*char\\s*\\}\\}\\s*[:：]?\\s*)?' +
                    escapeRe(n) +
                    "(?:['’]s)?(?:[ \\t]+[A-Za-z ]{0,24})?[ \\t]*(?:[:：\\]>}*]|$)",
                'i'
            )
    )
    const owned = emptyOwned(names.length)
    const sharedLines: string[] = []
    let sticky = -1
    let soft = -1
    for (const raw of text.replace(/\r/g, '').split('\n')) {
        const line = raw.trim()
        if (!line) {
            soft = -1
            continue
        }
        const header = reHeader.findIndex((r) => r.test(line))
        if (header >= 0) {
            sticky = header
            soft = -1
            owned[header].own.push(line)
            continue
        }
        const mentioned = reName.map((r, i) => (r.test(line) ? i : -1)).filter((i) => i >= 0)
        if (mentioned.length === 1) {
            soft = mentioned[0]
            owned[soft].own.push(line)
        } else if (mentioned.length > 1) {
            soft = -1
            sharedLines.push(line)
        } else if (soft >= 0) {
            owned[soft].own.push(line)
        } else if (sticky >= 0) {
            owned[sticky].own.push(line)
        } else {
            sharedLines.push(line)
        }
    }
    return { own: owned.map((o) => o.own.join('\n')), shared: sharedLines.join('\n') }
}

function attribute(text: string, names: string[]): Split {
    if (!text.trim()) return { own: names.map(() => ''), shared: '' }
    const t = byTags(text, names)
    if (t) return t
    return byLines(text, names)
}

/** สำรอง: ชื่อการ์ดไม่ได้บอกชื่อตัวละคร (เช่น "Family Story") แต่เนื้อหาแบ่งเป็นบล็อก <1>..</1>, <2>..</2> ให้ดึงชื่อจากในบล็อก
 *  (บรรทัด "Name: X" / "[Name: X" หรือหัวข้อบรรทัดแรก "X:") ต้องได้ชื่อครบทุกบล็อกถึงจะใช้ */
export function namesFromNumberedBlocks(description: string): string[] {
    const names: string[] = []
    for (let k = 1; k <= MAX_CHARACTERS + 1; k++) {
        const m = new RegExp('<\\s*' + k + '\\s*>([\\s\\S]*?)<\\s*/\\s*' + k + '\\s*>', 'i').exec(description)
        if (!m) break
        const body = m[1]
        const byField = /(?:^|[\n\[])\s*Name\s*[:：]\s*([^\n\]|,;]{2,30})/i.exec(body)
        const byHeader = /^\s*([^\n:：<>\[\]]{2,30})[:：]\s*$/m.exec(body)
        const name = (byField?.[1] ?? byHeader?.[1] ?? '').trim()
        if (!name) return []
        names.push(name)
    }
    const unique = names.filter((p, i) => names.findIndex((q) => q.toLowerCase() === p.toLowerCase()) === i)
    return unique.length >= 2 && unique.length === names.length && names.length <= MAX_CHARACTERS ? names : []
}

/** คืนการ์ดแยกเป็นตัวละคร (อย่างน้อย 2 ใบ) หรือ [] ถ้าการ์ดนี้ไม่ใช่การ์ดหลายตัวละคร/แบ่งไม่ได้อย่างมั่นใจ */
export function splitMultiCard(json: any): RawCard[] {
    try {
        if (!json || typeof json !== 'object') return []
        const d = json.data && typeof json.data === 'object' ? json.data : json
        const description = str(d.description)
        let names = splitNames(str(d.name))
        if (names.length < 2) names = namesFromNumberedBlocks(description)
        if (names.length < 2) return []
        const personality = str(d.personality)
        const scenario = str(d.scenario)
        const firstMes = str(d.first_mes)
        if (!description.trim()) return []

        const desc = attribute(description, names)
        if (!desc) return []
        // ทุกชื่อต้องมีเนื้อหาเป็นของตัวเองพอสมควร ไม่งั้นถือว่าไม่ใช่การ์ดหลายตัวละคร (เช่น ชื่อคู่ที่เป็นชื่อเรื่อง)
        if (desc.own.some((o) => ownLen([o]) < MIN_OWN_CHARS)) return []

        const pers = attribute(personality, names)
        const tags = Array.isArray(d.tags) ? d.tags.map((x: unknown) => String(x)) : []
        return names.map((name, i) => {
            const descParts = [desc.shared, desc.own[i]].filter((x) => x && x.trim())
            const persParts = pers ? [pers.shared, pers.own[i]].filter((x) => x && x.trim()) : []
            return {
                name,
                description: descParts.join('\n\n'),
                personality: persParts.join('\n'),
                scenario,
                first_mes: firstMes,
                tags,
                alternate_greetings: Array.isArray(d.alternate_greetings)
                    ? d.alternate_greetings.map((x: unknown) => String(x)).filter((x: string) => x.trim())
                    : [],
                mes_example: str(d.mes_example),
                system_prompt: str(d.system_prompt),
                post_history_instructions: str(d.post_history_instructions),
            }
        })
    } catch {
        return []
    }
}
