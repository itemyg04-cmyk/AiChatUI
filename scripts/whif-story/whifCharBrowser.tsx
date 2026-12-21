// ค้นหาตัวละครจากเว็บแล้วนำเข้าเป็นการ์ดในเครื่อง (ตอนนี้รองรับ Chub.ai + นำเข้าจากลิงก์)
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, Image, Modal, Pressable, ScrollView, StatusBar, Text, TextInput, View } from 'react-native'

import { Characters } from '@lib/state/characters'
import { buildBlankCharacterCard, characterCardV2Schema } from '@lib/state/characters/schema'
import { Logger } from '@lib/state/Logger'
import { FileUtils, writeBase64File } from '@lib/utils/File'
import { extractPngTextChunk } from '@vali98/react-native-png-utils'

import { buildSmartCard, normalizeCard, type RawCard } from './whifCardCompact'
import { splitMultiCard } from './whifCardSplit'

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
    kind: 'character' | 'lorebook' | 'preset' | 'other'
}

// ชนิดของผลลัพธ์ดูจากเส้นทางของมัน (lorebooks/ชื่อ/โปรเจกต์, presets/...) ที่เหลือถือเป็นตัวละคร
function hitKind(id: string): 'character' | 'lorebook' | 'preset' | 'other' {
    const head = id.split('/')[0].toLowerCase()
    if (head === 'lorebooks') return 'lorebook'
    if (head === 'presets') return 'preset'
    if (head === 'extensions' || head === 'stages' || head === 'people' || head === 'tags') return 'other'
    return 'character'
}
const KIND_LABEL: Record<string, string> = { lorebook: 'Lorebook', preset: 'Preset', other: 'อื่นๆ' }

type SortKey = 'download_count' | 'created_at' | 'star_count'

// แท็บประเภทผลค้นหา (เหมือนหัวข้อในหน้าค้นหาของ Chub)
// ค่า ns ของแต่ละแท็บคัดลอกจากคีย์แท็บของเว็บ chub.ai เอง (All = '*', Stages = 'extensions')
type TabKey = 'all' | 'characters' | 'lorebooks' | 'presets' | 'stages' | 'people' | 'tags'
const TABS: { key: TabKey; label: string; ns: string | null }[] = [
    { key: 'all', label: 'ทั้งหมด', ns: '*' },
    { key: 'characters', label: 'ตัวละคร', ns: 'characters' },
    { key: 'lorebooks', label: 'Lorebooks', ns: 'lorebooks' },
    { key: 'presets', label: 'Presets', ns: 'presets' },
    { key: 'stages', label: 'Stages', ns: 'extensions' },
    { key: 'people', label: 'คน', ns: 'people' },
    { key: 'tags', label: 'Tags', ns: 'tags' },
]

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

async function chubSearch(query: string, page: number, sort: SortKey, nsfw: boolean, ns: string | null): Promise<Hit[]> {
    const base = [
        'search=' + encodeURIComponent(query),
        'first=20',
        'page=' + page,
        ...(ns ? ['namespace=' + ns] : []),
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
                const nsOther = ns === 'people' || ns === 'tags' || ns === 'extensions'
                return nodes
                    .filter((n) => n && (n.fullPath || n.username || n.name))
                    .map((n) => ({
                        id: String(n.fullPath ?? n.username ?? n.name),
                        kind: nsOther || !n.fullPath ? ('other' as const) : hitKind(String(n.fullPath)),
                        name: String(n.name ?? n.username ?? n.fullPath),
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
// สร้างการ์ดจากข้อมูลดิบ: เก็บข้อมูลเต็มตามต้นฉบับ ถ้าเปิด "ย่อ" จะย่อเฉพาะใบที่ยาวเกินเกณฑ์ (ดู FULL_LIMIT_CHARS)
async function makeCard(raw: RawCard, opts: ImportOpts) {
    const built = await buildSmartCard(raw, opts.thai, opts.compact)
    const card = buildBlankCharacterCard(built.name, {
        description: built.description,
        personality: built.personality,
        scenario: built.scenario,
        first_mes: built.first_mes,
        mes_example: built.mes_example ?? '',
    })
    card.data.tags = built.tags
    card.data.system_prompt = built.system_prompt ?? ''
    card.data.post_history_instructions = built.post_history_instructions ?? ''
    card.data.alternate_greetings = built.alternate_greetings ?? []
    return { card, translateFailed: opts.thai && !built.translated }
}

async function createSplitCards(parts: RawCard[], opts: ImportOpts, imageUri?: string): Promise<void> {
    let created = 0
    let translateFailed = false
    for (const part of parts) {
        const made = await makeCard(part, opts)
        if (made.translateFailed) translateFailed = true
        const id = await Characters.actions.createCard(made.card, { imageUri })
        if (id === undefined) throw new Error('สร้างการ์ด ' + part.name + ' ไม่สำเร็จ (สร้างได้ ' + created + '/' + parts.length + ' ใบ)')
        created++
    }
    if (translateFailed) Logger.warnToast('แปลไทยไม่สำเร็จบางใบ ใช้ข้อความต้นฉบับแทน')
    Logger.infoToast('แยกเป็น ' + created + ' การ์ด: ' + parts.map((p) => p.name).join(', '))
}

// imageIsCard=true: imageUri คือไฟล์ PNG ของการ์ดเอง (มีข้อมูลฝังอยู่) / false: เป็นแค่รูปโปรไฟล์ (เช่น รูปที่โหลดแยกตอนดึงเป็น .json)
async function createFromJson(json: unknown, opts: ImportOpts, imageUri?: string, imageIsCard = true): Promise<void> {
    // การ์ดที่มีหลายตัวละครในใบเดียว: แยกเป็นการ์ดละตัวก่อน (แบ่งไม่ได้ -> ตกไปนำเข้าเป็นใบเดียวตามเดิม)
    const parts = splitMultiCard(json)
    if (parts.length >= 2) return createSplitCards(parts, opts, imageUri)
    if (opts.compact || opts.thai) {
        const raw = normalizeCard(json)
        if (raw) {
            const made = await makeCard(raw, opts)
            if (made.translateFailed) Logger.warnToast('แปลไทยไม่สำเร็จ ใช้ข้อความต้นฉบับแทน')
            const id = await Characters.actions.createCard(made.card, { imageUri })
            if (id === undefined) throw new Error('สร้างการ์ดไม่สำเร็จ')
            return
        }
    }
    if (imageUri && imageIsCard) {
        const result = await Characters.actions.importCardImage(imageUri)
        if (!result.success) throw result.error
        return
    }
    const parsed = characterCardV2Schema.safeParse(json)
    if (!parsed.success) throw new Error('รูปแบบการ์ดไม่รองรับ (ต้องเป็นการ์ด V2)')
    const id = await Characters.actions.createCard(parsed.data, { imageUri })
    if (id === undefined) throw new Error('สร้างการ์ดไม่สำเร็จ')
}

// รับไบต์ของการ์ด (PNG ที่ฝังข้อมูลการ์ด หรือ JSON) แล้วสร้างการ์ดในเครื่อง
async function importBytes(bytes: Uint8Array, opts: ImportOpts, avatarUri?: string): Promise<void> {
    if (bytes.length > 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e) {
        const path = FileUtils.getCacheDir('whif_import_' + Date.now() + '.png')
        const b64 = toBase64(bytes)
        await writeBase64File(path, b64)
        const [chunk] = extractPngTextChunk(b64, { keywords: CARD_KEYWORDS })
        let json: unknown
        let parseError = false
        try {
            if (chunk) json = JSON.parse(chunk.data)
        } catch {
            parseError = true
        }
        if (!opts.compact && !opts.thai) {
            // นำเข้าแบบเดิม ยกเว้นการ์ดหลายตัวละครที่ต้องแยกเป็นหลายใบ
            if (json && splitMultiCard(json).length >= 2) {
                await createFromJson(json, opts, path)
                return
            }
            const result = await Characters.actions.importCardImage(path)
            if (!result.success) throw result.error
            return
        }
        if (!chunk) throw new Error('ไม่พบข้อมูลการ์ดในรูป PNG')
        if (parseError) throw new Error('ข้อมูลการ์ดในรูปอ่านไม่ได้')
        await createFromJson(json, opts, path)
        return
    }
    let data: unknown
    try {
        data = JSON.parse(utf8Decode(bytes))
    } catch {
        throw new Error('ไฟล์ที่ได้ไม่ใช่การ์ดตัวละคร (ไม่ใช่ PNG หรือ JSON)')
    }
    await createFromJson(data, opts, avatarUri, false)
}

// ดึงข้อมูลการ์ดเป็น .json (card_spec_v2) จาก API ของ Chub โดยตรง ไม่ต้องอ่านจากหน้าเว็บ
async function fetchChubJson(fullPath: string): Promise<any> {
    const res = await fetch('https://api.chub.ai/api/characters/download', {
        method: 'POST',
        headers: { ...BROWSER_HEADERS, 'Content-Type': 'application/json' },
        body: JSON.stringify({ format: 'card_spec_v2', fullPath, version: 'main' }),
    })
    if (!res.ok) throw new Error(await describeFailure('https://api.chub.ai', res))
    let json: any
    try {
        json = JSON.parse(utf8Decode(new Uint8Array(await res.arrayBuffer())))
    } catch {
        throw new Error('api.chub.ai ตอบกลับมาไม่ใช่ JSON')
    }
    const d = json?.data && typeof json.data === 'object' ? json.data : json
    if (!d || typeof d.name !== 'string' || !d.name.trim()) throw new Error('JSON ที่ได้ไม่ใช่การ์ดตัวละคร')
    return json
}

// รูปโปรไฟล์ (JSON ไม่มีรูป) ดึงไม่ได้ก็ข้าม ไม่ทำให้การนำเข้าล้ม
async function fetchChubAvatar(fullPath: string): Promise<string | undefined> {
    try {
        const res = await fetch('https://avatars.charhub.io/avatars/' + fullPath + '/avatar.webp', {
            headers: BROWSER_HEADERS,
        })
        if (!res.ok) return undefined
        const bytes = new Uint8Array(await res.arrayBuffer())
        if (bytes.length < 100) return undefined
        const path = FileUtils.getCacheDir('whif_avatar_' + Date.now() + '.webp')
        await writeBase64File(path, toBase64(bytes))
        return path
    } catch {
        return undefined
    }
}

async function importChub(fullPath: string, opts: ImportOpts): Promise<void> {
    const errors: string[] = []
    // 1) ทางหลัก: โหลดเป็น .json แล้วค่อยสร้างการ์ด (แยกขั้นดึงกับขั้นสร้าง เพื่อไม่ให้สร้างซ้ำถ้าขั้นสร้างพลาดกลางทาง)
    let cardJson: any
    try {
        cardJson = await fetchChubJson(fullPath)
    } catch (e) {
        errors.push(String(e instanceof Error ? e.message : e))
    }
    if (cardJson) {
        const avatar = await fetchChubAvatar(fullPath)
        await createFromJson(cardJson, opts, avatar, false)
        return
    }
    // 2) สำรอง: ไฟล์ PNG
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
    const [tab, setTab] = useState<TabKey>('characters')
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
        async (nextPage: number, replace: boolean, q: string, s: SortKey, n: boolean, t: TabKey) => {
            setLoading(true)
            setError('')
            try {
                const ns = TABS.find((x) => x.key === t)?.ns ?? 'characters'
                const found = await chubSearch(q.trim(), nextPage, s, n, ns)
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
            run(1, true, '', 'download_count', true, 'characters')
        }
    }, [visible, run])

    const search = (s: SortKey = sort, n: boolean = nsfw, t: TabKey = tab) => run(1, true, query, s, n, t)

    const doImport = async (hit: Hit) => {
        if (busyId) return
        if (hit.kind !== 'character') {
            Logger.errorToast('นำเข้าประเภทนี้ยังไม่รองรับ ตอนนี้นำเข้าได้เฉพาะตัวละคร')
            return
        }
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

                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 14, paddingTop: 10 }}>
                    {TABS.map((t) => (
                        <Pressable
                            key={t.key}
                            onPress={() => {
                                setTab(t.key)
                                search(sort, nsfw, t.key)
                            }}
                            style={chip(tab === t.key)}>
                            <Text style={{ color: '#f1f5f9', fontSize: 13, fontWeight: tab === t.key ? '800' : '500' }}>{t.label}</Text>
                        </Pressable>
                    ))}
                </ScrollView>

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
                                onPress={() => run(page + 1, false, query, sort, nsfw, tab)}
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
                                        {item.kind !== 'character' ? '[' + KIND_LABEL[item.kind] + '] ' : ''}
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
