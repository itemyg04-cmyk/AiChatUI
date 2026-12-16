// ย่อการ์ดตัวละครที่นำเข้า (Chub ฯลฯ) ให้เหลือเฉพาะข้อมูลสำคัญ และแปลเป็นไทยได้
// เหตุผล: การ์ดต้นฉบับยาวมาก ทำให้ prompt ใหญ่ อ่านบนมือถือช้า (28 โทเคน/วินาที) และกินพื้นที่บริบท

export type RawCard = {
    name: string
    description: string
    personality: string
    scenario: string
    first_mes: string
    tags: string[]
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

export function compactCard(card: RawCard): CompactResult {
    const name = card.name.trim()
    const desc = cleanText(card.description, name)
    const pers = cleanText(card.personality, name)
    const scen = cleanText(card.scenario, name)
    const facts = extractFacts(desc + '\n' + pers + '\n' + scen)

    if (!facts.personality && pers) facts.personality = cut(pers, 280)

    // ถ้าดึงตามป้ายได้น้อย ให้ใช้ต้นข้อความเป็นภาพรวมแทน (ส่วนต้นของการ์ดมักสรุปตัวละคร)
    const useful = Object.keys(facts).filter((k) => k !== 'age' && k !== 'gender').length
    if (useful < 2) {
        const flat =
