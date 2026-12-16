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
        const value = await tr(f.value)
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
```[cite: 1]

---

### 2. `whifCharBrowser.tsx`

```tsx
// ค้นหาตัวละครจากเว็บแล้วนำเข้าเป็นการ์ดในเครื่อง (ตอนนี้รองรับ Chub.ai + นำเข้าจากลิงก์)
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, Image, Modal, Pressable, StatusBar, Text, TextInput, View } from 'react-native'

import { Characters } from '@lib/state/characters'
import { buildBlankCharacterCard, characterCardV2Schema } from '@lib/state/characters/schema'
import { Logger } from '@lib/state/Logger'
import { FileUtils, writeBase64File } from '@lib/utils/File'
import { extractPngTextChunk } from '@vali98/react-native-png-utils'

import { buildCompactCard, normalizeCard } from './whifCardCompact'

type ImportOpts = { compact: boolean; thai: boolean }
const CARD_KEYWORDS = ['Description', 'Comment', 'character_card', 'chara', 'ccv3']

type Hit = {
    id: string
    name: string
    tagline: string
    tags: string[]
    image: string
    tokens: number
    stars: number
}

type SortKey = 'download_count' | 'created_at' | 'star_count'

const SORTS: { key: SortKey; label: string }[] = [
    { key: 'download_count', label: 'ยอดนิยม' },
    { key: 'created_at', label: 'ใหม่ล่าสุด' },
    { key: 'star_count', label: 'ดาวมากสุด' },
]

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

function toBase64(bytes: Uint8Array): string {
    const parts: string[] = []
    for (let i = 0; i < bytes.length; i += 3) {
        const a = bytes[i]
        const b = i + 1 < bytes.length ? bytes[i + 1] : 0
        const c = i + 2 < bytes.length ? bytes[i + 2] : 0
        parts.push(
            B64[a >> 2] +
                B64[((a & 3) << 4) | (b >> 4)] +
                (i + 1 < bytes.length ? B64[((b & 15) << 2) | (c >> 6)] : '=') +
                (i + 2 < bytes.length ? B64[c & 63] : '=')
        )
    }
    return parts.join('')
}

const SEARCH_HOSTS = ['https://gateway.chub.ai/search', 'https://api.chub.ai/search']

// Chub อยู่หลัง Cloudflare: คำขอที่ไม่มี header แบบเบราว์เซอร์ (React Native ส่ง okhttp เฉยๆ) มักโดน 403
const BROWSER_HEADERS: Record<string, string> = {
    'User-Agent':
        'Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
    Accept: 'application/json, text/plain, */*',
    'Accept-Language': 'en-US,en;q=0.9',
    Origin: 'https://chub.ai',
    Referer: 'https://chub.ai/',
}

async function describeFailure(host: string, res: Response): Promise<string> {
    let body = ''
    try {
        body = (await res.text()).replace(/\s+/g, ' ').trim().slice(0, 80)
    } catch {
        body = ''
    }
    const name = host.replace('https://', '').split('/')[0]
    return name + ' HTTP ' + res.status + (body ? ' (' + body + ')' : '')
}

async function chubSearch(query: string, page: number, sort: SortKey, nsfw: boolean): Promise<Hit[]> {
    const base = [
        'search=' + encodeURIComponent(query),
        'first=20',
        'page=' + page,
        'namespace=characters',
        'sort=' + sort,
        'asc=false',
        'nsfw=' + (nsfw ? 'true' : 'false'),
        'nsfl=' + (nsfw ? 'true' : 'false'),
    ]
    // ชุดพารามิเตอร์เต็ม และชุดเรียบง่าย (กันกรณีเซิร์ฟเวอร์ไม่รับพารามิเตอร์พิเศษ)
    const variants = [
        base.concat(['include_forks=true', 'min_tokens=0', 'venus=true', 'chub=true']).join('&'),
        base.join('&'),
    ]
    const errors: string[] = []
    for (const qs of variants) {
        for (const host of SEARCH_HOSTS) {
            try {
                const res = await fetch(host + '?' + qs, { headers: BROWSER_HEADERS })
                if (!res.ok) {
                    errors.push(await describeFailure(host, res))
                    continue
                }
                const json: any = await res.json()
                const nodes: any[] = json?.data?.nodes ?? json?.nodes ?? []
                return nodes
                    .filter((n) => n && n.fullPath)
                    .map((n) => ({
                        id: String(n.fullPath),
                        name: String(n.name ?? n.fullPath),
                        tagline: String(n.tagline ?? ''),
                        tags: Array.isArray(n.topics) ? n.topics.map(String) : [],
                        image: String(n.avatar_url ?? n.max_res_url ?? ''),
                        tokens: Number(n.nTokens ?? n.n_tokens ?? 0),
                        stars: Number(n.starCount ?? n.star_count ?? 0),
                    }))
            } catch (error) {
                errors.push(host.replace('https://', '').split('/')[0] + ': ' + String(error))
            }
        }
    }
    const unique = errors.filter((e, i) => errors.indexOf(e) === i)
    throw new Error('ค้นหาไม่สำเร็จ: ' + (unique.join(' | ') || 'ไม่ทราบสาเหตุ'))
}

function utf8Decode(bytes: Uint8Array): string {
    let out = ''
    let i = 0
    while (i < bytes.length) {
        const c = bytes[i++]
        if (c < 0x80) {
            out += String.fromCharCode(c)
        } else if (c < 0xe0) {
            out += String.fromCharCode(((c & 0x1f) << 6) | (bytes[i++] & 0x3f))
        } else if (c < 0xf0) {
            out += String.fromCharCode(((c & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f))
        } else {
            const cp = ((c & 0x07) << 18) | ((bytes[i++] & 0x3f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f)
            const u = cp - 0x10000
            out += String.fromCharCode(0xd800 + (u >> 10), 0xdc00 + (u & 0x3ff))
        }
    }
    return out
}

// ย่อ/แปลการ์ดตามตัวเลือก แล้วสร้างการ์ดในเครื่อง (imageUri คือไฟล์ PNG ต้นฉบับ ใช้เป็นรูปโปรไฟล์)
async function createFromJson(json: unknown, opts: ImportOpts, imageUri?: string): Promise<void> {
    if (opts.compact || opts.thai) {
        const raw = normalizeCard(json)
        if (raw) {
            const built = await buildCompactCard(raw, opts.thai)
            if (opts.thai && !built.translated) Logger.warnToast('แปลไทยไม่สำเร็จ ใช้ข้อความต้นฉบับแทน')
            const card = buildBlankCharacterCard(built.name, {
                description: built.description,
                personality: built.personality,
                scenario: built.scenario,
                first_mes: built.first_mes,
            })
            card.data.tags = built.tags
            const id = await Characters.actions.createCard(card, { imageUri })
            if (id === undefined) throw new Error('สร้างการ์ดไม่สำเร็จ')
            return
        }
    }
    if (imageUri) {
        const result = await Characters.actions.importCardImage(imageUri)
        if (!result.success) throw result.error
        return
    }
    const parsed = characterCardV2Schema.safeParse(json)
    if (!parsed.success) throw new Error('รูปแบบการ์ดไม่รองรับ (ต้องเป็นการ์ด V2)')
    const id = await Characters.actions.createCard(parsed.data)
    if (id === undefined) throw new Error('สร้างการ์ดไม่สำเร็จ')
}

// รับไบต์ของการ์ด (PNG ที่ฝังข้อมูลการ์ด หรือ JSON) แล้วสร้างการ์ดในเครื่อง
async function importBytes(bytes: Uint8Array, opts: ImportOpts): Promise<void> {
    if (bytes.length > 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e) {
        const path = FileUtils.getCacheDir('whif_import_' + Date.now() + '.png')
        const b64 = toBase64(bytes)
        await writeBase64File(path, b64)
        if (!opts.compact && !opts.thai) {
            const result = await Characters.actions.importCardImage(path)
            if (!result.success) throw result.error
            return
        }
        const [chunk] = extractPngTextChunk(b64, { keywords: CARD_KEYWORDS })
        if (!chunk) throw new Error('ไม่พบข้อมูลการ์ดในรูป PNG')
        let json: unknown
        try {
            json = JSON.parse(chunk.data)
        } catch {
            throw new Error('ข้อมูลการ์ดในรูปอ่านไม่ได้')
        }
        await createFromJson(json, opts, path)
        return
    }
    let data: unknown
    try {
        data = JSON.parse(utf8Decode(bytes))
    } catch {
        throw new Error('ไฟล์ที่ได้ไม่ใช่การ์ดตัวละคร (ไม่ใช่ PNG หรือ JSON)')
    }
    await createFromJson(data, opts)
}

async function importChub(fullPath: string, opts: ImportOpts): Promise<void> {
    const errors: string[] = []
    try {
        const res = await fetch('https://api.chub.ai/api/characters/download', {
            method: 'POST',
            headers: { ...BROWSER_HEADERS, 'Content-Type': 'application/json' },
            body: JSON.stringify({ format: 'tavern', fullPath, version: 'main' }),
        })
        if (res.ok) {
            await importBytes(new Uint8Array(await res.arrayBuffer()), opts)
            return
        }
        errors.push(await describeFailure('https://api.chub.ai', res))
    } catch (e) {
        errors.push(String(e instanceof Error ? e.message : e))
    }
    // สำรอง: ไฟล์การ์ด PNG บน CDN รูปภาพของ Chub (ไม่ผ่าน API)
    try {
        const res = await fetch('https://avatars.charhub.io/avatars/' + fullPath + '/chara_card_v2.png', {
            headers: BROWSER_HEADERS,
        })
        if (res.ok) {
            await importBytes(new Uint8Array(await res.arrayBuffer()), opts)
            return
        }
        errors.push(await describeFailure('https://avatars.charhub.io', res))
    } catch (e) {
        errors.push(String(e instanceof Error ? e.message : e))
    }
    throw new Error('ดาวน์โหลดไม่สำเร็จ: ' + errors.join(' | '))
}

async function importFromLink(link: string, opts: ImportOpts): Promise<void> {
    const url = link.trim()
    const m = /(?:chub\.ai|charhub\.io)\/characters\/([^\s?#]+)/i.exec(url)
    if (m) return importChub(m[1].replace(/\/+$/, ''), opts)
    if (!/^https?:\/\//i.test(url)) throw new Error('ลิงก์ไม่ถูกต้อง')
    const res = await fetch(url, { headers: { 'User-Agent': BROWSER_HEADERS['User-Agent'] } })
    if (!res.ok) throw new Error('ดาวน์โหลดไม่สำเร็จ (HTTP ' + res.status + ')')
    await importBytes(new Uint8Array(await res.arrayBuffer()), opts)
}

const chip = (active: boolean) => ({
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: active ? '#4f46e5' : '#1e293b',
    borderWidth: 1,
    borderColor: active ? '#818cf8' : '#334155',
})

type Props = { visible: boolean; onClose: () => void }

const WhifCharBrowser: React.FC<Props> = ({ visible, onClose }) => {
    const [query, setQuery] = useState('')
    const [sort, setSort] = useState<SortKey>('download_count')
    const [nsfw, setNsfw] = useState(true)
    const [compact, setCompact] = useState(true)
    const [thai, setThai] = useState(true)
    const [hits, setHits] = useState<Hit[]>([])
    const [page, setPage] = useState(1)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState('')
    const [busyId, setBusyId] = useState('')
    const [doneIds, setDoneIds] = useState<string[]>([])
    const [link, setLink] = useState('')
    const loadedOnce = useRef(false)

    const run = useCallback(
        async (nextPage: number, replace: boolean, q: string, s: SortKey, n: boolean) => {
            setLoading(true)
            setError('')
            try {
                const found = await chubSearch(q.trim(), nextPage, s, n)
                setHits((prev) => (replace ? found : [...prev, ...found]))
                setPage(nextPage)
            } catch (e) {
                setError(String(e instanceof Error ? e.message : e))
            } finally {
                setLoading(false)
            }
        },
        []
    )

    useEffect(() => {
        if (visible && !loadedOnce.current) {
            loadedOnce.current = true
            run(1, true, '', 'download_count', true)
        }
    }, [visible, run])

    const search = (s: SortKey = sort, n: boolean = nsfw) => run(1, true, query, s, n)

    const doImport = async (hit: Hit) => {
        if (busyId) return
        setBusyId(hit.id)
        try {
            await importChub(hit.id, { compact, thai })
            setDoneIds((prev) => [...prev, hit.id])
            Logger.infoToast('เพิ่มตัวละคร "' + hit.name + '" แล้ว')
        } catch (e) {
            Logger.errorToast('นำเข้าไม่สำเร็จ: ' + String(e instanceof Error ? e.message : e))
        } finally {
            setBusyId('')
        }
    }

    const doImportLink = async () => {
        if (busyId || !link.trim()) return
        setBusyId('link')
        try {
            await importFromLink(link, { compact, thai })
            setLink('')
            Logger.infoToast('เพิ่มตัวละครจากลิงก์แล้ว')
        } catch (e) {
            Logger.errorToast('นำเข้าไม่สำเร็จ: ' + String(e instanceof Error ? e.message : e))
        } finally {
            setBusyId('')
        }
    }

    return (
        <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
            <View style={{ flex: 1, backgroundColor: '#0f172a', paddingTop: (StatusBar.currentHeight ?? 24) + 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingBottom: 8 }}>
                    <Text style={{ flex: 1, color: '#f8fafc', fontSize: 18, fontWeight: '800' }}>ค้นหาตัวละครออนไลน์ (Chub.ai)</Text>
                    <Pressable onPress={onClose} style={chip(false)}>
                        <Text style={{ color: '#e2e8f0', fontWeight: '700' }}>ปิด</Text>
                    </Pressable>
                </View>

                <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 14 }}>
                    <TextInput
                        value={query}
                        onChangeText={setQuery}
                        onSubmitEditing={() => search()}
                        placeholder="ชื่อ หรือคีย์เวิร์ด (อังกฤษได้ผลดีสุด)"
                        placeholderTextColor="#64748b"
                        returnKeyType="search"
                        style={{
                            flex: 1,
                            color: '#f8fafc',
                            backgroundColor: '#1e293b',
                            borderRadius: 10,
                            paddingHorizontal: 12,
                            borderWidth: 1,
                            borderColor: '#334155',
                        }}
                    />
                    <Pressable onPress={() => search()} style={[chip(true), { justifyContent: 'center' }]}>
                        <Text style={{ color: '#fff', fontWeight: '800' }}>ค้นหา</Text>
                    </Pressable>
                </View>

                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 14, paddingTop: 10 }}>
                    {SORTS.map((s) => (
                        <Pressable
                            key={s.key}
                            onPress={() => {
                                setSort(s.key)
                                search(s.key, nsfw)
                            }}
                            style={chip(sort === s.key)}>
                            <Text style={{ color: '#f1f5f9', fontSize: 12 }}>{s.label}</Text>
                        </Pressable>
                    ))}
                    <Pressable
                        onPress={() => {
                            setNsfw(!nsfw)
                            search(sort, !nsfw)
                        }}
                        style={chip(nsfw)}>
                        <Text style={{ color: '#f1f5f9', fontSize: 12 }}>{nsfw ? '18+ เปิด' : '18+ ปิด'}</Text>
                    </Pressable>
                </View>

                <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingTop: 8 }}>
                    <Pressable onPress={() => setCompact(!compact)} style={chip(compact)}>
                        <Text style={{ color: '#f1f5f9', fontSize: 12 }}>
                            {compact ? 'ย่อข้อมูลสำคัญ: เปิด' : 'ย่อข้อมูลสำคัญ: ปิด'}
                        </Text>
                    </Pressable>
                    <Pressable onPress={() => setThai(!thai)} style={chip(thai)}>
                        <Text style={{ color: '#f1f5f9', fontSize: 12 }}>{thai ? 'แปลเป็นไทย: เปิด' : 'แปลเป็นไทย: ปิด'}</Text>
                    </Pressable>
                </View>

                <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingTop: 10 }}>
                    <TextInput
                        value={link}
                        onChangeText={setLink}
                        placeholder="หรือวางลิงก์ chub.ai / ลิงก์ไฟล์การ์ด .png .json"
                        placeholderTextColor="#64748b"
                        autoCapitalize="none"
                        autoCorrect={false}
                        style={{
                            flex: 1,
                            color: '#f8fafc',
                            backgroundColor: '#1e293b',
                            borderRadius: 10,
                            paddingHorizontal: 12,
                            borderWidth: 1,
                            borderColor: '#334155',
                        }}
                    />
                    <Pressable onPress={doImportLink} style={[chip(false), { justifyContent: 'center' }]}>
                        {busyId === 'link' ? (
                            <ActivityIndicator color="#e2e8f0" />
                        ) : (
                            <Text style={{ color: '#e2e8f0', fontWeight: '700' }}>นำเข้า</Text>
                        )}
                    </Pressable>
                </View>

                {error !== '' && (
                    <Text style={{ color: '#fca5a5', fontSize: 12, paddingHorizontal: 14, paddingTop: 8 }}>
                        ค้นหาไม่สำเร็จ: {error}
                    </Text>
                )}

                <FlatList
                    data={hits}
                    keyExtractor={(h) => h.id}
                    contentContainerStyle={{ padding: 14, gap: 10 }}
                    ListEmptyComponent={
                        loading ? null : (
                            <Text style={{ color: '#94a3b8', textAlign: 'center', marginTop: 24 }}>ไม่พบตัวละคร</Text>
                        )
                    }
                    ListFooterComponent={
                        loading ? (
                            <ActivityIndicator color="#818cf8" style={{ marginVertical: 16 }} />
                        ) : hits.length > 0 ? (
                            <Pressable
                                onPress={() => run(page + 1, false, query, sort, nsfw)}
                                style={[chip(false), { alignSelf: 'center', marginVertical: 12 }]}>
                                <Text style={{ color: '#e2e8f0' }}>โหลดเพิ่ม</Text>
                            </Pressable>
                        ) : null
                    }
                    renderItem={({ item }) => {
                        const done = doneIds.includes(item.id)
                        return (
                            <View
                                style={{
                                    flexDirection: 'row',
                                    gap: 10,
                                    backgroundColor: '#1e293b',
                                    borderRadius: 12,
                                    padding: 10,
                                    borderWidth: 1,
                                    borderColor: '#334155',
                                }}>
                                {item.image !== '' ? (
                                    <Image
                                        source={{ uri: item.image }}
                                        style={{ width: 72, height: 72, borderRadius: 10, backgroundColor: '#0f172a' }}
                                    />
                                ) : (
                                    <View style={{ width: 72, height: 72, borderRadius: 10, backgroundColor: '#0f172a' }} />
                                )}
                                <View style={{ flex: 1, gap: 3 }}>
                                    <Text numberOfLines={1} style={{ color: '#f8fafc', fontWeight: '800', fontSize: 15 }}>
                                        {item.name}
                                    </Text>
                                    <Text numberOfLines={2} style={{ color: '#cbd5e1', fontSize: 12 }}>
                                        {item.tagline}
                                    </Text>
                                    <Text numberOfLines={1} style={{ color: '#818cf8', fontSize: 11 }}>
                                        {item.tags.slice(0, 5).join(' · ')}
                                    </Text>
                                    <Text style={{ color: '#64748b', fontSize: 11 }}>
                                        {item.tokens > 0 ? item.tokens + ' โทเคน' : ''}
                                        {item.stars > 0 ? '  ★ ' + item.stars : ''}
                                    </Text>
                                </View>
                                <Pressable
                                    disabled={done || busyId !== ''}
                                    onPress={() => doImport(item)}
                                    style={[chip(!done), { alignSelf: 'center', opacity: busyId !== '' && busyId !== item.id ? 0.4 : 1 }]}>
                                    {busyId === item.id ? (
                                        <ActivityIndicator color="#fff" />
                                    ) : (
                                        <Text style={{ color: '#fff', fontWeight: '800' }}>{done ? 'เพิ่มแล้ว ✓' : 'นำเข้า'}</Text>
                                    )}
                                </Pressable>
                            </View>
                        )
                    }}
                />
            </View>
        </Modal>
    )
}

export default WhifCharBrowser
```[cite: 2]

ต้องการให้แก้หรือปรับพฤติกรรมตรงไหนของสองไฟล์นี้เพิ่มอีกไหมครับ?
