// ย่อการ์ดตัวละครที่นำเข้า (Chub ฯลฯ) ให้เหลือเฉพาะข้อมูลสำคัญ และแปลเป็นไทยได้
// เหตุผล: การ์ดต้นฉบับยาวมาก ทำให้ prompt ใหญ่ อ่านบนมือถือช้า (28 โทเคน/วินาที) และกินพื้นที่บริบท

export type RawCard = {
    name: string
    description: string
    personality: string
    scenario: string
    first_mes: string
    tags: string[]
    // ฟิลด์เสริมของการ์ด V2 (ไม่บังคับ) เก็บไว้เพื่อให้ตรงกับการ์ดต้นฉบับ
    alternate_greetings?: string[]
    mes_example?: string
    system_prompt?: string
    post_history_instructions?: string
}

export type CompactFact = { label: string; value: string }

export type CompactResult = {
    name: string
    facts: CompactFact[]
    scenario: string
    greeting: string
    tags: string[]
}

const str = (v: unknown) => (typeof v === 'string' ? v : '')

/** รับ JSON การ์ดทุกแบบ (V1 ธรรมดา, V2 ที่มี data, V3) แล้วคืนฟิลด์ที่ใช้ */
export function normalizeCard(json: any): RawCard | null {
    if (!json || typeof json !== 'object') return null
    const d = json.data && typeof json.data === 'object' ? json.data : json
    const name = str(d.name).trim()
    if (!name) return null
    return {
        name,
        description: str(d.description),
        personality: str(d.personality),
        scenario: str(d.scenario),
        first_mes: str(d.first_mes),
        tags: Array.isArray(d.tags) ? d.tags.map((t: unknown) => String(t)) : [],
        alternate_greetings: Array.isArray(d.alternate_greetings)
            ? d.alternate_greetings.map((t: unknown) => String(t)).filter((t: string) => t.trim())
            : [],
        mes_example: str(d.mes_example),
        system_prompt: str(d.system_prompt),
        post_history_instructions: str(d.post_history_instructions),
    }
}

/** ล้างข้อความ: ตัด HTML/markdown รูป/โค้ดบล็อก และแปลงตัวแทนชื่อให้เป็นรูปแบบเดียวกัน */
export function cleanText(text: string, name: string): string {
    return String(text ?? '')
        .replace(/\r/g, '')
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
        .replace(/<\/?[a-zA-Z][^>]*>/g, ' ')
        .replace(/\{\{\s*char\s*\}\}/gi, name)
        .replace(/<\s*bot\s*>/gi, name)
        .replace(/<\s*user\s*>/gi, '{{user}}')
        .replace(/\*\*|__|~~/g, '')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
}

/** ตัดให้ไม่เกิน max ตัวอักษร โดยพยายามจบที่ท้ายประโยค/วลี */
export function cut(text: string, max: number): string {
    const t = String(text ?? '').replace(/\s+/g, ' ').trim()
    if (t.length <= max) return t
    const head = t.slice(0, max)
    const marks = ['. ', '! ', '? ', '。', '; ', ', ', ' ']
    let best = -1
    for (const m of marks) best = Math.max(best, head.lastIndexOf(m))
    return (best > max * 0.5 ? head.slice(0, best) : head).replace(/[,;\s]+$/, '')
}

// ป้ายข้อมูลที่ดึง (ภาษาอังกฤษ/ไทย) -> หมวดที่ใช้
const LABELS: { key: string; words: string[]; max: number }[] = [
    { key: 'age', words: ['age', 'อายุ'], max: 20 },
    { key: 'gender', words: ['gender', 'sex', 'เพศ'], max: 20 },
    { key: 'job', words: ['occupation', 'job', 'profession', 'role', 'class', 'อาชีพ'], max: 90 },
    { key: 'personality', words: ['personality', 'traits', 'trait', 'temperament', 'nature', 'character', 'นิสัย', 'บุคลิก'], max: 280 },
    { key: 'relationship', words: ['relationship', 'relationships', 'relation', 'relationship with', 'status', 'ความสัมพันธ์'], max: 260 },
    { key: 'family', words: ['family', 'siblings', 'sibling', 'sister', 'sisters', 'brother', 'brothers', 'mother', 'father', 'parents', 'relatives', 'ครอบครัว'], max: 220 },
    { key: 'likes', words: ['likes', 'like', 'loves', 'hobbies', 'hobby', 'ชอบ', 'งานอดิเรก'], max: 120 },
    { key: 'background', words: ['background', 'backstory', 'history', 'bio', 'summary', 'ประวัติ'], max: 220 },
    { key: 'speech', words: ['speech', 'speaking style', 'speech style', 'voice', 'catchphrase', 'วิธีพูด'], max: 120 },
]

const TH_LABEL: Record<string, string> = {
    age: 'อายุ',
    gender: 'เพศ',
    job: 'อาชีพ',
    personality: 'นิสัย',
    relationship: 'ความสัมพันธ์',
    family: 'ครอบครัว',
    likes: 'ชอบ',
    background: 'พื้นเพ',
    speech: 'วิธีพูด',
    summary: 'ภาพรวม',
}

const ORDER = ['age', 'gender', 'job', 'personality', 'relationship', 'family', 'background', 'likes', 'speech', 'summary']

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function extractFacts(text: string): Record<string, string> {
    const allWords = LABELS.flatMap((l) => l.words).sort((a, b) => b.length - a.length)
    const alt = allWords.map(escapeRe).join('|')
    // แยกบรรทัดที่ ; | [ ] และก่อนป้ายรูปแบบ "Label:" ที่ตามหลังจบประโยค (การ์ดหลายใบเขียนต่อกันบรรทัดเดียว)
    const withBreaks = text
        .replace(/[;|\[\]]/g, '\n')
        .replace(/([.!?])[ \t]+(?=[A-Z][A-Za-z' ]{1,30}[ \t]*[:：])/g, '$1\n')
    const spaced = withBreaks.replace(
        new RegExp('([^\\n])[ \\t]+((?:' + alt + ')(?:[ \\t]+(?:with|to|for)[ \\t]+[^:\\n]{1,25})?[ \\t]*[:：])', 'gi'),
        '$1\n$2'
    )
    const lineRe = new RegExp('^(' + alt + ')(?:[ \\t]+(?:with|to|for)[ \\t]+[^:\\n]{1,25})?[ \\t]*[:：=][ \\t]*(.+)$', 'i')
    const found: Record<string, string> = {}
    for (const rawLine of spaced.split('\n')) {
        const line = rawLine.replace(/^[\s\-*•#>_|]+/, '').trim()
        if (!line) continue
        const m = lineRe.exec(line)
        if (!m) continue
        const word = m[1].toLowerCase()
        const spec = LABELS.find((l) => l.words.includes(word))
        if (!spec || found[spec.key]) continue
        const value = m[2]
            .replace(/"\s*\+\s*"/g, ', ')
            .replace(/["()]/g, '')
            .replace(/[\s.;,]+$/, '')
            .trim()
        if (value) found[spec.key] = cut(value, spec.max)
    }
    return found
}

export function extractAge(card: RawCard): number | null {
    const hay = (card.description + '\n' + card.personality + '\n' + card.scenario).slice(0, 4000)
    const patterns = [
        /\bage[d]?\s*[:：=\-–]?\s*(\d{1,4})\b/i,
        /\b(\d{1,3})[\s-]*(?:years?|yrs?)[\s-]*old\b/i,
        /อายุ\s*[:：]?\s*(\d{1,4})/,
    ]
    for (const re of patterns) {
        const m = re.exec(hay)
        if (m) {
            const n = Number(m[1])
            if (Number.isFinite(n) && n > 0) return n
        }
    }
    return null
}

export function compactCard(card: RawCard): CompactResult {
    const name = card.name.trim()
    const desc = cleanText(card.description, name)
    const pers = cleanText(card.personality, name)
    const scen = cleanText(card.scenario, name)
    const facts = extractFacts(desc + '\n' + pers + '\n' + scen)

    const age = extractAge(card)
    if (age !== null && !facts.age) facts.age = String(age)
    if (!facts.personality && pers) facts.personality = cut(pers, 280)

    // ถ้าดึงตามป้ายได้น้อย ให้ใช้ต้นข้อความเป็นภาพรวมแทน (ส่วนต้นของการ์ดมักสรุปตัวละคร)
    const useful = Object.keys(facts).filter((k) => k !== 'age' && k !== 'gender').length
    if (useful < 2) {
        const flat = desc.replace(/\n+/g, ' ')
        if (flat) facts.summary = cut(flat, 520)
    }

    const ordered: CompactFact[] = []
    for (const key of ORDER) {
        if (facts[key]) ordered.push({ label: TH_LABEL[key] ?? key, value: facts[key] })
    }
    return {
        name,
        facts: ordered,
        scenario: cut(scen.replace(/\n+/g, ' '), 220),
        greeting: cut(cleanText(card.first_mes, name).replace(/\n{2,}/g, '\n'), 320),
        tags: card.tags.slice(0, 8),
    }
}

// ---- แปลเป็นไทย (ใช้บริการแปลฟรีของ Google ผ่านอินเทอร์เน็ตของเครื่อง ถ้าแปลไม่ได้จะใช้ต้นฉบับ) ----

const USER_TOKEN = 'USERX9'

function chunkText(text: string, size: number): string[] {
    const out: string[] = []
    let rest = text
    while (rest.length > size) {
        const head = rest.slice(0, size)
        let at = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '), head.lastIndexOf('\n'))
        if (at < size * 0.4) at = Math.max(head.lastIndexOf(', '), head.lastIndexOf(' '))
        if (at < 1) at = size - 1
        out.push(rest.slice(0, at + 1))
        rest = rest.slice(at + 1)
    }
    if (rest.trim()) out.push(rest)
    return out
}

async function translateChunk(chunk: string, signal?: AbortSignal): Promise<string> {
    const url =
        'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=th&dt=t&q=' + encodeURIComponent(chunk)
    const res = await fetch(url, {
        signal,
        headers: {
            'User-Agent':
                'Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
        },
    })
    if (!res.ok) throw new Error('แปลไม่สำเร็จ HTTP ' + res.status)
    const json: any = await res.json()
    const parts: any[] = Array.isArray(json?.[0]) ? json[0] : []
    const text = parts.map((p) => (Array.isArray(p) ? String(p[0] ?? '') : '')).join('')
    if (!text.trim()) throw new Error('ผลแปลว่างเปล่า')
    return text
}

/** แปลข้อความเป็นไทยทีละท่อน คืนต้นฉบับถ้าล้มเหลว (ไม่ทำให้การนำเข้าล้ม) */
export async function translateTh(text: string): Promise<{ text: string; ok: boolean }> {
    const src = String(text ?? '').trim()
    if (!src) return { text: '', ok: true }
    if (/[\u0E00-\u0E7F]/.test(src) && !/[A-Za-z]{4}/.test(src)) return { text: src, ok: true }
    const protectedText = src.replace(/\{\{\s*user\s*\}\}/gi, USER_TOKEN)
    try {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 15000)
        try {
            const pieces: string[] = []
            for (const c of chunkText(protectedText, 450)) pieces.push(await translateChunk(c, controller.signal))
            const joined = pieces.join('').replace(new RegExp(USER_TOKEN, 'gi'), '{{user}}')
            return { text: joined.trim(), ok: true }
        } finally {
            clearTimeout(timer)
        }
    } catch {
        return { text: src, ok: false }
    }
}

export type BuiltCard = {
    name: string
    description: string
    personality: string
    scenario: string
    first_mes: string
    tags: string[]
    translated: boolean
    mes_example?: string
    system_prompt?: string
    post_history_instructions?: string
    alternate_greetings?: string[]
}

/** ประกอบการ์ดย่อ (แปลถ้าเลือก) ความยาวรวมของ description ตั้งใจให้ไม่เกินราว 900 ตัวอักษร */
export async function buildCompactCard(card: RawCard, translate: boolean): Promise<BuiltCard> {
    const c = compactCard(card)
    let allOk = true
    const tr = async (text: string) => {
        if (!translate || !text) return text
        const r = await translateTh(text)
        if (!r.ok) allOk = false
        return r.text
    }
    const lines: string[] = ['ชื่อ: ' + c.name]
    for (const f of c.facts) {
        const value = f.label === 'อายุ' ? f.value : await tr(f.value)
        lines.push(f.label + ': ' + value)
    }
    return {
        name: c.name,
        description: lines.join('\n'),
        personality: '',
        scenario: await tr(c.scenario),
        first_mes: await tr(c.greeting),
        tags: c.tags,
        translated: translate && allOk,
    }
}

// ---- โหมดอัตโนมัติ: เก็บข้อมูลให้ตรงต้นฉบับที่สุด ย่อเฉพาะเมื่อยาวเกินจนโหลดช้า ----
// เกณฑ์เป็นจำนวนตัวอักษรของ description + personality + scenario (ปรับได้ที่นี่)
export const FULL_LIMIT_CHARS = 2000
export const FULL_LIMIT_CHARS_THAI = 1500 // ภาษาไทยกินโทเคนมากกว่า จึงตั้งเกณฑ์ต่ำกว่า
const EXTRA_MAX_CHARS = 1200 // ฟิลด์เสริมแต่ละอัน (ตัวอย่างบทสนทนา ฯลฯ) ยาวเกินนี้ไม่เก็บ
const ALT_GREETINGS_MAX = 3

/** allowShrink=true: ใช้การ์ดเต็มถ้าสั้นพอ ยาวเกินค่อยย่อ / false: เก็บเต็มเสมอ (แปลไทยได้ถ้าเลือก) */
export async function buildSmartCard(card: RawCard, translate: boolean, allowShrink: boolean): Promise<BuiltCard> {
    const name = card.name.trim()
    const size = (card.description + card.personality + card.scenario).length
    const limit = translate ? FULL_LIMIT_CHARS_THAI : FULL_LIMIT_CHARS
    if (allowShrink && size > limit) return buildCompactCard(card, translate)

    let allOk = true
    const tr = async (text: string) => {
        if (!translate || !text.trim()) return text
        const r = await translateTh(text)
        if (!r.ok) allOk = false
        return r.text
    }
    const keep = (t?: string) => (t && t.trim() && t.length <= EXTRA_MAX_CHARS ? t : '')
    const alts = (card.alternate_greetings ?? []).filter((t) => t.length <= EXTRA_MAX_CHARS).slice(0, ALT_GREETINGS_MAX)
    return {
        name,
        description: await tr(cleanText(card.description, name)),
        personality: await tr(cleanText(card.personality, name)),
        scenario: await tr(cleanText(card.scenario, name)),
        first_mes: await tr(card.first_mes),
        tags: card.tags,
        translated: translate && allOk,
        mes_example: keep(card.mes_example),
        system_prompt: keep(card.system_prompt),
        post_history_instructions: keep(card.post_history_instructions),
        alternate_greetings: alts,
    }
}
