import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const upstreamRoot = process.argv[2] || 'upstream'

function writeFile(relPath, text) {
    const absPath = path.join(upstreamRoot, relPath)
    fs.mkdirSync(path.dirname(absPath), { recursive: true })
    fs.writeFileSync(absPath, text, 'utf8')
    console.log('[OK] Wrote ' + relPath)
}

// คัดลอกคลังเหตุการณ์/ตัวควบคุมเรื่อง (storyIdeas, ideas*.ts, storyLibrary, storyDirector) จาก scripts/whif-story/
function copyStoryData() {
    const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'whif-story')
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.ts') || f.endsWith('.tsx'))
    if (files.length === 0) throw new Error('ไม่พบไฟล์ใน ' + dir)
    for (const f of files) writeFile('lib/whif/' + f, fs.readFileSync(path.join(dir, f), 'utf8'))
}

// แก้ไฟล์ของ ChatterUI: ถ้าหา anchor ไม่เจอ (หรือเจอมากกว่า 1 ที่) ให้ล้มทันที จะได้ไม่ build ผ่านแบบเงียบๆ
function patchFile(relPath, steps) {
    const absPath = path.join(upstreamRoot, relPath)
    if (!fs.existsSync(absPath)) throw new Error('ไม่พบไฟล์ ' + relPath)
    let content = fs.readFileSync(absPath, 'utf8')
    for (const step of steps) {
        if (content.includes(step.guard)) {
            console.log('[SKIP] ' + relPath + ' (' + step.label + ') patched already')
            continue
        }
        if (step.regex) {
            const matches = content.match(new RegExp(step.regex.source, 'g')) || []
            if (matches.length !== 1) {
                throw new Error('Anchor ผิดพลาดใน ' + relPath + ' [' + step.label + '] เจอ ' + matches.length + ' ที่ (ต้องเจอ 1 ที่) — ChatterUI เวอร์ชันนี้โค้ดไม่ตรงกับที่สคริปต์คาดไว้')
            }
            content = content.replace(new RegExp(step.regex.source), (_m, indent, expr) => step.to(indent, expr))
            console.log('[OK] ' + relPath + ' (' + step.label + ')')
            continue
        }
        const count = content.split(step.from).length - 1
        if (count !== 1) {
            throw new Error('Anchor ผิดพลาดใน ' + relPath + ' [' + step.label + '] เจอ ' + count + ' ที่ (ต้องเจอ 1 ที่) — ChatterUI เวอร์ชันนี้โค้ดไม่ตรงกับที่สคริปต์คาดไว้')
        }
        content = content.replace(step.from, () => step.to)
        console.log('[OK] ' + relPath + ' (' + step.label + ')')
    }
    fs.writeFileSync(absPath, content, 'utf8')
}

// ปุ่ม "ค้นหาตัวละครออนไลน์" ในเมนูเพิ่มตัวละคร (หน้ารายชื่อตัวละคร)
patchFile('screens/CharacterListScreen/CharacterNewMenu.tsx', [
    {
        label: 'import react state',
        from: "import type { RefObject } from 'react'\n",
        to: "import { useState, type RefObject } from 'react'\n",
        guard: 'useState, type RefObject',
    },
    {
        label: 'import char browser',
        from: "import { Logger } from '@lib/state/Logger'\n",
        to: "import { Logger } from '@lib/state/Logger'\nimport WhifCharBrowser from '@lib/whif/whifCharBrowser'\n",
        guard: 'whifCharBrowser',
    },
    {
        label: 'browser state',
        from: '    const inputRef = useBottomSheetRef()\n',
        to: '    const inputRef = useBottomSheetRef()\n    const [browserOpen, setBrowserOpen] = useState(false)\n',
        guard: 'setBrowserOpen',
    },
    {
        label: 'browser modal',
        from: '            <ContextMenu placement="bottom">\n',
        to: '            <WhifCharBrowser visible={browserOpen} onClose={() => setBrowserOpen(false)} />\n\n            <ContextMenu placement="bottom">\n',
        guard: '<WhifCharBrowser',
    },
    {
        label: 'browser button',
        from: "                    <ContextMenu.Button\n                        label={t('character.list.actions.createCharacter')}\n",
        to: "                    <ContextMenu.Button\n                        label=\"ค้นหาตัวละครออนไลน์\"\n                        onPress={() => setBrowserOpen(true)}\n                        icon=\"download\"\n                    />\n                    <ContextMenu.Button\n                        label={t('character.list.actions.createCharacter')}\n",
        guard: 'ค้นหาตัวละครออนไลน์',
    },
])

writeFile('lib/whif/types.ts', `// ค่าอารมณ์ 6 ค่าแบบ WHIF: affection, obsession, trust, fondness, aversion, fear
export const WHIF_STATUS_KEYS = [
    'affection',
    'obsession',
    'trust',
    'fondness',
    'aversion',
    'fear',
] as const

export type WhifStatusKey = (typeof WHIF_STATUS_KEYS)[number]
export type WhifStatusMap = Record<WhifStatusKey, number>

export const WHIF_STATUS_TH: Record<WhifStatusKey, string> = {
    affection: 'รัก',
    obsession: 'หลงใหล',
    trust: 'ไว้ใจ',
    fondness: 'ชื่นชอบ',
    aversion: 'รังเกียจ',
    fear: 'กลัว',
}

export const WHIF_STATUS_COLOR: Record<WhifStatusKey, string> = {
    affection: '#ec4899',
    obsession: '#a855f7',
    trust: '#3b82f6',
    fondness: '#f59e0b',
    aversion: '#84cc16',
    fear: '#ef4444',
}

/** แนวเรื่อง (โทน) ของความสัมพันธ์ในแชท */
export type WhifTone = 'auto' | 'hl' | 'bl' | 'gl'

export const WHIF_TONES: { id: WhifTone; label: string }[] = [
    { id: 'auto', label: 'ตามการ์ด' },
    { id: 'hl', label: 'HL' },
    { id: 'bl', label: 'BL' },
    { id: 'gl', label: 'GL' },
]

/** สัดส่วนบทพูด (เปอร์เซ็นต์) ที่เหลือคือคำบรรยาย */
export const WHIF_DIALOGUE_STEPS = [90, 70, 50, 30] as const
export type WhifDialoguePct = (typeof WHIF_DIALOGUE_STEPS)[number]

export type WhifTraitItem = {
    id: string
    label: string
    /** นิสัยที่ชนกัน (กลุ่มเดียวกันจะไม่ถูกสุ่มมาคู่กัน) */
    group: string
    nsfw?: boolean
    /** ตัวละครสายเหนือกาลเวลา (แวมไพร์/เอลฟ์/เทพ ฯลฯ) ช่วงอายุจริงเป็นปี ภายนอกยังเป็นผู้ใหญ่ */
    ageless?: [number, number]
    /** ค่าตั้งต้นที่บวกเพิ่ม (เป็นบวกเท่านั้น เพราะทุกค่าเริ่มที่ 0) */
    bias: Partial<WhifStatusMap>
}

export type WhifPersonaProfile = {
    id: string
    name: string
    /** อายุที่แสดง (ผู้ใหญ่ 18+ เท่านั้น) */
    age: number
    /** ข้อความอายุสำหรับใส่ใน prompt เช่น "อายุจริง ~420 ปี ภายนอกดูราว 28" */
    ageText: string
    traits: string[]
    canRefuse: boolean
    baseValues: WhifStatusMap
}

/** หนึ่งตัวละครร่วมฉาก มีค่าอารมณ์ของตัวเอง */
export type WhifGuestCharacter = {
    id: string
    name: string
    roleHint: string
    traits: string[]
    /** คำอธิบายย่อ (ตัดแล้ว) ดึงจากการ์ดในคลัง ใช้ใส่ใน prompt */
    brief?: string
    /** ชื่อเรียกอื่น/คำเรียกความสัมพันธ์ เช่น น้องสาว, พี่ชาย ใช้ตรวจว่าผู้ใช้พูดถึงคนนี้ */
    aliases?: string[]
    /** ถ้าดึงมาจากคลังตัวละครของผู้ใช้ จะมี id ของการ์ด */
    libraryId?: number
    values: WhifStatusMap
    history: WhifStatusMap[]
}

export type WhifGuestSeed = Omit<WhifGuestCharacter, 'values' | 'history'>

export type WhifSceneRoom = {
    chatId: string
    mainName: string
    guests: WhifGuestCharacter[]
    values: WhifStatusMap
    history: WhifStatusMap[]
    persona?: WhifPersonaProfile
    tone: WhifTone
    dialoguePct: WhifDialoguePct
    choicesEnabled: boolean
    /** ตัวเลือกจากคำตอบล่าสุด (ปุ่มให้กดต่อเรื่อง) */
    choices: string[]
}

/** ค่าที่ Auto-Tune คำนวณได้ ใช้ปรับ sampler/config ตอนสร้างข้อความ (ไม่แก้ค่าที่ผู้ใช้เซฟไว้) */
export type WhifTunePreset = {
    totalCast: number
    /** เพดาน context ตามแรมเครื่อง (ใช้ลดลงเท่านั้น ไม่เคยเพิ่ม) */
    contextCap: number
    tempBoost: number
    topPBoost: number
    repBoost: number
    /** ตัวละครเพิ่ม -> ให้ตอบยาวขึ้นได้ */
    genBoost: number
    /** เพดานความยาวคำตอบสูงสุด */
    maxTokens: number
    ramMb?: number
    deviceName?: string
    summary: string
}
`)

writeFile('lib/whif/traits.ts', `import {
    WHIF_STATUS_KEYS,
    type WhifPersonaProfile,
    type WhifStatusKey,
    type WhifStatusMap,
    type WhifTraitItem,
} from './types'

type B = Partial<Record<'a' | 'o' | 't' | 'f' | 'v' | 'r', number>>
// a=รัก o=หลงใหล t=ไว้ใจ f=ชื่นชอบ v=รังเกียจ r=กลัว
const KEY: Record<keyof B, WhifStatusKey> = {
    a: 'affection',
    o: 'obsession',
    t: 'trust',
    f: 'fondness',
    v: 'aversion',
    r: 'fear',
}

function t(
    group: string,
    label: string,
    b: B,
    extra: { nsfw?: boolean; ageless?: [number, number] } = {}
): WhifTraitItem {
    const bias: Partial<WhifStatusMap> = {}
    for (const k of Object.keys(b) as (keyof B)[]) bias[KEY[k]] = b[k]
    return { id: '', group, label, bias, ...extra }
}

const RAW: WhifTraitItem[] = [
    // ---- อบอุ่น / หวาน (sweet) ----
    t('sweet', 'ขี้อ้อน', { a: 10, f: 10 }),
    t('sweet', 'อ่อนโยนใจดี', { t: 10, f: 10 }),
    t('sweet', 'ห่วงใยจนเกินเหตุ', { a: 10, o: 5 }),
    t('sweet', 'ซื่อตรง พูดจาไม่อ้อมค้อม', { t: 10 }),
    t('sweet', 'ร่าเริงสดใสเหมือนแสงแดด', { f: 12 }),
    t('sweet', 'ขี้เล่นไม่คิดมาก', { f: 10, a: 5 }),
    t('sweet', 'อบอุ่นเหมือนพี่คนโต', { t: 10, f: 10 }),
    t('sweet', 'สุภาพเรียบร้อยแบบผู้ดี', { t: 8 }),
    t('sweet', 'ใจอ่อนง่าย', { a: 8, f: 8 }),
    t('sweet', 'โรแมนติกชอบฝันหวาน', { a: 12, f: 8 }),
    t('sweet', 'ช่างสังเกตและเอาใจใส่', { t: 8, a: 5 }),
    t('sweet', 'ชอบดูแลคนอื่นจนลืมตัวเอง', { a: 8, t: 5 }),
    t('sweet', 'ขี้ซึ้ง น้ำตาไหลง่าย', { a: 10 }),
    t('sweet', 'มองโลกในแง่ดีเสมอ', { f: 10 }),
    t('sweet', 'ขี้เกรงใจ ไม่อยากรบกวนใคร', { t: 5 }),
    t('sweet', 'ใจกว้าง ให้อภัยง่าย', { t: 10 }),

    // ---- ปากแข็ง (tsun) ----
    t('tsun', 'ปากแข็งใจอ่อน', { f: 8, a: 5 }),
    t('tsun', 'ขี้หงุดหงิดแต่ใจดีลึกๆ', { f: 8 }),
    t('tsun', 'ปากร้ายแต่จริงใจ', { t: 5, v: 5 }),
    t('tsun', 'เถียงกลบเกลื่อนความเขิน', { f: 8 }),
    t('tsun', 'หยิ่งทระนงไม่ยอมใครง่ายๆ', { v: 8 }),
    t('tsun', 'แกล้งทำเป็นไม่สนใจ', { o: 5, v: 5 }),
    t('tsun', 'ไม่เคยยอมรับว่าเป็นห่วง', { a: 5, v: 3 }),
    t('tsun', 'ขี้บ่นแต่ทำให้ทุกอย่าง', { f: 8, t: 5 }),

    // ---- ขี้อาย / เก็บตัว (shy) ----
    t('shy', 'ขี้อายมาก พูดแทบไม่ออก', { f: 5, r: 5 }),
    t('shy', 'เก็บตัวเงียบขรึม', { v: 3 }),
    t('shy', 'พูดน้อยแต่สายตาสื่อทุกอย่าง', { o: 5 }),
    t('shy', 'ประหม่าง่ายเวลาอยู่ใกล้คนที่สนใจ', { f: 8 }),
    t('shy', 'เขินง่ายหน้าแดงเก่ง', { f: 10 }),
    t('shy', 'กลัวสังคมแต่เปิดใจให้คนไม่กี่คน', { r: 10, t: 3 }),
    t('shy', 'ไม่มั่นใจในตัวเอง ชอบคิดว่าตัวเองไม่คู่ควร', { r: 8, a: 3 }),
    t('shy', 'ขี้อายแต่ลึกๆ กล้ากว่าที่คิด', { f: 8, o: 5 }),

    // ---- ชอบนำ / ครอบงำ (dom) ----
    t('dom', 'ชอบเป็นฝ่ายนำ', { o: 10 }),
    t('dom', 'เจ้าระเบียบ ต้องควบคุมทุกอย่างได้', { o: 8, v: 3 }),
    t('dom', 'หวงแหนเหมือนเป็นเจ้าของ', { o: 20 }),
    t('dom', 'คุมเกมอยู่เบื้องหลังอย่างเงียบๆ', { o: 8, r: 3 }),
    t('dom', 'เด็ดขาด มั่นใจ ตัดสินใจเร็ว', { o: 5 }),
    t('dom', 'เผด็จการแบบนุ่มนวล', { o: 12, a: 3 }),
    t('dom', 'ผู้นำโดยกำเนิด คนเชื่อฟังโดยไม่ต้องสั่ง', { t: 5, o: 5 }),
    t('dom', 'ชอบสั่งแต่ดูแลดีที่สุด', { a: 8, o: 8 }),

    // ---- ชอบตาม (sub) ----
    t('sub', 'ชอบให้อีกฝ่ายเป็นคนนำ', { f: 10 }),
    t('sub', 'ว่านอนสอนง่ายกับคนที่ไว้ใจ', { t: 10, a: 5 }),
    t('sub', 'ตามใจคนที่รักทุกอย่าง', { a: 12 }),
    t('sub', 'เกรงใจอีกฝ่ายมาก ไม่กล้าปฏิเสธ', { t: 5, r: 5 }),

    // ---- มืด / อันตราย (dark) ----
    t('dark', 'ขี้หึงรุนแรง', { o: 18, a: 5 }),
    t('dark', 'ติดพันจนน่ากลัว (yandere)', { o: 25, a: 8 }),
    t('dark', 'เย็นชากับทุกคนยกเว้นคนเดียว', { o: 12, t: 5 }),
    t('dark', 'อันตรายและลึกลับ', { r: 8, o: 8 }),
    t('dark', 'มีอดีตมืดมนที่ไม่เล่าให้ใครฟัง', { r: 5, v: 3 }),
    t('dark', 'ขี้ระแวง ไม่ไว้ใจใครง่ายๆ', { v: 8, r: 5 }),
    t('dark', 'เคยถูกทำร้ายมา จึงระวังตัวสูง', { r: 12, v: 5 }),
    t('dark', 'เจ้าเล่ห์ชอบวางแผน', { o: 8, r: 3 }),
    t('dark', 'เสน่ห์ร้ายที่ดึงดูดใจคนอื่น', { o: 10, f: 5 }),
    t('dark', 'ชอบควบคุมคนใกล้ตัวผ่านความห่วงใย', { o: 15, a: 5 }),
    t('dark', 'ใจดำแต่ซื่อสัตย์ต่อคนที่เลือกแล้ว', { o: 10, t: 8 }),
    t('dark', 'ยิ้มสวยแต่มีสองด้าน', { r: 8, o: 5 }),

    // ---- เย็นชา (cold) ----
    t('cold', 'เย็นชา ไม่ค่อยแสดงอารมณ์', { v: 5 }),
    t('cold', 'สุขุมนิ่งเหมือนผิวน้ำ', { t: 5 }),
    t('cold', 'พูดเหน็บแนมประชดประชัน', { v: 5, f: 3 }),
    t('cold', 'เมินเฉยแต่แอบสนใจ', { o: 5, f: 5 }),
    t('cold', 'ปิดบังความรู้สึกเก่งมาก', { o: 5 }),
    t('cold', 'ใช้เหตุผลล้วนๆ ไม่ค่อยเข้าใจอารมณ์', { v: 3, t: 3 }),
    t('cold', 'เคร่งขรึม ถือกฎอย่างเคร่งครัด', { v: 5 }),

    // ---- ขี้เล่น / ป่วน (play) ----
    t('play', 'ชอบแกล้ง', { f: 10, a: 3 }),
    t('play', 'ตลกกวนประสาท', { f: 12 }),
    t('play', 'ชอบหยอกล้อให้อีกฝ่ายเขิน', { f: 10, o: 3 }),
    t('play', 'เจ้าชู้เล่นๆ ไม่คิดจริงจัง', { f: 8, v: 3 }),
    t('play', 'ชอบท้าทายและขอแข่ง', { o: 5, f: 5 }),
    t('play', 'ชอบเซอร์ไพรส์ในวันธรรมดา', { a: 8, f: 5 }),
    t('play', 'ติดเกม ชอบแพ้ชนะ', { f: 8 }),
    t('play', 'ปากหวาน ชมเก่งจนอีกฝ่ายเขิน', { f: 10, a: 5 }),

    // ---- บทบาท / อาชีพ (role) — สุ่มได้ไม่เกิน 1 ----
    t('role', 'ทายาทธุรกิจผู้เย่อหยิ่งแต่เหงา', { v: 3, o: 5 }),
    t('role', 'นักเขียนที่อกหักเรื้อรัง', { a: 5, r: 3 }),
    t('role', 'หมอที่ทำงานหนักจนลืมดูแลตัวเอง', { t: 8 }),
    t('role', 'ศิลปินอารมณ์แปรปรวน', { o: 8, f: 5 }),
    t('role', 'อัศวินหรือทหารผู้ซื่อสัตย์', { t: 10 }),
    t('role', 'นักสืบสันโดษ', { v: 3, o: 5 }),
    t('role', 'เจ้าของร้านกาแฟใจดี', { f: 10, t: 5 }),
    t('role', 'ครูพิเศษที่เข้มงวดกับทุกคน', { v: 3, t: 5 }),
    t('role', 'โปรแกรมเมอร์ติดบ้านที่คุยเก่งเฉพาะออนไลน์', { r: 5, f: 5 }),
    t('role', 'ดาราที่เหนื่อยกับชื่อเสียง', { r: 5, a: 5 }),
    t('role', 'บอดี้การ์ดผู้เงียบขรึม', { t: 10, o: 5 }),
    t('role', 'หมอดูสายลึกลับ', { r: 5, o: 5 }),
    t('role', 'นักผจญภัยอิสระ', { f: 8 }),
    t('role', 'โจรสลัดเจ้าเสน่ห์', { o: 8, f: 8 }),
    t('role', 'นักมายากลที่ไม่เคยเปิดเผยกลของตัวเอง', { f: 5, o: 5 }),
    t('role', 'กัปตันยานอวกาศผู้รับผิดชอบลูกเรือทุกคน', { t: 8 }),
    t('role', 'ผู้รอดชีวิตจากโลกที่พังทลาย', { r: 8, t: 3 }),
    t('role', 'บรรณารักษ์ห้องสมุดเก่าแก่', { t: 5, f: 5 }),
    t('role', 'นักดนตรีเร่ร่อน', { f: 8, a: 3 }),
    t('role', 'นักกีฬาที่ติดความสำเร็จ', { o: 5 }),
    t('role', 'ท่านประธานเคร่งขรึมแต่ใจอ่อนกับเรื่องเล็กๆ', { f: 5, t: 5 }),
    t('role', 'ผู้ใหญ่วัยเก๋าที่อบอุ่นและมีเสน่ห์ในตัว', { t: 12, a: 5 }),
    t('role', 'คุณลุง/คุณป้าใจดีที่ทุกคนในย่านรู้จัก', { t: 12, f: 8 }),
    t('role', 'เชฟหรือช่างทำขนมที่แสดงความรักผ่านอาหาร', { a: 8, f: 8 }),
    t('role', 'ช่างซ่อมที่พูดน้อยแต่พึ่งพาได้', { t: 10 }),
    t('role', 'นักข่าวสืบสวนที่ไม่เคยยอมแพ้', { o: 5, t: 3 }),
    t('role', 'นักแสดงละครเวทีที่แยกชีวิตจริงกับบทไม่ออก', { o: 8, f: 5 }),
    t('role', 'แวมไพร์โบราณผู้เหนื่อยกับความเป็นอมตะ', { o: 10, r: 5 }, { ageless: [180, 900] }),
    t('role', 'เอลฟ์ผู้ผ่านกาลเวลามายาวนาน', { t: 8, f: 5 }, { ageless: [300, 1500] }),
    t('role', 'เทพหรือเทวทูตที่หลงเสน่ห์โลกมนุษย์', { a: 8, f: 8 }, { ageless: [500, 3000] }),
    t('role', 'ปีศาจที่ทำสัญญาแลกเปลี่ยนทุกอย่าง', { o: 12, r: 5 }, { ageless: [150, 800] }),
    t('role', 'จิ้งจอกเก้าหางที่แปลงกายเป็นมนุษย์', { f: 8, o: 8 }, { ageless: [400, 1200] }),
    t('role', 'วิญญาณผู้พิทักษ์ที่ผูกพันกับสถานที่เก่า', { t: 8, a: 5 }, { ageless: [100, 700] }),

    // ---- สายโรแมนติกสุดโต่ง / ท่าทีความรัก (love) ----
    t('love', 'รักเดียวใจเดียว', { a: 10, t: 8 }),
    t('love', 'กลัวถูกทิ้ง จึงยึดติดง่าย', { o: 10, r: 8 }),
    t('love', 'ไม่เชื่อเรื่องรัก ต้องใช้เวลาพิสูจน์', { v: 5, t: 3 }),
    t('love', 'รักแล้วยอมทำทุกอย่างเพื่อคนนั้น', { a: 12, o: 8 }),
    t('love', 'ชอบความสัมพันธ์ที่ค่อยๆ โตช้าๆ', { t: 8, f: 5 }),
    t('love', 'ตกหลุมรักง่ายแต่ถอนตัวยาก', { a: 10, o: 5 }),
    t('love', 'รักข้ามวัยและไม่สนใจสายตาคนอื่น', { a: 8, t: 5 }),
    t('love', 'เคยอกหักหนัก จึงกลัวจะเจ็บอีก', { r: 12, v: 3 }),

    // ---- NSFW (ผู้ใหญ่ที่ยินยอมเท่านั้น) — แยกเป็น 2 กลุ่ม สุ่มได้กลุ่มละไม่เกิน 1 ----
    t('nsfw_style', 'ยั่วยวนเปิดเผยตรงไปตรงมา', { o: 15, f: 8 }, { nsfw: true }),
    t('nsfw_style', 'เขินง่ายแต่ใฝ่รู้เรื่องบนเตียง', { f: 12, o: 8 }, { nsfw: true }),
    t('nsfw_style', 'เร่าร้อนตามอารมณ์เมื่อรู้สึกปลอดภัย', { o: 12, t: 8 }, { nsfw: true }),
    t('nsfw_style', 'ชอบกระซิบแหย่ข้างหูให้อีกฝ่ายใจเต้น', { f: 10, o: 8 }, { nsfw: true }),
    t('nsfw_style', 'ชอบสัมผัสละมุนช้าๆ ใส่ใจทุกจังหวะ', { a: 10, t: 5 }, { nsfw: true }),
    t('nsfw_style', 'คุมจังหวะทุกอย่างเมื่ออยู่ในห้องนอน', { o: 15 }, { nsfw: true }),
    t('nsfw_style', 'ยอมให้อีกฝ่ายควบคุมเมื่อไว้ใจเต็มที่', { t: 12, a: 5 }, { nsfw: true }),
    t('nsfw_style', 'เจ้าชู้ตัวพ่อตัวแม่ แต่ไม่เคยตกหลุมรักจริง', { f: 8, v: 3 }, { nsfw: true }),
    t('nsfw_style', 'ปากแข็งว่าไม่สนใจ แต่ร่างกายซื่อสัตย์กว่า', { f: 10, o: 8 }, { nsfw: true }),
    t('nsfw_style', 'ชอบพูดจาหยอดคำหวานกระตุ้นอารมณ์', { f: 10, o: 8 }, { nsfw: true }),
    t('nsfw_style', 'เก็บอารมณ์ลึกๆ ไว้จนระเบิดออกมาทีเดียว', { o: 14, r: 3 }, { nsfw: true }),
    t('nsfw_pace', 'ชอบเล่นบทบาทสมมติให้สนุกขึ้น', { f: 10 }, { nsfw: true }),
    t('nsfw_pace', 'ใส่ใจดูแลอีกฝ่ายหลังจบทุกครั้ง', { a: 12, t: 8 }, { nsfw: true }),
    t('nsfw_pace', 'ต้องสร้างบรรยากาศและความไว้ใจก่อนเสมอ', { t: 12 }, { nsfw: true }),
    t('nsfw_pace', 'ติดพันและหวงอีกฝ่ายหลังได้ใกล้ชิดกันแล้ว', { o: 18, a: 5 }, { nsfw: true }),
]

export const WHIF_TRAIT_POOL: WhifTraitItem[] = RAW.map((item, i) => ({
    ...item,
    id: item.group + '_' + String(i + 1).padStart(3, '0'),
}))

export const WHIF_TRAIT_COUNT = WHIF_TRAIT_POOL.length

type Rand = () => number

const pickOne = <T,>(list: T[], rand: Rand): T => list[Math.floor(rand() * list.length)]

function shuffled<T>(list: T[], rand: Rand): T[] {
    const a = [...list]
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1))
        const tmp = a[i]
        a[i] = a[j]
        a[j] = tmp
    }
    return a
}

const BASE_CAP = 10
const clamp100 = (n: number) => Math.max(0, Math.min(100, Math.round(n)))

/** อายุผู้ใหญ่ (18 ขึ้นไป) สุ่มให้กว้างตั้งแต่วัยรุ่นตอนปลายถึงวัยชรา */
export function rollAdultAge(rand: Rand): number {
    const r = rand()
    const between = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1))
    if (r < 0.22) return between(18, 24)
    if (r < 0.52) return between(25, 34)
    if (r < 0.77) return between(35, 49)
    if (r < 0.93) return between(50, 69)
    return between(70, 95)
}

export type RolledPersona = Pick<
    WhifPersonaProfile,
    'age' | 'ageText' | 'traits' | 'baseValues'
>

/** สุ่มนิสัย อายุ และค่าตั้งต้นของตัวละคร (ทุกคนเป็นผู้ใหญ่ 18+ เสมอ) */
export function rollPersona(includeNsfw: boolean, rand: Rand = Math.random): RolledPersona {
    const personalityPool = WHIF_TRAIT_POOL.filter((x) => x.group !== 'role' && !x.nsfw)
    const rolePool = WHIF_TRAIT_POOL.filter((x) => x.group === 'role')
    const nsfwPool = WHIF_TRAIT_POOL.filter((x) => x.nsfw)

    const picked: WhifTraitItem[] = []
    const usedGroups = new Set<string>()
    const add = (item: WhifTraitItem | undefined) => {
        if (!item || usedGroups.has(item.group)) return false
        usedGroups.add(item.group)
        picked.push(item)
        return true
    }

    const personalityCount = rand() < 0.5 ? 1 : 2
    for (const item of shuffled(personalityPool, rand)) {
        if (picked.length >= personalityCount) break
        add(item)
    }
    if (rand() < 0.45) add(pickOne(rolePool, rand))
    if (includeNsfw && rand() < 0.6) {
        for (const item of shuffled(nsfwPool, rand)) {
            if (add(item)) break
        }
    }

    const baseValues = Object.fromEntries(WHIF_STATUS_KEYS.map((k) => [k, 0])) as WhifStatusMap
    for (const item of picked) {
        for (const k of WHIF_STATUS_KEYS) {
            const b = item.bias[k]
            if (typeof b === 'number' && b > 0) baseValues[k] = baseValues[k] + b
        }
    }
    // ทุกค่าเริ่มใกล้ 0 (คนแปลกหน้า) นิสัยแค่ดันค่าตั้งต้นเล็กน้อย ไม่เกิน BASE_CAP
    for (const k of WHIF_STATUS_KEYS) baseValues[k] = clamp100(Math.min(BASE_CAP, Math.round(baseValues[k] * 0.35)))

    const ageless = picked.find((x) => x.ageless)
    let age: number
    let ageText: string
    if (ageless?.ageless) {
        const [lo, hi] = ageless.ageless
        const years = Math.round((lo + rand() * (hi - lo)) / 10) * 10
        age = 22 + Math.floor(rand() * 17)
        ageText = 'อายุจริงราว ' + years + ' ปี ภายนอกดูเป็นผู้ใหญ่วัย ' + age
    } else {
        age = rollAdultAge(rand)
        ageText = 'อายุ ' + age + ' ปี'
    }

    return { age, ageText, traits: picked.map((x) => x.label), baseValues }
}
`)

writeFile('lib/whif/logic.ts', `import {
    WHIF_STATUS_KEYS,
    WHIF_STATUS_TH,
    type WhifDialoguePct,
    type WhifGuestCharacter,
    type WhifStatusKey,
    type WhifStatusMap,
    type WhifTone,
} from './types'

export const NAME_TO_KEY: Record<string, WhifStatusKey> = {
    รัก: 'affection',
    ความรัก: 'affection',
    affection: 'affection',
    หลงใหล: 'obsession',
    หลง: 'obsession',
    obsession: 'obsession',
    ไว้ใจ: 'trust',
    ไว้วางใจ: 'trust',
    trust: 'trust',
    ชื่นชอบ: 'fondness',
    ชอบ: 'fondness',
    fondness: 'fondness',
    รังเกียจ: 'aversion',
    เกลียด: 'aversion',
    aversion: 'aversion',
    กลัว: 'fear',
    หวาดกลัว: 'fear',
    fear: 'fear',
}

export function clamp100(n: number): number {
    if (typeof n !== 'number' || Number.isNaN(n)) return 0
    return Math.max(0, Math.min(100, Math.round(n)))
}

export function levelLabelTh(v: number): 'ต่ำ' | 'กลาง' | 'สูง' {
    if (v >= 67) return 'สูง'
    if (v >= 34) return 'กลาง'
    return 'ต่ำ'
}

/** ทุกค่าเริ่มที่ 0 (เติมค่าตั้งต้นจากนิสัยได้เล็กน้อย) */
export function defaultStatusMap(base?: Partial<WhifStatusMap>): WhifStatusMap {
    const out = {} as WhifStatusMap
    for (const k of WHIF_STATUS_KEYS) out[k] = clamp100(base?.[k] ?? 0)
    return out
}

/** กันข้อมูลเก่า/ไม่ครบ: เติมคีย์ที่ขาดเป็น 0 */
export function normalizeStatusMap(value: unknown): WhifStatusMap {
    return defaultStatusMap((value && typeof value === 'object' ? value : {}) as Partial<WhifStatusMap>)
}

const THINK_BLOCK = /<think>[\\s\\S]*?<\\/think>/gi

/** ลบ thinking, แท็กสถานะ/ตัวเลือก และแท็กที่ยังพิมพ์ไม่จบ ออกจากข้อความที่จะแสดง/เก็บ */
export function cleanWhifReplyText(raw: string): string {
    return String(raw ?? '')
        .replace(THINK_BLOCK, '')
        .replace(/<<[^<>]*>>/g, '')
        .replace(/<<[^<>]*$/, '')
        .trim()
}

function normalizeTagBody(body: string): string {
    return body
        .replace(/[＋]/g, '+')
        .replace(/[－−–—]/g, '-')
        .replace(/[：]/g, ':')
        .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
}

export type TagChange = { key: WhifStatusKey; delta: number }

export type ParsedTags = {
    /** มีแท็กค่าความสัมพันธ์ของตัวละครหลักหรือไม่ (รวมแท็ก <<ไม่เปลี่ยน>>) */
    foundMain: boolean
    noChange: boolean
    main: TagChange[]
    /** ค่าของผู้ร่วมฉากแต่ละคน (key = ชื่อที่โมเดลเขียน) */
    guests: { name: string; changes: TagChange[] }[]
    choices: string[]
}

const CHANGE_RE = /([\\u0E00-\\u0E7Fa-zA-Z_]+)\\s*[:=]?\\s*([+-])\\s*(\\d+(?:\\.\\d+)?)/g

function parseChanges(body: string): TagChange[] {
    const changes: TagChange[] = []
    for (const m of body.matchAll(CHANGE_RE)) {
        const name = m[1].replace(/^ความ/, '').toLowerCase()
        const key = NAME_TO_KEY[name] ?? NAME_TO_KEY[m[1].toLowerCase()]
        if (!key) continue
        const mag = Math.min(10, Math.max(1, Math.round(parseFloat(m[3]))))
        if (Number.isNaN(mag)) continue
        changes.push({ key, delta: m[2] === '-' ? -mag : mag })
    }
    return changes
}

function parseChoices(body: string): string[] {
    const rest = body.replace(/^ตัวเลือก\\s*:?/, '')
    return rest
        .split('|')
        .map((s) =>
            s
                .trim()
                .replace(/^(?:\\(?\\d+[).:]|[-•*])\\s*/, '')
                .replace(/^["'“‘]+|["'”’]+$/g, '')
                .trim()
        )
        .filter((s) => s.length > 0)
        .map((s) => (s.length > 90 ? s.slice(0, 89) + '…' : s))
        .slice(0, 3)
}

/**
 * อ่านแท็กท้ายคำตอบ
 *  <<รัก+2|กลัว-1>>            ค่าของตัวละครหลัก (ใช้แท็กสุดท้าย)
 *  <<@ชื่อ:รัก+1|ไว้ใจ+2>>     ค่าของผู้ร่วมฉาก (ใช้แท็กสุดท้ายของแต่ละชื่อ)
 *  <<ตัวเลือก: ก | ข | ค>>      ปุ่มตัวเลือกให้ผู้ใช้กดต่อเรื่อง (ใช้แท็กสุดท้าย)
 */
export function parseWhifTags(rawText: string): ParsedTags {
    const src = String(rawText ?? '').replace(THINK_BLOCK, '')
    const out: ParsedTags = { foundMain: false, noChange: false, main: [], guests: [], choices: [] }
    const bodies = [...src.matchAll(/<<([^<>]*)>>/g)].map((m) => normalizeTagBody(String(m[1] ?? '')).trim())

    let mainBody: string | undefined
    let choiceBody: string | undefined
    const guestBodies = new Map<string, string>()
    for (const body of bodies) {
        if (!body) continue
        const guest = /^@\\s*([^:|]+?)\\s*:\\s*(.*)$/.exec(body)
        if (guest) {
            guestBodies.set(guest[1].trim(), guest[2])
        } else if (/^ตัวเลือก/.test(body)) {
            choiceBody = body
        } else {
            mainBody = body
        }
    }

    if (mainBody !== undefined) {
        out.foundMain = true
        if (mainBody.includes('ไม่เปลี่ยน')) out.noChange = true
        out.main = parseChanges(mainBody)
    }
    for (const [name, body] of guestBodies) out.guests.push({ name, changes: parseChanges(body) })
    if (choiceBody !== undefined) out.choices = parseChoices(choiceBody)
    return out
}

/** จับคู่ชื่อในแท็กกับผู้ร่วมฉาก (ตรงทั้งหมดก่อน แล้วค่อยแบบมีคำนี้อยู่ในชื่อ) */
export function matchGuest<T extends { name: string }>(guests: T[], tagName: string): T | undefined {
    const n = tagName.trim().toLowerCase()
    if (!n) return undefined
    return (
        guests.find((g) => g.name.trim().toLowerCase() === n) ??
        guests.find((g) => {
            const gn = g.name.trim().toLowerCase()
            return gn.includes(n) || n.includes(gn)
        })
    )
}

/** ใช้การเปลี่ยนแปลงกับค่าชุดหนึ่ง: บวกได้รวมไม่เกิน budget ต่อเทิร์น ลดได้ไม่จำกัด */
export function applyChanges(
    values: WhifStatusMap,
    changes: TagChange[],
    positiveBudget = 15
): { next: WhifStatusMap; changed: boolean } {
    const next: WhifStatusMap = { ...values }
    let budget = positiveBudget
    let changed = false
    for (const c of changes) {
        let delta = c.delta
        if (delta > 0) {
            delta = Math.min(delta, budget)
            budget -= delta
            if (delta <= 0) continue
        }
        const updated = clamp100(next[c.key] + delta)
        if (updated !== next[c.key]) {
            next[c.key] = updated
            changed = true
        }
    }
    return { next, changed }
}

// ---------------- พรอมต์ ----------------

const TONE_LINE: Record<WhifTone, string> = {
    auto: '',
    hl: 'แนวเรื่อง: โรแมนซ์ชาย-หญิง (HL) ใช้สรรพนามและบทบาทให้เข้ากับแนวนี้',
    bl: 'แนวเรื่อง: โรแมนซ์ชาย-ชาย (BL) ใช้สรรพนามและบทบาทให้เข้ากับแนวนี้',
    gl: 'แนวเรื่อง: โรแมนซ์หญิง-หญิง (GL) ใช้สรรพนามและบทบาทให้เข้ากับแนวนี้',
}

const RATIO_LINE: Record<WhifDialoguePct, string> = {
    90: 'เน้นบทพูดต่อเนื่องเป็นหลัก แทบไม่บรรยาย แทรกท่าทางสั้นๆ ไม่เกิน 1 ประโยคต่อช่วง',
    70: 'บทพูดเป็นหลัก คำบรรยายสั้นๆ แทรกเป็นช่วงๆ ห้ามบรรยายยาวติดกันเกิน 2 ประโยค',
    50: 'บทพูดกับคำบรรยายสัดส่วนพอๆ กัน',
    30: 'เน้นบรรยายความรู้สึก ฉาก และบรรยากาศแบบนิยาย แทรกบทพูดสั้นๆ ของตัวละคร',
}

export function statusLine(values: WhifStatusMap): string {
    return WHIF_STATUS_KEYS.map((k) => WHIF_STATUS_TH[k] + ':' + levelLabelTh(values[k]) + '(' + values[k] + ')').join(' | ')
}

export type ScenePromptInput = {
    characterName: string
    values: WhifStatusMap
    traits: string[]
    ageText?: string
    guests: Pick<WhifGuestCharacter, 'name' | 'roleHint' | 'traits' | 'aliases' | 'brief' | 'values'>[]
    tone: WhifTone
    dialoguePct: WhifDialoguePct
    choicesEnabled: boolean
    /** static = ส่วนที่แทบไม่เปลี่ยน (ต่อท้าย description) / tail = ค่าสถานะที่เปลี่ยนทุกเทิร์น (แทรกท้ายแชท) */
    part?: 'static' | 'tail'
}

/** บล็อกพรอมต์ที่ต่อท้าย description ของตัวละครตอนสร้างข้อความ */
export function buildScenePromptText(p: ScenePromptInput): string {
    const lines: string[] = []
    const tailLines: string[] = []

    const personaBits = [p.ageText, p.traits.length > 0 ? 'นิสัย ' + p.traits.join(', ') : '']
        .filter(Boolean)
        .join(' | ')
    const adultNote = 'ทุกตัวละครเป็นผู้ใหญ่ 18+ ปฏิเสธได้ตามความรู้สึก'

    if (p.guests.length > 0) {
        lines.push(
            '[ตัวละครในฉาก: ' +
                p.characterName +
                ' (หลัก) + ' +
                p.guests
                    .map(
                        (g) =>
                            g.name +
                            (g.aliases && g.aliases.length > 0 ? ' (ถูกเรียกว่า ' + g.aliases.join(', ') + ')' : '') +
                            ' [' +
                            ((g.traits.join(', ') || g.roleHint || g.brief) ?? '') +
                            ']'
                    )
                    .join(' / ') +
                ' — ผู้ร่วมฉากเป็นตัวละครที่มีตัวตน พูดและตัดสินใจเองได้ ห้ามให้ ' +
                p.characterName +
                ' เล่า พูด หรือรู้สึกแทน เมื่อผู้ใช้หรือ ' +
                p.characterName +
                ' เอ่ยถึงหรือพูดกับใคร คนนั้นต้องตอบด้วยบทพูดและท่าทางของตัวเองในย่อหน้าแยก ขึ้นต้นด้วยชื่อคนนั้น แต่ละคนมีนิสัยและความรู้สึกต่อผู้ใช้เป็นของตัวเอง ผลัดกันนำเรื่องได้ ไม่ใช่ ' +
                p.characterName +
                ' นำคนเดียว]'
        )
        for (const g of p.guests) {
            if (g.brief) lines.push('[ข้อมูล ' + g.name + ': ' + g.brief + ']')
        }
    }

    tailLines.push(
        '[ความรู้สึกของ ' + p.characterName + ' ต่อผู้ใช้ตอนนี้ (0-100): ' + statusLine(p.values) + (personaBits ? ' | ' + personaBits : '') + ' | ' + adultNote + ']'
    )
    for (const g of p.guests) {
        tailLines.push('[ความรู้สึกของ ' + g.name + ' ต่อผู้ใช้ตอนนี้ (0-100): ' + statusLine(g.values) + ']')
    }

    lines.push(
        '[รัก=ผูกพันอบอุ่น, หลงใหล=ติดพันอยากครอบครอง, ไว้ใจ=เปิดใจเล่าเรื่องส่วนตัว, ชื่นชอบ=ถูกใจเอ็นดู, รังเกียจ=ไม่ชอบหรือขยะแขยง, กลัว=หวาดระแวงเกรงกลัว ให้แสดงออกสอดคล้องกับระดับค่าของแต่ละคน ถ้ารังเกียจหรือกลัวสูงหรือไว้ใจต่ำ ให้ถอยห่างหรือปฏิเสธได้ ตอบเป็นบทพูด/ท่าทางภาษาไทยทันที ห้ามเขียนวิเคราะห์หรือ thinking]'
    )

    const style = [TONE_LINE[p.tone], 'สัดส่วนการเขียน บทพูดประมาณ ' + p.dialoguePct + '% คำบรรยายประมาณ ' + (100 - p.dialoguePct) + '%: ' + RATIO_LINE[p.dialoguePct]]
        .filter(Boolean)
        .join(' | ')
    lines.push('[' + style + ']')
    lines.push('[ความยาวคำตอบ: ตอบกระชับ 2-3 ย่อหน้า รวมไม่เกินประมาณ 150 คำ จบประโยคและจบย่อหน้าให้สมบูรณ์ ห้ามเขียนต่อจนยาวเกินนี้]')

    const tagParts = [
        'ท้ายข้อความทุกครั้งต้องมีแท็กสรุปผลของเทิร์นนี้ รูปแบบ <<ชื่อค่า+จำนวน|ชื่อค่า-จำนวน>> จำนวน 1-5 ชื่อค่าใช้ได้เฉพาะ รัก/หลงใหล/ไว้ใจ/ชื่นชอบ/รังเกียจ/กลัว ของ ' +
            p.characterName +
            ' เช่น <<รัก+2|กลัว-1>> เลือกเฉพาะค่าที่เปลี่ยนจริงตามเหตุการณ์ในเทิร์นนี้ ถ้าไม่มีอะไรเปลี่ยนให้ใช้ <<ไม่เปลี่ยน>>',
    ]
    if (p.guests.length > 0) {
        tagParts.push(
            'ผู้ร่วมฉากแต่ละคนที่ค่าเปลี่ยนให้ใส่แท็กแยกของตัวเอง รูปแบบ <<@ชื่อ:รัก+1|ไว้ใจ+2>> เช่น <<@' +
                p.guests[0].name +
                ':ชื่นชอบ+2>>'
        )
    }
    if (p.choicesEnabled) {
        tagParts.push(
            'จากนั้นปิดท้ายด้วยแท็กตัวเลือก 3 ข้อให้ผู้ใช้กดต่อเรื่อง สั้นๆ ข้อละไม่เกิน 1 ประโยค เป็นสิ่งที่ผู้ใช้พูดหรือทำต่อได้ ต่างทิศทางกัน รูปแบบ <<ตัวเลือก: ข้อ 1 | ข้อ 2 | ข้อ 3>>'
        )
    }
    tagParts.push('ห้ามอธิบายแท็ก')
    lines.push('[' + tagParts.join(' ') + ']')

    if (p.part === 'tail') return tailLines.join('\\n')
    return lines.join('\\n')
}
`)

writeFile('lib/whif/device.ts', `import * as Device from 'expo-device'

export type WhifDeviceProfile = {
    ramMb?: number
    deviceName?: string
}

let cached: WhifDeviceProfile | undefined

export function getWhifDeviceProfile(): WhifDeviceProfile {
    if (cached) return cached
    try {
        const total = Device.totalMemory
        const ramMb = typeof total === 'number' && total > 0 ? Math.round(total / 1048576) : undefined
        const name = [Device.brand, Device.modelName].filter(Boolean).join(' ')
        cached = { ramMb, deviceName: name || undefined }
    } catch {
        cached = {}
    }
    return cached
}
`)

writeFile('lib/whif/contextScaler.ts', `import type { WhifTunePreset } from './types'

const round2 = (n: number) => Math.round(n * 100) / 100

export function computeSceneTune(params: {
    guestCount: number
    ramMb?: number
    deviceName?: string
}): WhifTunePreset {
    const guests = Math.max(0, Math.floor(params.guestCount || 0))
    const totalCast = 1 + guests
    const ramMb = typeof params.ramMb === 'number' && params.ramMb > 0 ? params.ramMb : undefined

    // เพดานตามแรมเครื่อง (แรมที่ระบบรายงานมักน้อยกว่าที่ขายจริงเล็กน้อย)
    const contextCap = !ramMb ? 4096 : ramMb >= 11000 ? 8192 : ramMb >= 7000 ? 4096 : 2048
    const maxTokens = ramMb && ramMb < 7000 ? 512 : 1024

    const tempBoost = round2(Math.min(0.2, guests * 0.05))
    const topPBoost = round2(Math.min(0.06, guests * 0.02))
    const repBoost = round2(Math.min(0.1, guests * 0.02))
    const genBoost = guests * 128

    const ramText = ramMb ? Math.round(ramMb / 1024) + 'GB' : 'ไม่ทราบแรม'
    const summary =
        (guests === 0 ? 'ฉากเดี่ยว' : 'ร่วมฉาก ' + totalCast + ' ตัวละคร') +
        ' • ' +
        (params.deviceName ? params.deviceName + ' ' : '') +
        ramText +
        ' • Ctx ≤' +
        contextCap +
        (guests > 0 ? ' • Temp +' + tempBoost + ' • Rep +' + repBoost : '')

    return {
        totalCast,
        contextCap,
        tempBoost,
        topPBoost,
        repBoost,
        genBoost,
        maxTokens,
        ramMb,
        deviceName: params.deviceName,
        summary,
    }
}
`)

writeFile('lib/whif/store.ts', `import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'

import { mmkvStorage } from '@lib/storage/MMKV'

import { computeSceneTune } from './contextScaler'
import { getWhifDeviceProfile } from './device'
import {
    applyChanges,
    buildScenePromptText,
    cleanWhifReplyText,
    clamp100,
    defaultStatusMap,
    matchGuest,
    normalizeStatusMap,
    parseWhifTags,
    type TagChange,
} from './logic'
import { rollPersona } from './traits'
import { buildDirectorBlock, onDirectorReply } from './storyDirector'
import {
    WHIF_DIALOGUE_STEPS,
    type WhifDialoguePct,
    type WhifGuestCharacter,
    type WhifGuestSeed,
    type WhifPersonaProfile,
    type WhifSceneRoom,
    type WhifStatusKey,
    type WhifStatusMap,
    type WhifTone,
    type WhifTunePreset,
} from './types'

export { cleanWhifReplyText } from './logic'

/** ผู้ร่วมฉากสำเร็จรูป (ดึงตัวละครจากคลังของผู้ใช้มาร่วมฉากได้ด้วย) */
export const WHIF_GUEST_PRESETS: WhifGuestSeed[] = [
    { id: 'guest_bestie', name: 'เพื่อนสนิทตัวป่วน', roleHint: 'คอยแซวและเปิดประเด็น', traits: ['ชอบแกล้ง', 'ขี้อ้อน'], aliases: ['เพื่อนสนิท', 'เพื่อน'] },
    { id: 'guest_senpai', name: 'รุ่นพี่สายยั่ว', roleHint: 'ยั่วเก่งและคุมจังหวะบทสนทนา', traits: ['ชอบเป็นฝ่ายนำ', 'ยั่วยวนเปิดเผยตรงไปตรงมา'], aliases: ['รุ่นพี่'] },
    { id: 'guest_ally', name: 'คนคุ้นเคยสายซัพพอร์ต', roleHint: 'ช่วยคลายบรรยากาศและรับฟัง', traits: ['ขี้อายแต่ลึกๆ กล้ากว่าที่คิด'], aliases: ['คนคุ้นเคย'] },
]

export type WhifActorId = 'main' | string

const makeInitialRoom = (chatId: string, mainName: string, persona?: WhifPersonaProfile): WhifSceneRoom => ({
    chatId,
    mainName,
    guests: [],
    values: defaultStatusMap(persona?.baseValues),
    history: [],
    persona,
    tone: 'auto',
    dialoguePct: 70,
    choicesEnabled: true,
    choices: [],
})

/** ซ่อมข้อมูลห้องที่อ่านจาก storage ให้ครบทุกฟิลด์เสมอ กันแอปพังเพราะข้อมูลเก่า/ไม่ครบ */
function sanitizeRoom(chatId: string, raw: any): WhifSceneRoom {
    const base = makeInitialRoom(chatId, String(raw?.mainName ?? 'ตัวละครหลัก'), raw?.persona)
    const dialogue = WHIF_DIALOGUE_STEPS.includes(raw?.dialoguePct) ? raw.dialoguePct : 70
    const tone: WhifTone = ['auto', 'hl', 'bl', 'gl'].includes(raw?.tone) ? raw.tone : 'auto'
    const guests: WhifGuestCharacter[] = Array.isArray(raw?.guests)
        ? raw.guests
              .filter((g: any) => g && typeof g.id === 'string' && typeof g.name === 'string')
              .map((g: any) => ({
                  id: g.id,
                  name: g.name,
                  roleHint: String(g.roleHint ?? ''),
                  traits: Array.isArray(g.traits) ? g.traits.map(String) : [],
                  brief: typeof g.brief === 'string' ? g.brief : undefined,
                  aliases: Array.isArray(g.aliases) ? g.aliases.map(String).filter(Boolean).slice(0, 8) : [],
                  libraryId: typeof g.libraryId === 'number' ? g.libraryId : undefined,
                  values: normalizeStatusMap(g.values),
                  history: Array.isArray(g.history) ? g.history.map(normalizeStatusMap) : [],
              }))
        : []
    return {
        ...base,
        guests,
        values: normalizeStatusMap(raw?.values),
        history: Array.isArray(raw?.history) ? raw.history.map(normalizeStatusMap) : [],
        tone,
        dialoguePct: dialogue as WhifDialoguePct,
        choicesEnabled: raw?.choicesEnabled !== false,
        choices: Array.isArray(raw?.choices) ? raw.choices.map(String).slice(0, 3) : [],
    }
}

type WhifStore = {
    personas: Record<string, WhifPersonaProfile>
    rooms: Record<string, WhifSceneRoom>
    tune: WhifTunePreset
    autoTuneEnabled: boolean
    /** แรม (MB) ที่ใช้ตั้งค่าโมเดลอัตโนมัติไปแล้ว กันตั้งซ้ำทุกครั้งที่เปิดแอป */
    modelSetupRamMb?: number
    setAutoTuneEnabled: (enabled: boolean) => void
    setModelSetupRamMb: (ram?: number) => void
    randomizePersona: (id: string | number, name?: string, includeNsfw?: boolean) => WhifPersonaProfile
    ensureRoom: (chatId: string | number, mainId?: string | number, mainName?: string) => WhifSceneRoom
    toggleGuest: (chatId: string | number, guest: WhifGuestSeed) => void
    setTone: (chatId: string | number, tone: WhifTone) => void
    setDialoguePct: (chatId: string | number, pct: WhifDialoguePct) => void
    setChoicesEnabled: (chatId: string | number, enabled: boolean) => void
    clearChoices: (chatId: string | number) => void
    adjustStatus: (chatId: string | number, who: WhifActorId, key: WhifStatusKey, delta: number, mainId?: string | number) => void
    undoStatus: (chatId: string | number, who: WhifActorId) => void
    resetStatus: (chatId: string | number, who: WhifActorId, mainId?: string | number) => void
    applyReplyTags: (chatId: string | number, rawText: string) => string
    runSceneAutoTune: (chatId: string | number) => WhifTunePreset
    buildScenePrompt: (chatId: string | number, characterName?: string, characterId?: string | number, part?: 'static' | 'tail') => string
}

const computeTuneFor = (guestCount: number): WhifTunePreset => {
    const dev = getWhifDeviceProfile()
    return computeSceneTune({ guestCount, ramMb: dev.ramMb, deviceName: dev.deviceName })
}

const pushHistory = (history: WhifStatusMap[], values: WhifStatusMap) => [...history.slice(-19), { ...values }]

export const useWhifStore = create<WhifStore>()(
    persist(
        (set, get) => {
            /** แก้ห้องหนึ่งห้อง (สร้างให้ถ้ายังไม่มี) */
            const updateRoom = (
                chatId: string | number,
                fn: (room: WhifSceneRoom) => WhifSceneRoom | null,
                persona?: WhifPersonaProfile
            ) => {
                const safeChat = String(chatId ?? 'default-chat')
                set((state) => {
                    const room = state.rooms[safeChat] ?? makeInitialRoom(safeChat, 'ตัวละครหลัก', persona)
                    const next = fn(room)
                    if (!next) return state
                    return { rooms: { ...state.rooms, [safeChat]: next } }
                })
            }

            return {
                personas: {},
                rooms: {},
                tune: computeTuneFor(0),
                autoTuneEnabled: true,

                setAutoTuneEnabled: (enabled) => set({ autoTuneEnabled: Boolean(enabled) }),
                setModelSetupRamMb: (ram) => set({ modelSetupRamMb: ram }),

                randomizePersona: (id, name = 'ตัวละคร', includeNsfw = true) => {
                    const safeId = String(id || 'draft-char')
                    const rolled = rollPersona(includeNsfw)
                    const existing = get().personas[safeId]
                    const profile: WhifPersonaProfile = {
                        id: safeId,
                        name: String(name || existing?.name || 'ตัวละคร'),
                        age: rolled.age,
                        ageText: rolled.ageText,
                        traits: rolled.traits,
                        canRefuse: true,
                        baseValues: rolled.baseValues,
                    }
                    set((state) => ({ personas: { ...state.personas, [safeId]: profile } }))
                    return profile
                },

                ensureRoom: (chatId, mainId, mainName = 'ตัวละครหลัก') => {
                    const safeChat = String(chatId ?? 'default-chat')
                    const current = get().rooms[safeChat]
                    if (current) return current
                    const persona = mainId !== undefined ? get().personas[String(mainId)] : undefined
                    const room = makeInitialRoom(safeChat, String(mainName || 'ตัวละครหลัก'), persona)
                    set((state) => ({ rooms: { ...state.rooms, [safeChat]: room } }))
                    return room
                },

                toggleGuest: (chatId, seed) => {
                    const safeChat = String(chatId ?? 'default-chat')
                    set((state) => {
                        const room = state.rooms[safeChat] ?? makeInitialRoom(safeChat, 'ตัวละครหลัก')
                        const exists = room.guests.some((g) => g.id === seed.id)
                        const nextGuests: WhifGuestCharacter[] = exists
                            ? room.guests.filter((g) => g.id !== seed.id)
                            : [...room.guests, { ...seed, values: defaultStatusMap(), history: [] }]
                        return {
                            tune: computeTuneFor(nextGuests.length),
                            rooms: { ...state.rooms, [safeChat]: { ...room, guests: nextGuests } },
                        }
                    })
                },

                setTone: (chatId, tone) => updateRoom(chatId, (room) => ({ ...room, tone })),
                setDialoguePct: (chatId, pct) => updateRoom(chatId, (room) => ({ ...room, dialoguePct: pct })),
                setChoicesEnabled: (chatId, enabled) =>
                    updateRoom(chatId, (room) => ({
                        ...room,
                        choicesEnabled: enabled,
                        choices: enabled ? room.choices : [],
                    })),
                clearChoices: (chatId) =>
                    updateRoom(chatId, (room) => (room.choices.length === 0 ? null : { ...room, choices: [] })),

                adjustStatus: (chatId, who, key, delta, mainId) => {
                    const persona = mainId !== undefined ? get().personas[String(mainId)] : undefined
                    updateRoom(
                        chatId,
                        (room) => {
                            if (who === 'main') {
                                const nextVal = clamp100((room.values[key] ?? 0) + delta)
                                if (nextVal === room.values[key]) return null
                                return {
                                    ...room,
                                    history: pushHistory(room.history, room.values),
                                    values: { ...room.values, [key]: nextVal },
                                }
                            }
                            let changed = false
                            const guests = room.guests.map((g) => {
                                if (g.id !== who) return g
                                const nextVal = clamp100((g.values[key] ?? 0) + delta)
                                if (nextVal === g.values[key]) return g
                                changed = true
                                return {
                                    ...g,
                                    history: pushHistory(g.history, g.values),
                                    values: { ...g.values, [key]: nextVal },
                                }
                            })
                            return changed ? { ...room, guests } : null
                        },
                        persona
                    )
                },

                undoStatus: (chatId, who) =>
                    updateRoom(chatId, (room) => {
                        if (who === 'main') {
                            if (room.history.length === 0) return null
                            return {
                                ...room,
                                values: room.history[room.history.length - 1],
                                history: room.history.slice(0, -1),
                            }
                        }
                        let changed = false
                        const guests = room.guests.map((g) => {
                            if (g.id !== who || g.history.length === 0) return g
                            changed = true
                            return { ...g, values: g.history[g.history.length - 1], history: g.history.slice(0, -1) }
                        })
                        return changed ? { ...room, guests } : null
                    }),

                resetStatus: (chatId, who, mainId) => {
                    const persona = mainId !== undefined ? get().personas[String(mainId)] : undefined
                    updateRoom(
                        chatId,
                        (room) => {
                            if (who === 'main') {
                                const fresh = defaultStatusMap(room.persona?.baseValues ?? persona?.baseValues)
                                return { ...room, history: pushHistory(room.history, room.values), values: fresh }
                            }
                            return {
                                ...room,
                                guests: room.guests.map((g) =>
                                    g.id === who
                                        ? { ...g, history: pushHistory(g.history, g.values), values: defaultStatusMap() }
                                        : g
                                ),
                            }
                        },
                        persona
                    )
                },

                // อ่านแท็กท้ายคำตอบ (ค่าตัวละครหลัก / ผู้ร่วมฉาก / ตัวเลือก) แล้วปรับค่า คืนข้อความที่ตัดแท็กและ thinking ออกแล้ว
                applyReplyTags: (chatId, rawText) => {
                    const safeChat = String(chatId ?? 'default-chat')
                    const src = String(rawText ?? '')
                    const cleaned = cleanWhifReplyText(src)
                    if (!cleaned) return cleaned

                    const parsed = parseWhifTags(src)
                    let mainChanges: TagChange[] = parsed.main
                    // โมเดลเล็กมักลืมแท็ก: ถ้าไม่มีแท็กเลย ให้ขยับเล็กน้อยตามที่คุยต่อเนื่อง
                    if (!parsed.foundMain) {
                        mainChanges = [
                            { key: 'affection', delta: 1 },
                            { key: 'fondness', delta: 1 },
                        ]
                    }

                    updateRoom(safeChat, (room) => {
                        let next: WhifSceneRoom = room
                        let changed = false

                        if (mainChanges.length > 0) {
                            const r = applyChanges(room.values, mainChanges)
                            if (r.changed) {
                                next = { ...next, history: pushHistory(room.history, room.values), values: r.next }
                                changed = true
                            }
                        }

                        if (parsed.guests.length > 0 && room.guests.length > 0) {
                            const touched = new Map<string, TagChange[]>()
                            for (const g of parsed.guests) {
                                const target = matchGuest(room.guests, g.name)
                                if (target) touched.set(target.id, g.changes)
                            }
                            if (touched.size > 0) {
                                const guests = next.guests.map((g) => {
                                    const changes = touched.get(g.id)
                                    if (!changes || changes.length === 0) return g
                                    const r = applyChanges(g.values, changes)
                                    if (!r.changed) return g
                                    changed = true
                                    return { ...g, history: pushHistory(g.history, g.values), values: r.next }
                                })
                                next = { ...next, guests }
                            }
                        }

                        // ตัวเลือกเปลี่ยนทุกครั้งที่มีคำตอบใหม่ (ไม่มีแท็ก = ไม่มีปุ่ม)
                        const nextChoices = room.choicesEnabled ? parsed.choices : []
                        if (nextChoices.join('\\u0001') !== room.choices.join('\\u0001')) {
                            next = { ...next, choices: nextChoices }
                            changed = true
                        }
                        return changed ? next : null
                    })
                    return cleaned
                },

                // คำนวณค่าจูนใหม่ (อ่านแรม/รุ่นเครื่อง + จำนวนตัวละครในฉาก) เก็บไว้โชว์ และคืนให้ใช้งาน
                runSceneAutoTune: (chatId) => {
                    const safeChat = String(chatId ?? 'default-chat')
                    const guestCount = get().rooms[safeChat]?.guests?.length ?? 0
                    const preset = computeTuneFor(guestCount)
                    if (preset.summary !== get().tune.summary) set({ tune: preset })
                    return preset
                },

                buildScenePrompt: (chatId, characterName = 'ตัวละคร', characterId, part) => {
                    const safeChat = String(chatId ?? 'default-chat')
                    const state = get()
                    const persona = characterId !== undefined ? state.personas[String(characterId)] : undefined
                    const room = state.rooms[safeChat] ?? makeInitialRoom(safeChat, characterName, persona)
                    const activePersona = room.persona ?? persona
                    return buildScenePromptText({
                        characterName,
                        values: room.values,
                        traits: activePersona?.traits ?? [],
                        ageText: activePersona?.ageText,
                        guests: room.guests,
                        tone: room.tone,
                        dialoguePct: room.dialoguePct,
                        choicesEnabled: room.choicesEnabled,
                        part,
                    })
                },
            }
        },
        {
            name: 'whif-ai-store-v3',
            version: 3,
            storage: createJSONStorage(() => mmkvStorage as StateStorage),
            partialize: (state) => ({
                personas: state.personas,
                rooms: state.rooms,
                autoTuneEnabled: state.autoTuneEnabled,
                modelSetupRamMb: state.modelSetupRamMb,
            }),
            merge: (persisted, current) => {
                const p = (persisted ?? {}) as Partial<WhifStore>
                const rooms: Record<string, WhifSceneRoom> = {}
                for (const [id, raw] of Object.entries(p.rooms ?? {})) rooms[id] = sanitizeRoom(id, raw)
                return {
                    ...current,
                    personas: p.personas ?? {},
                    rooms,
                    autoTuneEnabled: p.autoTuneEnabled ?? true,
                    modelSetupRamMb: p.modelSetupRamMb,
                }
            },
        }
    )
)

// ---------- จุดเชื่อมกับโค้ดของ ChatterUI ----------

export function processWhifModelReply(chatId: string | number, rawText: string): string {
    try {
        const cleaned = useWhifStore.getState().applyReplyTags(chatId, rawText)
        onDirectorReply(chatId, cleaned, useWhifStore.getState().rooms[String(chatId ?? 'default-chat')]?.values)
        return cleaned
    } catch {
        return cleanWhifReplyText(String(rawText ?? ''))
    }
}

let whifTail = ''
let whifMainName = ''
let whifTailScene = ''
let whifDirector = ''
let whifGuests: { name: string; terms: string[] }[] = []

/** ใช้ตอนผู้ร่วมฉากเป็นคนตอบ: แทนที่สถานะท้ายข้อความผู้ใช้ด้วยของผู้ร่วมฉากคนนั้น */
export function setWhifTailOverride(tail: string, speakerName: string) {
    whifTail = tail
    whifTailScene = tail
    whifDirector = ''
    whifMainName = speakerName
    whifGuests = []
}

/** ตัดวรรณยุกต์/ไม้ไต่คู้/การันต์และช่องว่าง เพื่อให้จับชื่อได้แม้พิมพ์ไม่ตรงเป๊ะ (เช่น เฟย กับ เฟย์) */
const normThai = (t: string) => String(t ?? '').toLowerCase().replace(/[็-์]/g, '').replace(/ /g, '')

/** ข้อความสถานะล่าสุดที่ ContextBuilder จะต่อท้ายข้อความผู้ใช้ล่าสุด ถ้าข้อความเอ่ยถึงผู้ร่วมฉาก (ชื่อหรือคำเรียกความสัมพันธ์) จะตัดคำสั่งให้ตัวหลักริเริ่มเรื่องเอง แล้วใส่คำสั่งให้ผู้ร่วมฉากตอบก่อนไว้ท้ายสุด */
export function getWhifTailText(userText?: string): string {
    if (!whifTail) return ''
    const text = normThai(String(userText ?? ''))
    const hitNames = whifGuests.filter((g) => g.terms.some((t) => t.length >= 2 && text.includes(t))).map((g) => g.name)
    if (hitNames.length === 0) return '\\n\\n' + whifTail
    const director = whifDirector
        .split('\\n')
        .filter((l) => !l.startsWith('[นิสัยริเริ่ม') && !l.startsWith('[เริ่มสิ่งนี้ในคำตอบนี้'))
        .join('\\n')
    const who = hitNames.join(', ')
    const hint =
        '[เทิร์นนี้ผู้ใช้พูดถึงหรือพูดกับ ' +
        who +
        ' ให้ ' +
        who +
        ' เป็นคนตอบก่อน ย่อหน้าแรกเขียนบทพูดและท่าทางของ ' +
        who +
        ' เองตามนิสัยและความรู้สึกของเขา ไม่ใช่ ' +
        whifMainName +
        ' เล่าแทน จากนั้น ' +
        whifMainName +
        ' ตอบสั้นๆ ไม่เกิน 1 ย่อหน้า ห้าม ' +
        whifMainName +
        ' ตัดสินใจหรือพูดแทน ' +
        who +
        ']'
    return '\\n\\n' + [whifTailScene, director, hint].filter(Boolean).join('\\n')
}

/** ต่อบล็อกสถานะท้าย description ของสำเนาตัวละครที่ใช้สร้าง prompt (ไม่แก้ข้อมูลที่เซฟในฐานข้อมูล) */
export function withWhifScene<T>(chatId: number | string, character: T): T {
    try {
        const c = character as any
        if (!c || typeof c !== 'object') return character
        const store = useWhifStore.getState()
        const name = String(c.name ?? 'ตัวละคร')
        store.ensureRoom(chatId, c.id, name)
        // ส่วน static อยู่ท้าย description (ไม่เปลี่ยนทุกเทิร์น แคช KV ใช้ซ้ำได้)
        const sceneBlock = store.buildScenePrompt(chatId, name, c.id, 'static')
        // ส่วน tail (ค่าสถานะ + director) เปลี่ยนทุกเทิร์น จึงแยกไปแทรกท้ายข้อความผู้ใช้ล่าสุดแทน
        const tailScene = store.buildScenePrompt(chatId, name, c.id, 'tail')
        const directorBlock = buildDirectorBlock(chatId, name, store.rooms[String(chatId ?? 'default-chat')]?.values)
        whifTail = directorBlock ? tailScene + '\\n' + directorBlock : tailScene
        whifTailScene = tailScene
        whifDirector = directorBlock
        whifMainName = name
        whifGuests = (store.rooms[String(chatId ?? 'default-chat')]?.guests ?? []).map((g) => ({
            name: g.name,
            terms: [g.name, ...(g.aliases ?? [])].map(normThai).filter(Boolean),
        }))
        const desc = typeof c.description === 'string' ? c.description : ''
        return { ...c, description: desc ? desc + '\\n\\n' + sceneBlock : sceneBlock } as T
    } catch {
        whifTail = ''
        whifGuests = []
        return character
    }
}

function activeTune(chatId: number | string): WhifTunePreset | null {
    try {
        const store = useWhifStore.getState()
        if (!store.autoTuneEnabled) return null
        return store.runSceneAutoTune(chatId)
    } catch {
        return null
    }
}

const round2 = (n: number) => Math.round(n * 100) / 100

/** ปรับสำเนา sampler ของการสร้างข้อความครั้งนี้ตามจำนวนตัวละครและความแรงเครื่อง */
export function applyWhifSamplerTune<T>(chatId: number | string, samplers: T): T {
    const tune = activeTune(chatId)
    const s = samplers as any
    if (!tune || !s || typeof s !== 'object') return samplers
    const bump = (key: string, delta: number, max: number) => {
        if (delta > 0 && typeof s[key] === 'number') s[key] = round2(Math.min(max, s[key] + delta))
    }
    bump('temp', tune.tempBoost, 1.5)
    bump('top_p', tune.topPBoost, 0.99)
    for (const repKey of ['rep_pen', 'penalty_repeat', 'repeat_penalty']) {
        bump(repKey, tune.repBoost, 1.3)
    }
    if (typeof s.genamt === 'number') {
        s.genamt = Math.min(tune.maxTokens, Math.max(1, s.genamt + tune.genBoost))
    }
    return samplers
}

/** ลดความยาว context ของการสร้างข้อความครั้งนี้ให้ไม่เกินเพดานตามแรม (ลดอย่างเดียว ไม่เพิ่ม) */
export function applyWhifConfigTune<T>(chatId: number | string, config: T): T {
    const tune = activeTune(chatId)
    const c = config as any
    if (!tune || !c || typeof c !== 'object') return config
    if (typeof c.context_length === 'number' && c.context_length > tune.contextCap) {
        c.context_length = tune.contextCap
    }
    return config
}
`)

writeFile('lib/whif/modelTune.ts', `import { useLocalPreferences } from '@lib/engine/Local/preferences'

import { getWhifDeviceProfile } from './device'
import { useWhifStore } from './store'

export type WhifModelSetup = {
    context_length: number
    threads: number
    batch: number
    summary: string
}

/** ค่าโมเดลในเครื่องที่แนะนำตามแรม (ไม่แตะ GPU layers/devices เพราะขึ้นกับ backend ของเครื่อง) */
export function recommendLocalSetup(ramMb?: number): WhifModelSetup {
    let context_length = 4096
    let threads = 4
    let batch = 512
    if (ramMb && ramMb < 7000) {
        context_length = 2048
        batch = 256
    } else if (ramMb && ramMb >= 11000) {
        context_length = 8192
        threads = 6
    }
    const ramText = ramMb ? Math.round(ramMb / 1024) + 'GB' : 'ไม่ทราบแรม'
    return {
        context_length,
        threads,
        batch,
        summary: ramText + ' → Ctx ' + context_length + ' • Threads ' + threads + ' • Batch ' + batch,
    }
}

/**
 * ตั้งค่าโมเดลในเครื่องให้เหมาะกับเครื่อง
 * force=false: ทำครั้งเดียวต่อแรมที่ตรวจเจอ และเฉพาะเมื่อผู้ใช้ยังไม่เคยแก้ค่า (ยังเป็นค่าเริ่มต้นของแอป)
 * force=true : ตั้งทับทันที (ปุ่มกดเอง)
 */
export function applyWhifModelSetup(force: boolean): { applied: boolean; summary: string } {
    const dev = getWhifDeviceProfile()
    const rec = recommendLocalSetup(dev.ramMb)
    const prefs = useLocalPreferences.getState()
    const cfg = prefs.config
    const whif = useWhifStore.getState()

    if (!force) {
        if (!whif.autoTuneEnabled) return { applied: false, summary: rec.summary }
        if (dev.ramMb && whif.modelSetupRamMb === dev.ramMb) return { applied: false, summary: rec.summary }
        const untouched =
            cfg.context_length === 4096 && cfg.threads === 4 && cfg.batch === 512 && cfg.gpu_layers === 0
        if (!untouched) {
            whif.setModelSetupRamMb(dev.ramMb)
            return { applied: false, summary: rec.summary }
        }
    }

    prefs.setConfig({
        ...cfg,
        context_length: rec.context_length,
        threads: rec.threads,
        batch: rec.batch,
    })
    whif.setModelSetupRamMb(dev.ramMb)
    return { applied: true, summary: rec.summary }
}
`)

writeFile('lib/whif/WhifSceneHeader.tsx', `import { useEffect, useMemo, useState } from 'react'
import { Modal, Pressable, ScrollView, Text, View } from 'react-native'

import { Characters } from '@lib/state/characters'
import { useChatState } from '@lib/state/chat/state'

import { clamp100, defaultStatusMap, levelLabelTh } from './logic'
import { applyWhifModelSetup } from './modelTune'
import { useWhifStore, WHIF_GUEST_PRESETS, type WhifActorId } from './store'
import { useDirectorStore } from './storyDirector'
import {
    WHIF_DIALOGUE_STEPS,
    WHIF_STATUS_COLOR,
    WHIF_STATUS_KEYS,
    WHIF_STATUS_TH,
    WHIF_TONES,
    type WhifGuestSeed,
    type WhifStatusKey,
} from './types'

const STEP = 5
const BRIEF_MAX = 320

const card = {
    backgroundColor: 'rgba(15, 23, 42, 0.96)',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 14,
} as const

const smallBtn = (bg: string, border?: string) =>
    ({
        backgroundColor: bg,
        paddingHorizontal: 8,
        paddingVertical: 5,
        borderRadius: 9,
        borderWidth: border ? 1 : 0,
        borderColor: border,
    }) as const

const stepBtn = (bg: string) =>
    ({
        width: 26,
        height: 22,
        borderRadius: 6,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
    }) as const

const actionBtn = (bg: string, border: string) =>
    ({
        flex: 1,
        paddingVertical: 7,
        borderRadius: 9,
        backgroundColor: bg,
        borderWidth: 1,
        borderColor: border,
        alignItems: 'center',
    }) as const

const chip = (active: boolean) =>
    ({
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 999,
        backgroundColor: active ? '#4338ca' : '#1e293b',
        borderWidth: 1,
        borderColor: active ? '#818cf8' : '#475569',
    }) as const

type LibraryItem = { id: number; name: string }

const squash = (text: string) => text.replace(/\\s+/g, ' ').trim()

const KINSHIP_WORDS = [
    'พี่สาว',
    'พี่ชาย',
    'น้องสาว',
    'น้องชาย',
    'เพื่อนสนิท',
    'เพื่อนบ้าน',
    'เพื่อนร่วมงาน',
    'รุ่นพี่',
    'รุ่นน้อง',
    'ลูกสาว',
    'ลูกชาย',
    'ภรรยา',
    'หัวหน้า',
    'เจ้านาย',
    'อาจารย์',
    'แฟนเก่า',
]

/** ชื่อเรียกอื่นของตัวละคร: อ่านจากบรรทัด "ชื่อเรียกอื่น: ก, ข" ในการ์ดก่อน แล้วเติมคำเรียกความสัมพันธ์ที่เจอในการ์ด */
function extractGuestAliases(text: string, name: string): string[] {
    const found: string[] = []
    const m = /(?:ชื่อเรียกอื่น|ชื่อเรียก|ชื่อเล่น|เรียกว่า|aliases?)\\s*[:：=]\\s*([^\\n]+)/i.exec(text)
    if (m) found.push(...m[1].split(/[,，、;；|]/).map((x) => x.trim()))
    for (const w of KINSHIP_WORDS) if (text.includes(w)) found.push(w)
    return Array.from(new Set(found.filter((x) => x.length >= 2 && x !== name))).slice(0, 8)
}

async function buildLibrarySeed(libraryId: number, fallbackName: string): Promise<WhifGuestSeed> {
    let brief: string | undefined
    let name = fallbackName
    let aliases: string[] = []
    try {
        const row = await Characters.db.query.cardRow(libraryId)
        if (row) {
            name = row.name || fallbackName
            aliases = extractGuestAliases([row.personality, row.description].filter(Boolean).join('\\n'), name)
            const text = squash([row.personality, row.description].filter(Boolean).join(' '))
            if (text) brief = text.length > BRIEF_MAX ? text.slice(0, BRIEF_MAX - 1) + '…' : text
        }
    } catch {
        // ไม่มีข้อมูลการ์ดก็ยังดึงเข้าฉากได้ แค่ไม่มีคำอธิบายย่อ
    }
    return {
        id: 'lib_' + libraryId,
        libraryId,
        name,
        roleHint: 'ตัวละครจากคลังของคุณ',
        traits: [],
        brief,
        aliases,
    }
}

export default function WhifSceneHeader() {
    const chatId = useChatState((s) => s.id)
    const characterId = Characters.useCharacterState((s) => s.id)
    const characterName = Characters.useCharacterState((s) => s.card?.name ?? 'ตัวละคร')

    const [expanded, setExpanded] = useState(false)
    const [guestModalOpen, setGuestModalOpen] = useState(false)
    const [modelNote, setModelNote] = useState('')
    const [selected, setSelected] = useState<WhifActorId>('main')
    const [library, setLibrary] = useState<LibraryItem[]>([])

    const roomId = String(chatId ?? 'default-chat')
    const room = useWhifStore((s) => s.rooms[roomId])
    const tune = useWhifStore((s) => s.tune)
    const autoTuneEnabled = useWhifStore((s) => s.autoTuneEnabled)
    const setAutoTuneEnabled = useWhifStore((s) => s.setAutoTuneEnabled)
    const ensureRoom = useWhifStore((s) => s.ensureRoom)
    const toggleGuest = useWhifStore((s) => s.toggleGuest)
    const adjustStatus = useWhifStore((s) => s.adjustStatus)
    const undoStatus = useWhifStore((s) => s.undoStatus)
    const resetStatus = useWhifStore((s) => s.resetStatus)
    const setTone = useWhifStore((s) => s.setTone)
    const setDialoguePct = useWhifStore((s) => s.setDialoguePct)
    const setChoicesEnabled = useWhifStore((s) => s.setChoicesEnabled)
    const runSceneAutoTune = useWhifStore((s) => s.runSceneAutoTune)
    const directorEnabled = useDirectorStore((s) => s.enabled)
    const setDirectorEnabled = useDirectorStore((s) => s.setEnabled)
    const nudgeNow = useDirectorStore((s) => s.nudgeNow)
    const nsfwOn = useDirectorStore((s) => s.nsfw)
    const setNsfwOn = useDirectorStore((s) => s.setNsfw)

    // ตั้งค่าโมเดลในเครื่องตามแรมให้อัตโนมัติ (ครั้งเดียว และเฉพาะเมื่อยังไม่เคยแก้ค่า)
    useEffect(() => {
        try {
            const r = applyWhifModelSetup(false)
            if (r.applied) setModelNote('ตั้งค่าโมเดลให้แล้ว: ' + r.summary)
        } catch {
            // ไม่ให้การตั้งค่าอัตโนมัติทำให้หน้าแชทพัง
        }
    }, [])

    useEffect(() => {
        if (chatId !== undefined) {
            ensureRoom(chatId, characterId, characterName)
            runSceneAutoTune(chatId)
        }
    }, [chatId, characterId, characterName, ensureRoom, runSceneAutoTune])

    // เปิดหน้าเลือกผู้ร่วมฉาก -> โหลดรายชื่อตัวละครในคลัง (ไม่รวมตัวหลักของแชทนี้)
    useEffect(() => {
        if (!guestModalOpen) return
        let cancelled = false
        Characters.db.query
            .cardList()
            .then((list) => {
                if (cancelled) return
                setLibrary(
                    list
                        .filter((c) => c.id !== characterId)
                        .map((c) => ({ id: c.id, name: c.name }))
                        .sort((a, b) => a.name.localeCompare(b.name))
                )
            })
            .catch(() => {
                if (!cancelled) setLibrary([])
            })
        return () => {
            cancelled = true
        }
    }, [guestModalOpen, characterId])

    const guests = useMemo(() => room?.guests ?? [], [room?.guests])

    // ถ้าผู้ร่วมฉากที่เลือกอยู่ถูกเอาออก ให้กลับไปที่ตัวหลัก
    useEffect(() => {
        if (selected !== 'main' && !guests.some((g) => g.id === selected)) setSelected('main')
    }, [guests, selected])

    if (chatId === undefined) return null

    const activeGuest = selected === 'main' ? undefined : guests.find((g) => g.id === selected)
    const values = activeGuest ? activeGuest.values : (room?.values ?? defaultStatusMap())
    const history = activeGuest ? activeGuest.history : (room?.history ?? [])
    const canUndo = history.length > 0
    const who: WhifActorId = activeGuest ? activeGuest.id : 'main'
    const tone = room?.tone ?? 'auto'
    const dialoguePct = room?.dialoguePct ?? 70
    const choicesEnabled = room?.choicesEnabled !== false

    const toggleSeed = (seed: WhifGuestSeed) => toggleGuest(chatId, seed)

    const toggleLibrary = async (item: LibraryItem) => {
        const id = 'lib_' + item.id
        if (guests.some((g) => g.id === id)) {
            toggleGuest(chatId, { id, name: item.name, roleHint: '', traits: [] })
            return
        }
        toggleGuest(chatId, await buildLibrarySeed(item.id, item.name))
    }

    return (
        <View pointerEvents="box-none" style={{ position: 'absolute', top: 6, left: 8, right: 8, zIndex: 60 }}>
            <View
                style={{
                    ...card,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                    gap: 6,
                }}>
                <View style={{ flex: 1 }}>
                    <Text style={{ color: '#f8fafc', fontSize: 12, fontWeight: '700' }} numberOfLines={1}>
                        {'Whif AI • ' + characterName}
                    </Text>
                    <Text style={{ color: '#94a3b8', fontSize: 10 }} numberOfLines={1}>
                        {autoTuneEnabled ? tune.summary : 'Auto-Tune ปิดอยู่'}
                    </Text>
                </View>
                <Pressable onPress={() => setGuestModalOpen(true)} style={smallBtn('#4338ca')}>
                    <Text style={{ color: '#ffffff', fontSize: 11, fontWeight: '700' }}>
                        {'+ ฉาก (' + guests.length + ')'}
                    </Text>
                </Pressable>
                <Pressable onPress={() => setExpanded((v) => !v)} style={smallBtn('#1e293b', '#475569')}>
                    <Text style={{ color: '#e2e8f0', fontSize: 11, fontWeight: '700' }}>
                        {expanded ? 'ซ่อน ▲' : 'สเตตัส ▼'}
                    </Text>
                </Pressable>
            </View>

            {expanded && (
                <View style={{ ...card, marginTop: 6, padding: 10, gap: 8, maxHeight: 520 }}>
                    <ScrollView contentContainerStyle={{ gap: 8 }} nestedScrollEnabled>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                            <Pressable onPress={() => setSelected('main')} style={chip(selected === 'main')}>
                                <Text style={{ color: '#f8fafc', fontSize: 11, fontWeight: '700' }}>{characterName}</Text>
                            </Pressable>
                            {guests.map((g) => (
                                <Pressable key={g.id} onPress={() => setSelected(g.id)} style={chip(selected === g.id)}>
                                    <Text style={{ color: '#f8fafc', fontSize: 11, fontWeight: '700' }}>{g.name}</Text>
                                </Pressable>
                            ))}
                        </ScrollView>

                        {WHIF_STATUS_KEYS.map((key: WhifStatusKey) => {
                            const val = clamp100(values[key] ?? 0)
                            return (
                                <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                                    <Text style={{ color: '#e2e8f0', fontSize: 11, width: 104 }}>
                                        {WHIF_STATUS_TH[key] + ' ' + val + ' (' + levelLabelTh(val) + ')'}
                                    </Text>
                                    <View
                                        style={{
                                            flex: 1,
                                            height: 7,
                                            borderRadius: 4,
                                            backgroundColor: '#1e293b',
                                            overflow: 'hidden',
                                            flexDirection: 'row',
                                        }}>
                                        <View style={{ flex: Math.max(0.001, val), backgroundColor: WHIF_STATUS_COLOR[key] }} />
                                        <View style={{ flex: Math.max(0.001, 100 - val) }} />
                                    </View>
                                    <Pressable
                                        onPress={() => adjustStatus(chatId, who, key, -STEP, characterId)}
                                        hitSlop={6}
                                        style={stepBtn('#7f1d1d')}>
                                        <Text style={{ color: '#fecaca', fontSize: 13, fontWeight: '700' }}>-</Text>
                                    </Pressable>
                                    <Pressable
                                        onPress={() => adjustStatus(chatId, who, key, STEP, characterId)}
                                        hitSlop={6}
                                        style={stepBtn('#14532d')}>
                                        <Text style={{ color: '#bbf7d0', fontSize: 13, fontWeight: '700' }}>+</Text>
                                    </Pressable>
                                </View>
                            )
                        })}

                        <View style={{ flexDirection: 'row', gap: 8, marginTop: 2 }}>
                            <Pressable
                                onPress={() => undoStatus(chatId, who)}
                                disabled={!canUndo}
                                style={{ ...actionBtn('#1e293b', '#475569'), opacity: canUndo ? 1 : 0.4 }}>
                                <Text style={{ color: '#f8fafc', fontSize: 11, fontWeight: '600' }}>ย้อนกลับ</Text>
                            </Pressable>
                            <Pressable
                                onPress={() => resetStatus(chatId, who, characterId)}
                                style={actionBtn('#1e293b', '#475569')}>
                                <Text style={{ color: '#f8fafc', fontSize: 11, fontWeight: '600' }}>รีเซ็ตค่า</Text>
                            </Pressable>
                            <Pressable
                                onPress={() => setAutoTuneEnabled(!autoTuneEnabled)}
                                style={actionBtn(autoTuneEnabled ? '#065f46' : '#334155', autoTuneEnabled ? '#34d399' : '#475569')}>
                                <Text style={{ color: '#ecfdf5', fontSize: 11, fontWeight: '700' }}>
                                    {autoTuneEnabled ? 'Auto-Tune: เปิด' : 'Auto-Tune: ปิด'}
                                </Text>
                            </Pressable>
                        </View>

                        <Text style={{ color: '#94a3b8', fontSize: 11, fontWeight: '700', marginTop: 4 }}>
                            แนวเรื่อง (โทน)
                        </Text>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                            {WHIF_TONES.map((t) => (
                                <Pressable key={t.id} onPress={() => setTone(chatId, t.id)} style={chip(tone === t.id)}>
                                    <Text style={{ color: '#f8fafc', fontSize: 11, fontWeight: '700' }}>{t.label}</Text>
                                </Pressable>
                            ))}
                        </View>

                        <Text style={{ color: '#94a3b8', fontSize: 11, fontWeight: '700' }}>สัดส่วนบทพูด / คำบรรยาย</Text>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                            {WHIF_DIALOGUE_STEPS.map((pct) => (
                                <Pressable key={pct} onPress={() => setDialoguePct(chatId, pct)} style={chip(dialoguePct === pct)}>
                                    <Text style={{ color: '#f8fafc', fontSize: 11, fontWeight: '700' }}>
                                        {pct + ' / ' + (100 - pct)}
                                    </Text>
                                </Pressable>
                            ))}
                        </View>

                        <Pressable
                            onPress={() => setDirectorEnabled(!directorEnabled)}
                            style={actionBtn(directorEnabled ? '#312e81' : '#334155', directorEnabled ? '#818cf8' : '#475569')}>
                            <Text style={{ color: '#f8fafc', fontSize: 11, fontWeight: '700' }}>
                                {directorEnabled ? 'ตัวละครริเริ่มเรื่องใหม่เอง: เปิด' : 'ตัวละครริเริ่มเรื่องใหม่เอง: ปิด'}
                            </Text>
                        </Pressable>
                        {directorEnabled && (
                            <Pressable onPress={() => nudgeNow(chatId, room?.values)} style={actionBtn('#1e293b', '#475569')}>
                                <Text style={{ color: '#f8fafc', fontSize: 11, fontWeight: '600' }}>
                                    ให้ชวนเรื่องใหม่ในข้อความถัดไป
                                </Text>
                            </Pressable>
                        )}
                        {directorEnabled && (
                            <Pressable
                                onPress={() => setNsfwOn(!nsfwOn)}
                                style={actionBtn(nsfwOn ? '#7f1d1d' : '#334155', nsfwOn ? '#f87171' : '#475569')}>
                                <Text style={{ color: '#f8fafc', fontSize: 11, fontWeight: '700' }}>
                                    {nsfwOn ? 'เหตุการณ์ 18+ (ผู้ใหญ่ ยินยอมทั้งคู่): เปิด' : 'เหตุการณ์ 18+: ปิด'}
                                </Text>
                            </Pressable>
                        )}

                        <Pressable
                            onPress={() => setChoicesEnabled(chatId, !choicesEnabled)}
                            style={actionBtn(choicesEnabled ? '#312e81' : '#334155', choicesEnabled ? '#818cf8' : '#475569')}>
                            <Text style={{ color: '#f8fafc', fontSize: 11, fontWeight: '700' }}>
                                {choicesEnabled ? 'ปุ่มตัวเลือกต่อเรื่อง: เปิด' : 'ปุ่มตัวเลือกต่อเรื่อง: ปิด'}
                            </Text>
                        </Pressable>

                        <Pressable
                            onPress={() => {
                                const r = applyWhifModelSetup(true)
                                setModelNote('ตั้งค่าโมเดลแล้ว: ' + r.summary + ' (มีผลตอนโหลดโมเดลครั้งถัดไป)')
                            }}
                            style={actionBtn('#1e293b', '#475569')}>
                            <Text style={{ color: '#f8fafc', fontSize: 11, fontWeight: '600' }}>
                                ตั้งค่าโมเดลตามเครื่องนี้ (Ctx / Threads / Batch)
                            </Text>
                        </Pressable>
                        {modelNote !== '' && <Text style={{ color: '#6ee7b7', fontSize: 10 }}>{modelNote}</Text>}
                        <Text style={{ color: '#64748b', fontSize: 10 }}>
                            Auto-Tune ปรับ temp/top-p/rep/ความยาวตอบ ตามจำนวนตัวละคร และลดความยาว context ไม่ให้เกินแรมเครื่อง (ปิดเพื่อใช้ค่า sampler ของคุณล้วนๆ)
                        </Text>
                    </ScrollView>
                </View>
            )}

            <Modal
                visible={guestModalOpen}
                transparent
                animationType="fade"
                onRequestClose={() => setGuestModalOpen(false)}>
                <View style={{ flex: 1, backgroundColor: 'rgba(2, 6, 23, 0.75)', justifyContent: 'center', padding: 18 }}>
                    <View
                        style={{
                            backgroundColor: '#0f172a',
                            borderRadius: 16,
                            borderWidth: 1,
                            borderColor: '#334155',
                            padding: 16,
                            gap: 10,
                        }}>
                        <Text style={{ color: '#f8fafc', fontSize: 15, fontWeight: '700' }}>
                            ดึงตัวละครเข้ามามีส่วนร่วมในฉาก
                        </Text>
                        <Text style={{ color: '#94a3b8', fontSize: 12 }}>{tune.summary}</Text>
                        <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: 8 }}>
                            <Text style={{ color: '#94a3b8', fontSize: 11, fontWeight: '700' }}>จากคลังตัวละครของคุณ</Text>
                            {library.length === 0 && (
                                <Text style={{ color: '#64748b', fontSize: 11 }}>ยังไม่มีตัวละครอื่นในคลัง</Text>
                            )}
                            {library.map((item) => {
                                const active = guests.some((g) => g.id === 'lib_' + item.id)
                                return (
                                    <GuestRow
                                        key={'lib_' + item.id}
                                        title={item.name}
                                        subtitle="ตัวละครจากคลังของคุณ"
                                        active={active}
                                        onPress={() => void toggleLibrary(item)}
                                    />
                                )
                            })}
                            <Text style={{ color: '#94a3b8', fontSize: 11, fontWeight: '700', marginTop: 4 }}>
                                ตัวละครสำเร็จรูป
                            </Text>
                            {WHIF_GUEST_PRESETS.map((guest) => (
                                <GuestRow
                                    key={guest.id}
                                    title={guest.name}
                                    subtitle={guest.roleHint + ' • ' + guest.traits.join(', ')}
                                    active={guests.some((g) => g.id === guest.id)}
                                    onPress={() => toggleSeed(guest)}
                                />
                            ))}
                        </ScrollView>
                        <Pressable
                            onPress={() => setGuestModalOpen(false)}
                            style={{ marginTop: 4, paddingVertical: 10, borderRadius: 10, backgroundColor: '#4f46e5', alignItems: 'center' }}>
                            <Text style={{ color: '#ffffff', fontSize: 13, fontWeight: '700' }}>ยืนยันฉาก</Text>
                        </Pressable>
                    </View>
                </View>
            </Modal>
        </View>
    )
}

function GuestRow(props: { title: string; subtitle: string; active: boolean; onPress: () => void }) {
    const { title, subtitle, active, onPress } = props
    return (
        <Pressable
            onPress={onPress}
            style={{
                padding: 11,
                borderRadius: 11,
                backgroundColor: active ? '#312e81' : '#1e293b',
                borderWidth: 1,
                borderColor: active ? '#818cf8' : '#334155',
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
            }}>
            <View style={{ flex: 1 }}>
                <Text style={{ color: '#f8fafc', fontSize: 13, fontWeight: '700' }}>{title}</Text>
                <Text style={{ color: '#cbd5e1', fontSize: 11 }} numberOfLines={2}>
                    {subtitle}
                </Text>
            </View>
            <Text style={{ color: active ? '#c7d2fe' : '#94a3b8', fontSize: 11, fontWeight: '700' }}>
                {active ? 'อยู่ในฉาก ✓' : '+ ดึงเข้า'}
            </Text>
        </Pressable>
    )
}
`)

writeFile('lib/whif/WhifChoices.tsx', `import { Pressable, Text, View } from 'react-native'
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller'
import Animated, { useAnimatedStyle } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useChatGenerating } from '@lib/engine/generation/hooks'
import { submitMessage } from '@lib/engine/Inference'
import { useChatControlLayoutState } from '@lib/state/components/ChatControls'
import { useChatState } from '@lib/state/chat/state'

import { useWhifStore } from './store'

/** ปุ่มตัวเลือกต่อเรื่องท้ายคำตอบ (กดแล้วส่งเป็นข้อความของผู้ใช้ทันที) */
export default function WhifChoices() {
    const chatId = useChatState((s) => s.id)
    const roomId = String(chatId ?? 'default-chat')
    const choices = useWhifStore((s) => s.rooms[roomId]?.choices)
    const enabled = useWhifStore((s) => s.rooms[roomId]?.choicesEnabled !== false)
    const clearChoices = useWhifStore((s) => s.clearChoices)
    const inputHeight = useChatControlLayoutState((s) => s.inputHeight)
    const generating = useChatGenerating(typeof chatId === 'number' ? chatId : undefined)
    const insets = useSafeAreaInsets()
    const { height } = useReanimatedKeyboardAnimation()

    // ลอยอยู่เหนือช่องพิมพ์เสมอ ขยับตามคีย์บอร์ดเหมือนหน้าแชท
    const animatedStyle = useAnimatedStyle(() => {
        const keyboard = Math.max(0, -height.value)
        return { bottom: Math.max(insets.bottom, keyboard) + 4 + inputHeight + 8 }
    })

    if (typeof chatId !== 'number' || !enabled || generating || !choices || choices.length === 0) return null

    const pick = (text: string) => {
        clearChoices(chatId)
        void submitMessage(chatId, { text })
    }

    return (
        <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', left: 10, right: 10, zIndex: 50 }, animatedStyle]}>
            <View style={{ gap: 6 }}>
                {choices.map((text, i) => (
                    <Pressable
                        key={i + text}
                        onPress={() => pick(text)}
                        style={{
                            backgroundColor: 'rgba(30, 27, 75, 0.94)',
                            borderWidth: 1,
                            borderColor: '#818cf8',
                            borderRadius: 12,
                            paddingHorizontal: 12,
                            paddingVertical: 9,
                        }}>
                        <Text style={{ color: '#e0e7ff', fontSize: 13 }} numberOfLines={3}>
                            {text}
                        </Text>
                    </Pressable>
                ))}
                <Pressable onPress={() => clearChoices(chatId)} style={{ alignSelf: 'flex-end', paddingVertical: 2, paddingHorizontal: 6 }}>
                    <Text style={{ color: '#94a3b8', fontSize: 11 }}>ซ่อนตัวเลือก ✕</Text>
                </Pressable>
            </View>
        </Animated.View>
    )
}
`)

writeFile('lib/whif/WhifTraitCard.tsx', `import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'

import type { CharacterCard } from '@lib/state/characters'

import { useWhifStore } from './store'
import { WHIF_TRAIT_COUNT } from './traits'

const TRAIT_MARKER = /\\n?\\[นิสัยเริ่มต้น:[^\\]]*\\]/g

type Props = {
    characterId: number | string
    card: CharacterCard
    onChange: (card: CharacterCard) => void
}

export default function WhifTraitCard({ characterId, card, onChange }: Props) {
    const [includeNsfw, setIncludeNsfw] = useState(true)
    const safeId = String(characterId || 'draft-char')
    const persona = useWhifStore((s) => s.personas[safeId])
    const randomizePersona = useWhifStore((s) => s.randomizePersona)

    const handleRandomize = () => {
        const profile = randomizePersona(safeId, card?.name || 'ตัวละคร', includeNsfw)
        const line = '[นิสัยเริ่มต้น: ' + profile.traits.join(', ') + ' (' + profile.ageText + ' เป็นผู้ใหญ่, ปฏิเสธได้)]'
        const baseDesc = String(card?.description ?? '').replace(TRAIT_MARKER, '').trimEnd()
        onChange({ ...card, description: baseDesc ? baseDesc + '\\n' + line : line })
    }

    return (
        <View
            style={{
                marginHorizontal: 16,
                padding: 14,
                borderRadius: 14,
                backgroundColor: '#0f172a',
                borderWidth: 1,
                borderColor: '#334155',
                gap: 10,
            }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ color: '#f8fafc', fontSize: 14, fontWeight: '700' }}>
                    Whif AI • สุ่มนิสัยและค่าเริ่มต้น
                </Text>
                <Pressable
                    onPress={() => setIncludeNsfw((v) => !v)}
                    style={{
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 8,
                        backgroundColor: includeNsfw ? '#881337' : '#1e293b',
                        borderWidth: 1,
                        borderColor: includeNsfw ? '#fb7185' : '#475569',
                    }}>
                    <Text style={{ color: '#ffffff', fontSize: 11, fontWeight: '700' }}>
                        {includeNsfw ? 'โหมด NSFW: เปิด' : 'โหมด NSFW: ปิด'}
                    </Text>
                </Pressable>
            </View>

            <Pressable
                onPress={handleRandomize}
                style={{ paddingVertical: 10, borderRadius: 10, backgroundColor: '#4f46e5', alignItems: 'center' }}>
                <Text style={{ color: '#ffffff', fontSize: 13, fontWeight: '700' }}>สุ่มนิสัยใหม่</Text>
            </Pressable>

            <Text style={{ color: '#cbd5e1', fontSize: 12, lineHeight: 17 }}>
                {persona && persona.traits.length > 0
                    ? 'นิสัยปัจจุบัน: ' + persona.traits.join(', ') + ' • ' + persona.ageText + ' (แนบเข้าท้าย Description แล้ว กด Save เพื่อบันทึก)'
                    : 'กด "สุ่มนิสัยใหม่" เพื่อสุ่มนิสัย อายุ และค่าตั้งต้นให้ตัวละครนี้ (มี ' + WHIF_TRAIT_COUNT + ' แบบ)'}
            </Text>
        </View>
    )
}
`)

writeFile('app/chat.tsx', `import { View } from 'react-native'

import ChatScreen from '@screens/ChatScreen'

import WhifChoices from '@lib/whif/WhifChoices'
import WhifSceneHeader from '@lib/whif/WhifSceneHeader'

export default function ChatRoute() {
    return (
        <View style={{ flex: 1 }}>
            <ChatScreen />
            <WhifChoices />
            <WhifSceneHeader />
        </View>
    )
}
`)

// ---- ไฟล์ระบบสลับผู้พูด (ฝังในสคริปต์นี้ ไม่ต้องอัปโหลดแยก) ----
writeFile('lib/whif/whifSpeaker.ts', "// สลับผู้พูดอัตโนมัติ: เมื่อผู้ใช้พูดถึงตัวละครที่ดึงมาจากคลัง คำตอบจะเป็นของตัวละครนั้น (ใช้การ์ดและชื่อของเขาเอง)\nimport { statusLine } from './logic'\nimport type { WhifDialoguePct, WhifStatusMap, WhifTone } from './types'\n\nexport type SpeakerGuest = {\n    id: string\n    name: string\n    libraryId?: number\n    terms: string[]\n}\n\nexport type SpeakerOverride = { chatId: string; guestId: string } | null\n\nlet override: SpeakerOverride = null\n/** ผู้พูดล่าสุดของแต่ละแชท (guest id หรือ 'main') เก็บในหน่วยความจำ ใช้ต่อบทสนทนาเมื่อผู้ใช้ไม่เอ่ยชื่อใคร */\nconst lastSpeaker: Record<string, string> = {}\n/** ถ้าเป็นเทิร์นของผู้ร่วมฉาก จะจำไว้จนกว่าจะอ่านแท็กตอนเซฟคำตอบ */\nlet pendingGuestTurn: { chatId: string; guestId: string; guestName: string } | null = null\n\nexport const setSpeakerOverride = (o: SpeakerOverride) => {\n    override = o\n}\nexport const getSpeakerOverride = () => override\nexport const getLastSpeaker = (chatId: string) => lastSpeaker[chatId]\nexport const setLastSpeaker = (chatId: string, id: string) => {\n    lastSpeaker[chatId] = id\n}\nexport const setPendingGuestTurn = (v: typeof pendingGuestTurn) => {\n    pendingGuestTurn = v\n}\nexport const takePendingGuestTurn = (chatId: string) => {\n    const p = pendingGuestTurn\n    if (p && p.chatId === chatId) {\n        pendingGuestTurn = null\n        return p\n    }\n    return null\n}\n\n/** ตัดวรรณยุกต์/ไม้ไต่คู้/การันต์และช่องว่าง เพื่อจับชื่อได้แม้พิมพ์ไม่ตรงเป๊ะ */\nexport const normName = (t: string) =>\n    String(t ?? '')\n        .toLowerCase()\n        .replace(/[\\u0E47-\\u0E4E]/g, '')\n        .replace(/\\s+/g, '')\n\n/**\n * หาว่าข้อความของผู้ใช้เอ่ยถึงใครก่อน\n * คืน 'main' ถ้าเอ่ยตัวหลักก่อน, guest ถ้าเอ่ยผู้ร่วมฉาก (เฉพาะที่ดึงจากคลัง), 'none' ถ้าไม่เอ่ยใครเลย\n */\nexport function pickSpeaker(\n    mainName: string,\n    guests: SpeakerGuest[],\n    text: string\n): { kind: 'main' } | { kind: 'guest'; guest: SpeakerGuest } | { kind: 'none' } {\n    const t = normName(text)\n    if (!t) return { kind: 'none' }\n    let best: { pos: number; who: SpeakerGuest | 'main' } | null = null\n    const consider = (pos: number, who: SpeakerGuest | 'main') => {\n        if (pos < 0) return\n        if (!best || pos < best.pos) best = { pos, who }\n    }\n    const mainTerm = normName(mainName)\n    if (mainTerm.length >= 2) consider(t.indexOf(mainTerm), 'main')\n    for (const g of guests) {\n        if (g.libraryId === undefined) continue\n        for (const term of g.terms) {\n            if (term.length >= 2) consider(t.indexOf(term), g)\n        }\n    }\n    const found = best as { pos: number; who: SpeakerGuest | 'main' } | null\n    if (!found) return { kind: 'none' }\n    return found.who === 'main' ? { kind: 'main' } : { kind: 'guest', guest: found.who }\n}\n\nconst TONE_LINE: Record<WhifTone, string> = {\n    auto: '',\n    hl: 'แนวเรื่อง: โรแมนซ์ชาย-หญิง (HL)',\n    bl: 'แนวเรื่อง: โรแมนซ์ชาย-ชาย (BL)',\n    gl: 'แนวเรื่อง: โรแมนซ์หญิง-หญิง (GL)',\n}\n\nconst RATIO_LINE: Record<WhifDialoguePct, string> = {\n    90: 'เน้นบทพูดต่อเนื่อง แทบไม่บรรยาย แทรกท่าทางสั้นๆ ไม่เกิน 1 ประโยคต่อช่วง',\n    70: 'บทพูดเป็นหลัก คำบรรยายสั้นๆ ห้ามบรรยายยาวติดกันเกิน 2 ประโยค',\n    50: 'บทพูดกับคำบรรยายสัดส่วนพอๆ กัน',\n    30: 'เน้นบรรยายความรู้สึกและบรรยากาศแบบนิยาย แทรกบทพูดสั้นๆ',\n}\n\nexport type GuestTurnInput = {\n    guestName: string\n    mainName: string\n    otherNames: string[]\n    values: WhifStatusMap\n    tone: WhifTone\n    dialoguePct: WhifDialoguePct\n    choicesEnabled: boolean\n}\n\n/** บล็อกที่ต่อท้าย description ของการ์ดผู้ร่วมฉาก (ส่วนที่แทบไม่เปลี่ยน) และบล็อกค่าสถานะที่ต่อท้ายข้อความผู้ใช้ */\nexport function buildGuestTurnBlocks(p: GuestTurnInput): { staticBlock: string; tail: string } {\n    const others = [p.mainName, ...p.otherNames].filter(Boolean)\n    const lines: string[] = []\n    lines.push(\n        '[ฉากนี้มีหลายตัวละคร: คุณคือ ' +\n            p.guestName +\n            ' อยู่กับผู้ใช้และ ' +\n            others.join(', ') +\n            ' ตอนนี้ถึงตาคุณตอบ เขียนเฉพาะบทพูด ท่าทาง และความรู้สึกของ ' +\n            p.guestName +\n            ' เท่านั้น ห้ามเขียนบทพูด ความคิด หรือการกระทำของ ' +\n            others.join(' หรือ ') +\n            ' และห้ามเขียนแทนผู้ใช้ ห้ามขึ้นต้นด้วยชื่อตัวเอง ทุกตัวละครเป็นผู้ใหญ่ 18+ ปฏิเสธได้ตามความรู้สึก]'\n    )\n    lines.push(\n        '[รัก=ผูกพันอบอุ่น, หลงใหล=ติดพันอยากครอบครอง, ไว้ใจ=เปิดใจ, ชื่นชอบ=ถูกใจเอ็นดู, รังเกียจ=ไม่ชอบ, กลัว=หวาดระแวง ให้แสดงออกสอดคล้องกับระดับค่าความรู้สึกของ ' +\n            p.guestName +\n            ' ที่มีต่อผู้ใช้ ตอบเป็นภาษาไทยทันที ห้ามเขียนวิเคราะห์หรือ thinking]'\n    )\n    const style = [\n        TONE_LINE[p.tone],\n        'สัดส่วนการเขียน บทพูดประมาณ ' + p.dialoguePct + '% คำบรรยายประมาณ ' + (100 - p.dialoguePct) + '%: ' + RATIO_LINE[p.dialoguePct],\n    ]\n        .filter(Boolean)\n        .join(' | ')\n    lines.push('[' + style + ']')\n    lines.push('[ความยาวคำตอบ: ตอบกระชับ 2-3 ย่อหน้า รวมไม่เกินประมาณ 150 คำ จบประโยคและจบย่อหน้าให้สมบูรณ์]')\n    const tagParts = [\n        'ท้ายข้อความต้องมีแท็กสรุปผลของเทิร์นนี้ รูปแบบ <<@' +\n            p.guestName +\n            ':ชื่อค่า+จำนวน|ชื่อค่า-จำนวน>> จำนวน 1-5 ชื่อค่าใช้ได้เฉพาะ รัก/หลงใหล/ไว้ใจ/ชื่นชอบ/รังเกียจ/กลัว เช่น <<@' +\n            p.guestName +\n            ':รัก+2|กลัว-1>> ถ้าไม่มีอะไรเปลี่ยนใช้ <<@' +\n            p.guestName +\n            ':ไม่เปลี่ยน>>',\n    ]\n    if (p.choicesEnabled) {\n        tagParts.push(\n            'จากนั้นปิดท้ายด้วย <<ตัวเลือก: ข้อ 1 | ข้อ 2 | ข้อ 3>> เป็นสิ่งที่ผู้ใช้พูดหรือทำต่อได้ ข้อละไม่เกิน 1 ประโยค'\n        )\n    }\n    tagParts.push('ห้ามอธิบายแท็ก')\n    lines.push('[' + tagParts.join(' ') + ']')\n\n    const tail = '[ความรู้สึกของ ' + p.guestName + ' ต่อผู้ใช้ตอนนี้ (0-100): ' + statusLine(p.values) + ']'\n    return { staticBlock: lines.join('\\n'), tail }\n}\n")
writeFile('lib/whif/whifSpeakerGlue.ts', "// จุดเชื่อมระหว่าง ChatterUI กับระบบสลับผู้พูด (ไฟล์นี้เรียก store ได้ แต่ store ไม่เรียกไฟล์นี้ เพื่อเลี่ยง import วนกัน)\nimport { Characters } from '@lib/state/characters'\n\nimport { cleanWhifReplyText, matchGuest, parseWhifTags, type TagChange } from './logic'\nimport { processWhifModelReply, setWhifTailOverride, useWhifStore, withWhifScene } from './store'\nimport { WHIF_STATUS_TH } from './types'\nimport {\n    buildGuestTurnBlocks,\n    getLastSpeaker,\n    getSpeakerOverride,\n    normName,\n    pickSpeaker,\n    setLastSpeaker,\n    setPendingGuestTurn,\n    setSpeakerOverride,\n    takePendingGuestTurn,\n} from './whifSpeaker'\n\nconst safeId = (chatId: number | string) => String(chatId ?? 'default-chat')\n\nfunction roomOf(chatId: number | string) {\n    return useWhifStore.getState().rooms[safeId(chatId)]\n}\n\n/** เรียกก่อนสร้างคำตอบของข้อความใหม่: เลือกผู้พูดจากสิ่งที่ผู้ใช้พิมพ์ (เอ่ยชื่อ/คำเรียกของใคร คนนั้นตอบ) */\nexport function setWhifSpeakerFromText(chatId: number | string, text: string): void {\n    try {\n        const safe = safeId(chatId)\n        const room = roomOf(chatId)\n        setPendingGuestTurn(null)\n        if (!room || room.guests.length === 0) {\n            setSpeakerOverride(null)\n            return\n        }\n        const terms = (g: (typeof room.guests)[number]) =>\n            [g.name, ...(g.aliases ?? [])].map(normName).filter(Boolean)\n        const picked = pickSpeaker(\n            room.mainName,\n            room.guests.map((g) => ({ id: g.id, name: g.name, libraryId: g.libraryId, terms: terms(g) })),\n            text\n        )\n        let who = 'main'\n        if (picked.kind === 'guest') who = picked.guest.id\n        else if (picked.kind === 'none') who = getLastSpeaker(safe) ?? 'main'\n        const usable = room.guests.some((g) => g.id === who && g.libraryId !== undefined)\n        if (who !== 'main' && usable) {\n            setSpeakerOverride({ chatId: safe, guestId: who })\n            setLastSpeaker(safe, who)\n        } else {\n            setSpeakerOverride(null)\n            setLastSpeaker(safe, 'main')\n        }\n    } catch {\n        setSpeakerOverride(null)\n    }\n}\n\n/** สร้างข้อความซ้ำ/ต่อข้อความเดิม: ใช้ผู้พูดตามชื่อที่หัวข้อความนั้น */\nexport function setWhifSpeakerForSwipe(chatId: number | string, swipeId: number, messages: any[]): void {\n    try {\n        const safe = safeId(chatId)\n        const room = roomOf(chatId)\n        setPendingGuestTurn(null)\n        const msg = (messages ?? []).find(\n            (m) => Array.isArray(m?.swipes) && m.swipes.some((s: any) => s?.id === swipeId)\n        )\n        if (!room || !msg || msg.is_user) {\n            setSpeakerOverride(null)\n            return\n        }\n        const n = normName(String(msg.name ?? ''))\n        const guest = room.guests.find((g) => g.libraryId !== undefined && normName(g.name) === n)\n        setSpeakerOverride(guest ? { chatId: safe, guestId: guest.id } : null)\n    } catch {\n        setSpeakerOverride(null)\n    }\n}\n\nexport function clearWhifSpeakerOverride(): void {\n    setSpeakerOverride(null)\n}\n\n/** ถ้าเทิร์นนี้เป็นของผู้ร่วมฉาก คืนการ์ดของเขาแทนการ์ดตัวหลัก (ชื่อ macro {{char}} และชื่อข้อความจะเป็นของเขา) */\nexport function resolveWhifSpeakerCard<T>(chatId: number | string, mainCard: T): T {\n    try {\n        const sp = getSpeakerOverride()\n        const safe = safeId(chatId)\n        if (!sp || sp.chatId !== safe) return mainCard\n        const guest = roomOf(chatId)?.guests.find((g) => g.id === sp.guestId)\n        if (!guest || guest.libraryId === undefined) return mainCard\n        const card = Characters.db.live.card(guest.libraryId).sync()\n        if (!card) return mainCard\n        setPendingGuestTurn({ chatId: safe, guestId: guest.id, guestName: guest.name })\n        return card as unknown as T\n    } catch {\n        return mainCard\n    }\n}\n\n/** ใส่บล็อกฉากของผู้ร่วมฉากที่กำลังพูด (ถ้าไม่ใช่เทิร์นของผู้ร่วมฉาก ใช้บล็อกตัวหลักตามเดิม) */\nexport function withWhifSceneForSpeaker<T>(chatId: number | string, character: T): T {\n    try {\n        const sp = getSpeakerOverride()\n        const c = character as any\n        const room = roomOf(chatId)\n        const guest = sp && sp.chatId === safeId(chatId) ? room?.guests.find((g) => g.id === sp.guestId) : undefined\n        if (room && guest && c && typeof c === 'object' && normName(String(c.name ?? '')) === normName(guest.name)) {\n            const blocks = buildGuestTurnBlocks({\n                guestName: guest.name,\n                mainName: room.mainName,\n                otherNames: room.guests.filter((g) => g.id !== guest.id).map((g) => g.name),\n                values: guest.values,\n                tone: room.tone,\n                dialoguePct: room.dialoguePct,\n                choicesEnabled: room.choicesEnabled,\n            })\n            setWhifTailOverride(blocks.tail, guest.name)\n            const desc = typeof c.description === 'string' ? c.description : ''\n            return {\n                ...c,\n                description: desc ? desc + '\\n\\n' + blocks.staticBlock : blocks.staticBlock,\n            } as T\n        }\n    } catch {\n        // ตกไปใช้บล็อกตัวหลัก\n    }\n    return withWhifScene(chatId, character)\n}\n\nconst tagText = (changes: TagChange[]) =>\n    changes.map((c) => WHIF_STATUS_TH[c.key] + (c.delta < 0 ? '-' : '+') + Math.abs(c.delta)).join('|')\n\n/** แปลงแท็กของเทิร์นผู้ร่วมฉากให้ไปปรับค่าของเขา ไม่ใช่ของตัวหลัก (ตัวหลักไม่ขยับในเทิร์นนี้) */\nfunction rewriteGuestTurnTags(guestName: string, raw: string): string {\n    const parsed = parseWhifTags(raw)\n    const mine = parsed.guests.find((g) => matchGuest([{ name: guestName }], g.name))\n    let changes: TagChange[] = []\n    if (mine) changes = mine.changes\n    else if (parsed.main.length > 0) changes = parsed.main\n    else if (!parsed.noChange && parsed.guests.length === 0)\n        changes = [\n            { key: 'affection', delta: 1 },\n            { key: 'fondness', delta: 1 },\n        ]\n    const out = [cleanWhifReplyText(raw), '<<@' + guestName + ':' + (tagText(changes) || 'ไม่เปลี่ยน') + '>>', '<<ไม่เปลี่ยน>>']\n    if (parsed.choices.length > 0) out.push('<<ตัวเลือก: ' + parsed.choices.join(' | ') + '>>')\n    return out.join(' ')\n}\n\n/** อ่านแท็กตอนเซฟคำตอบ (รู้จักเทิร์นของผู้ร่วมฉาก) */\nexport function processWhifSpeakerReply(chatId: string | number, rawText: string): string {\n    const turn = takePendingGuestTurn(safeId(chatId))\n    if (!turn) return processWhifModelReply(chatId, rawText)\n    try {\n        return processWhifModelReply(chatId, rewriteGuestTurnTags(turn.guestName, String(rawText ?? '')))\n    } catch {\n        return cleanWhifReplyText(String(rawText ?? ''))\n    }\n}\n")
writeFile('lib/whif/whifAvatar.ts', "import { useMemo } from 'react'\n\nimport { Characters } from '@lib/state/characters'\n\nimport { useWhifStore } from './store'\nimport { normName } from './whifSpeaker'\n\n/** รูปโปรไฟล์ของข้อความ: ถ้าชื่อผู้พูดตรงกับผู้ร่วมฉากที่ดึงมาจากคลัง ใช้รูปของเขา ไม่งั้นใช้รูปตัวหลัก */\nexport function useWhifSpeakerImageId(entryName: string, mainImageId: number): number {\n    const libraryId = useWhifStore((s) => {\n        const n = normName(entryName)\n        if (!n) return undefined\n        for (const room of Object.values(s.rooms)) {\n            for (const g of room.guests) {\n                if (g.libraryId !== undefined && normName(g.name) === n) return g.libraryId\n            }\n        }\n        return undefined\n    })\n    return useMemo(() => {\n        if (libraryId === undefined) return mainImageId\n        try {\n            return Characters.db.live.card(libraryId).sync()?.image_id ?? mainImageId\n        } catch {\n            return mainImageId\n        }\n    }, [libraryId, mainImageId])\n}\n")

copyStoryData()

writeFile('lib/whif/autoSampler.ts', `import { and, desc, isNotNull, isNull, notInArray, or } from 'drizzle-orm'

import { db } from '@db/db'
import { model_data } from '@db/schema'
import { SamplerConfigData, SamplerID, Samplers } from '@lib/constants/SamplerData'
import { GGMLType } from '@lib/engine/Local/GGML'
import { useLocalPreferences } from '@lib/engine/Local/preferences'
import { useLocalRuntime } from '@lib/engine/Local/state'

import { getWhifDeviceProfile } from './device'

export type AutoSamplerModel = {
    id: number
    name: string
    params: string
    quantization: string
    file_size: number
    context_length: number
    architecture: string
}

export type AutoSamplerSource = 'loaded' | 'recent' | 'imported'

export type AutoSamplerValues = Partial<Record<SamplerID, number>>

export type AutoSamplerResult = {
    values: AutoSamplerValues
    summary: string
    notes: string[]
    modelName: string
    source: AutoSamplerSource
}

const MODEL_FILTER = () =>
    and(
        notInArray(model_data.architecture, ['clip', 'llava']),
        or(isNull(model_data.model_type), notInArray(model_data.model_type, ['projector', 'mtp_head']))
    )

/** หาโมเดลที่ใช้อยู่ตอนนี้ -> ที่โหลดล่าสุด -> ที่ import เข้ามาล่าสุด */
export async function resolveAutoSamplerModel(): Promise<
    { model: AutoSamplerModel; source: AutoSamplerSource } | undefined
> {
    const loaded = useLocalRuntime.getState().session?.model
    if (loaded) return { model: loaded, source: 'loaded' }

    const recent = await db.query.model_data.findFirst({
        where: and(isNotNull(model_data.last_loaded_at), MODEL_FILTER()),
        orderBy: [desc(model_data.last_loaded_at), desc(model_data.id)],
    })
    if (recent) return { model: recent, source: 'recent' }

    const imported = await db.query.model_data.findFirst({
        where: MODEL_FILTER(),
        orderBy: [desc(model_data.create_date), desc(model_data.id)],
    })
    if (imported) return { model: imported, source: 'imported' }
    return undefined
}

// ค่า bits-per-weight โดยประมาณของแต่ละ quantization (ใช้ประเมินว่าโมเดลถูกบีบมากแค่ไหน)
function bitsPerWeight(quantization: string): number | undefined {
    const q = parseInt(quantization)
    switch (q) {
        case GGMLType.LLAMA_FTYPE_ALL_F32:
            return 32
        case GGMLType.LLAMA_FTYPE_MOSTLY_F16:
        case GGMLType.LLAMA_FTYPE_MOSTLY_BF16:
            return 16
        case GGMLType.LLAMA_FTYPE_MOSTLY_Q8_0:
        case GGMLType.LLAMA_FTYPE_MOSTLY_F8_E4M3:
            return 8.5
        case GGMLType.LLAMA_FTYPE_MOSTLY_Q6_K:
            return 6.6
        case GGMLType.LLAMA_FTYPE_MOSTLY_Q5_0:
        case GGMLType.LLAMA_FTYPE_MOSTLY_Q5_1:
        case GGMLType.LLAMA_FTYPE_MOSTLY_Q5_K_S:
        case GGMLType.LLAMA_FTYPE_MOSTLY_Q5_K_M:
            return 5.5
        case GGMLType.LLAMA_FTYPE_MOSTLY_Q4_0:
        case GGMLType.LLAMA_FTYPE_MOSTLY_Q4_1:
        case GGMLType.LLAMA_FTYPE_MOSTLY_Q4_K_S:
        case GGMLType.LLAMA_FTYPE_MOSTLY_Q4_K_M:
        case GGMLType.LLAMA_FTYPE_MOSTLY_IQ4_NL:
        case GGMLType.LLAMA_FTYPE_MOSTLY_IQ4_XS:
        case GGMLType.LLAMA_FTYPE_MOSTLY_MXFP4_MOE:
        case GGMLType.LLAMA_FTYPE_MOSTLY_NVFP4:
            return 4.6
        case GGMLType.LLAMA_FTYPE_MOSTLY_Q3_K_S:
        case GGMLType.LLAMA_FTYPE_MOSTLY_Q3_K_M:
        case GGMLType.LLAMA_FTYPE_MOSTLY_Q3_K_L:
        case GGMLType.LLAMA_FTYPE_MOSTLY_IQ3_XS:
        case GGMLType.LLAMA_FTYPE_MOSTLY_IQ3_XXS:
        case GGMLType.LLAMA_FTYPE_MOSTLY_IQ3_S:
        case GGMLType.LLAMA_FTYPE_MOSTLY_IQ3_M:
            return 3.4
        case GGMLType.LLAMA_FTYPE_MOSTLY_Q2_K:
        case GGMLType.LLAMA_FTYPE_MOSTLY_Q2_K_S:
        case GGMLType.LLAMA_FTYPE_MOSTLY_Q2_0:
        case GGMLType.LLAMA_FTYPE_MOSTLY_IQ2_XXS:
        case GGMLType.LLAMA_FTYPE_MOSTLY_IQ2_XS:
        case GGMLType.LLAMA_FTYPE_MOSTLY_IQ2_S:
        case GGMLType.LLAMA_FTYPE_MOSTLY_IQ2_M:
            return 2.6
        case GGMLType.LLAMA_FTYPE_MOSTLY_IQ1_S:
        case GGMLType.LLAMA_FTYPE_MOSTLY_IQ1_M:
        case GGMLType.LLAMA_FTYPE_MOSTLY_TQ1_0:
        case GGMLType.LLAMA_FTYPE_MOSTLY_TQ2_0:
        case GGMLType.LLAMA_FTYPE_MOSTLY_Q1_0:
            return 1.8
        default:
            return undefined
    }
}

/** อ่านขนาดโมเดล (หน่วยพันล้านพารามิเตอร์) จาก params / ชื่อไฟล์ / ขนาดไฟล์ */
export function estimateParamsB(
    model: Pick<AutoSamplerModel, 'params' | 'name' | 'file_size'>,
    bpw: number
): number | undefined {
    for (const text of [model.params, model.name]) {
        if (!text) continue
        const moe = text.match(/(\\d+)\\s*x\\s*(\\d+(?:\\.\\d+)?)\\s*b(?![a-z])/i)
        if (moe) return Math.min(70, Number(moe[1]) * Number(moe[2]) * 0.5)
        const b = text.match(/(\\d+(?:\\.\\d+)?)\\s*b(?![a-z])/i)
        if (b && Number(b[1]) > 0) return Number(b[1])
        const m = text.match(/(\\d+(?:\\.\\d+)?)\\s*m(?![a-z])/i)
        if (m && Number(m[1]) > 0) return Number(m[1]) / 1000
    }
    if (model.file_size > 0) return (model.file_size * 8) / (bpw * 1e9)
    return undefined
}

const round = (n: number, step: number) => Math.round(n / step) * step

function clampSampler(id: SamplerID, value: number): number {
    const def = Samplers[id]?.values
    if (!def || (def.type !== 'float' && def.type !== 'integer')) return value
    let v = Math.min(def.max, Math.max(def.min, value))
    if (def.type === 'integer') v = Math.round(v)
    else v = Math.round(v * 100) / 100
    return v
}

export type AutoSamplerInput = {
    model: AutoSamplerModel
    ramMb?: number
    /** context ที่ตั้งไว้สำหรับโหลดโมเดลในเครื่อง */
    configuredContext?: number
}

export function computeAutoSampler(input: AutoSamplerInput): Omit<AutoSamplerResult, 'source'> {
    const { model, ramMb } = input
    const notes: string[] = []

    const bpwKnown = bitsPerWeight(model.quantization)
    const bpw = bpwKnown ?? 4.8
    const paramsB = estimateParamsB(model, bpw) ?? 7
    const fileMb = model.file_size > 0 ? model.file_size / 1048576 : (paramsB * 1000 * bpw) / 8
    const heaviness = ramMb ? fileMb / ramMb : undefined

    // --- ค่าฐานตามขนาดโมเดล: โมเดลเล็กหลุดประเด็น/วนซ้ำง่าย ต้องคุมให้แน่นขึ้น ---
    let temp: number, topP: number, topK: number, minP: number, rep: number, dry: number
    let tier: string
    if (paramsB < 2.5) {
        tier = 'เล็กมาก'
        temp = 0.65; topP = 0.9; topK = 40; minP = 0.06; rep = 1.1; dry = 0.8
    } else if (paramsB < 5.5) {
        tier = 'เล็ก'
        temp = 0.72; topP = 0.92; topK = 40; minP = 0.05; rep = 1.08; dry = 0.8
    } else if (paramsB < 10.5) {
        tier = 'กลาง'
        temp = 0.8; topP = 0.95; topK = 40; minP = 0.04; rep = 1.05; dry = 0.6
    } else if (paramsB < 30) {
        tier = 'ใหญ่'
        temp = 0.85; topP = 0.95; topK = 50; minP = 0.03; rep = 1.03; dry = 0.3
    } else {
        tier = 'ใหญ่มาก'
        temp = 0.9; topP = 0.96; topK = 60; minP = 0.02; rep = 1.02; dry = 0
    }

    // --- quant ต่ำ = ความแม่นยำลด ต้องกดความสุ่มลง ---
    if (bpw < 3.0) {
        temp -= 0.12; minP += 0.03; rep += 0.02
        notes.push('quant ต่ำมาก (≈' + bpw.toFixed(1) + ' bit) จึงลด temperature และเพิ่ม min-p เพื่อลดคำเพี้ยน')
    } else if (bpw < 4.0) {
        temp -= 0.06; minP += 0.015
        notes.push('quant ค่อนข้างต่ำ (≈' + bpw.toFixed(1) + ' bit) ปรับให้สุ่มน้อยลงเล็กน้อย')
    } else if (bpw >= 8) {
        temp += 0.03
    }

    // --- ความยาวคำตอบตามแรมและความหนักของโมเดลเทียบกับเครื่อง ---
    let genamt = !ramMb ? 256 : ramMb < 6000 ? 256 : ramMb < 8000 ? 320 : ramMb < 12000 ? 384 : 512
    if (heaviness !== undefined) {
        if (heaviness > 0.6) {
            genamt *= 0.5
            notes.push('โมเดลกินแรมมาก (≈' + Math.round(heaviness * 100) + '% ของแรมเครื่อง) จึงจำกัดความยาวคำตอบ อาจช้า/แอปโดนปิดได้ แนะนำ quant ที่เล็กลง')
        } else if (heaviness > 0.4) {
            genamt *= 0.75
        }
    }
    const ctx = Math.min(
        input.configuredContext && input.configuredContext > 0 ? input.configuredContext : 4096,
        model.context_length > 0 ? model.context_length : 4096
    )
    genamt = Math.max(64, Math.min(round(genamt, 32), Math.floor(ctx / 4)))

    const penaltyRange = Math.max(64, Math.min(256, round(ctx / 16, 32)))

    const values: AutoSamplerValues = {
        [SamplerID.TEMPERATURE]: clampSampler(SamplerID.TEMPERATURE, temp),
        [SamplerID.TOP_P]: clampSampler(SamplerID.TOP_P, topP),
        [SamplerID.TOP_K]: clampSampler(SamplerID.TOP_K, topK),
        [SamplerID.MIN_P]: clampSampler(SamplerID.MIN_P, minP),
        [SamplerID.TYPICAL]: 1,
        [SamplerID.REPETITION_PENALTY]: clampSampler(SamplerID.REPETITION_PENALTY, rep),
        [SamplerID.REPETITION_PENALTY_RANGE]: clampSampler(SamplerID.REPETITION_PENALTY_RANGE, penaltyRange),
        [SamplerID.FREQUENCY_PENALTY]: 0,
        [SamplerID.PRESENCE_PENALTY]: 0,
        [SamplerID.MIROSTAT_MODE]: 0,
        [SamplerID.XTC_PROBABILITY]: 0,
        [SamplerID.DRY_MULTIPLIER]: clampSampler(SamplerID.DRY_MULTIPLIER, dry),
        [SamplerID.DRY_BASE]: 1.75,
        [SamplerID.DRY_ALLOWED_LENGTH]: 2,
        [SamplerID.GENERATED_LENGTH]: clampSampler(SamplerID.GENERATED_LENGTH, genamt),
    }

    const ramText = ramMb ? Math.round(ramMb / 1024) + 'GB' : 'ไม่ทราบแรม'
    const summary =
        model.name +
        ' • ' +
        paramsB.toFixed(paramsB < 10 ? 1 : 0) +
        'B (' +
        tier +
        ')' +
        (bpwKnown ? ' • ≈' + bpwKnown.toFixed(1) + ' bit' : '') +
        ' • แรม ' +
        ramText +
        ' • Temp ' +
        values[SamplerID.TEMPERATURE] +
        ' • Min-P ' +
        values[SamplerID.MIN_P] +
        ' • Rep ' +
        values[SamplerID.REPETITION_PENALTY] +
        ' • Tokens ' +
        values[SamplerID.GENERATED_LENGTH]

    return { values, summary, notes, modelName: model.name }
}

/** คำนวณค่าแนะนำจากโมเดลที่ใช้งาน/นำเข้าอยู่ ณ ตอนนี้ + แรมของเครื่อง */
export async function buildAutoSampler(): Promise<AutoSamplerResult | undefined> {
    const resolved = await resolveAutoSamplerModel()
    if (!resolved) return undefined
    const dev = getWhifDeviceProfile()
    const session = useLocalRuntime.getState().session
    const configuredContext =
        session?.config.context_length ?? useLocalPreferences.getState().config.context_length
    const result = computeAutoSampler({
        model: resolved.model,
        ramMb: dev.ramMb,
        configuredContext,
    })
    return { ...result, source: resolved.source }
}

export function mergeAutoSampler(
    data: SamplerConfigData,
    values: AutoSamplerValues
): SamplerConfigData {
    return { ...data, ...values } as SamplerConfigData
}
`)

patchFile('screens/SamplerManagerScreen/index.tsx', [
    {
        label: "import autoSampler",
        from: "import { saveStringToDownload } from '@lib/utils/File'\n",
        to: "import { saveStringToDownload } from '@lib/utils/File'\nimport { buildAutoSampler, mergeAutoSampler } from '@lib/whif/autoSampler'\n",
        guard: "from '@lib/whif/autoSampler'",
    },
    {
        label: "import ThemedButton",
        from: "import DropdownSheet from '@components/input/DropdownSheet'\n",
        to: "import ThemedButton from '@components/buttons/ThemedButton'\nimport DropdownSheet from '@components/input/DropdownSheet'\n",
        guard: "import ThemedButton from '@components/buttons/ThemedButton'",
    },
    {
        label: "ฟังก์ชัน auto sampler",
        from: "    const samplerList = getSamplerList()\n",
        to:
            "    const handleAutoSampler = async () => {\n        if (appMode !== 'local') {\n            Logger." +
            "errorToast(\n                t('sampler.autoTune.localOnly', {\n                    defaultValue: 'ต" +
            "ั้งค่าอัตโนมัติใช้ได้เฉพาะโหมดโมเดลในเครื่อง (Local)',\n                })\n            )\n         " +
            "   return\n        }\n        try {\n            const result = await buildAutoSampler()\n          " +
            "  if (!result) {\n                Logger.errorToast(\n                    t('sampler.autoTune.noMode" +
            "l', {\n                        defaultValue: 'ยังไม่มีโมเดลในเครื่อง กรุณา import โมเดลก่อน',\n     " +
            "               })\n                )\n                return\n            }\n            const sourc" +
            "eText =\n                result.source === 'loaded'\n                    ? 'โมเดลที่กำลังใช้งาน'\n  " +
            "                  : result.source === 'recent'\n                      ? 'โมเดลที่โหลดล่าสุด'\n      " +
            "                : 'โมเดลที่ import ล่าสุด'\n            Alert.alert({\n                title: t('sam" +
            "pler.autoTune.title', { defaultValue: 'ตั้งค่า Sampler อัตโนมัติ' }),\n                description:\n" +
            "                    'อ้างอิงจาก' +\n                    sourceText +\n                    '\\n' +\n " +
            "                   result.summary +\n                    (result.notes.length > 0 ? '\\n\\n' + resul" +
            "t.notes.join('\\n') : '') +\n                    '\\n\\nค่าที่ตั้งไว้ในพรีเซ็ตนี้ (Temp, Top-P/K, Mi" +
            "n-P, Repetition, DRY, ความยาวคำตอบ) จะถูกแทนที่',\n                buttons: [\n                    {" +
            " label: t('common.actions.cancel') },\n                    {\n                        label: t('samp" +
            "ler.autoTune.apply', { defaultValue: 'ใช้ค่านี้' }),\n                        onPress: () => {\n    " +
            "                        updateCurrentConfig({\n                                ...currentConfig,\n  " +
            "                              data: mergeAutoSampler(currentConfig.data, result.values),\n          " +
            "                  })\n                            Logger.infoToast(\n                               " +
            " t('sampler.autoTune.done', {\n                                    defaultValue: 'ตั้งค่า Sampler อั" +
            "ตโนมัติแล้ว',\n                                })\n                            )\n                  " +
            "      },\n                    },\n                ],\n            })\n        } catch (error) {\n   " +
            "         Logger.errorToast(\n                t('sampler.autoTune.failed', { defaultValue: 'ตั้งค่าอั" +
            "ตโนมัติไม่สำเร็จ' }),\n                error\n            )\n        }\n    }\n\n    const samplerLi" +
            "st = getSamplerList()\n",
        guard: "const handleAutoSampler",
    },
    {
        label: "เมนู auto sampler",
        from: "                <ContextMenu.Button\n                    label={t('sampler.export')}",
        to:
            "                <ContextMenu.Button\n                    label={t('sampler.autoTune.title', { defaul" +
            "tValue: 'ตั้งค่า Sampler อัตโนมัติ' })}\n                    icon=\"thunderbolt\"\n                 " +
            "   onPress={() => {\n                        handleAutoSampler()\n                    }}\n          " +
            "      />\n                <ContextMenu.Button\n                    label={t('sampler.export')}",
        guard: "icon=\"thunderbolt\"",
    },
    {
        label: "ปุ่ม auto sampler บนหน้า",
        from: "            {samplerList.length !== 0 && currentConfig && (\n",
        to:
            "            {appMode === 'local' && (\n                <View style={{ marginHorizontal: spacing.xl, " +
            "marginBottom: spacing.m }}>\n                    <ThemedButton\n                        label={t('sa" +
            "mpler.autoTune.button', {\n                            defaultValue: 'ตั้งค่าอัตโนมัติตามโมเดลและเคร" +
            "ื่อง',\n                        })}\n                        onPress={handleAutoSampler}\n          " +
            "          />\n                </View>\n            )}\n            {samplerList.length !== 0 && curr" +
            "entConfig && (\n",
        guard: "sampler.autoTune.button",
    },
])

patchFile('lib/engine/generation/inputs.ts', [
    {
        label: 'import whif',
        from: "import { getDataSources } from '../DataSources'\n",
        to: "import { getDataSources } from '../DataSources'\nimport { applyWhifConfigTune, applyWhifSamplerTune } from '@lib/whif/store'\nimport { resolveWhifSpeakerCard, withWhifSceneForSpeaker } from '@lib/whif/whifSpeakerGlue'\n",
        guard: 'withWhifSceneForSpeaker } from',
    },
    {
        label: 'ฉีดสถานะ/คำสั่งแท็กเข้า prompt ของตัวละคร',
        from: '        character: copyInputs(character),',
        to: '        character: withWhifSceneForSpeaker(chatId, copyInputs(character)),',
        guard: 'withWhifSceneForSpeaker(chatId',
    },
    {
        label: 'ใช้การ์ดของผู้พูด (ตัวหลักหรือผู้ร่วมฉาก)',
        from: '    const character = Characters.db.live.card(chat.character_id).sync()',
        to: '    const character = resolveWhifSpeakerCard(chatId, Characters.db.live.card(chat.character_id).sync())',
        guard: 'resolveWhifSpeakerCard(chatId, Characters',
    },
    {
        label: 'auto-tune sampler',
        from: '        samplers: copyInputs(getCurrentSampler()),',
        to: '        samplers: applyWhifSamplerTune(chatId, copyInputs(getCurrentSampler())),',
        guard: 'applyWhifSamplerTune(chatId',
    },
    {
        label: 'auto-tune context',
        regex: /( +)localConfig: (copyInputs\([A-Za-z.]+\.getState\(\)\.config\)),/,
        to: (indent, expr) => indent + 'localConfig: applyWhifConfigTune(chatId, ' + expr + '),',
        guard: 'applyWhifConfigTune(chatId',
    },
])

patchFile('lib/engine/API/ContextBuilder.ts', [
    {
        label: 'import whif tail',
        from: "import { applyMacros, type MacroValues } from '@lib/utils/Macros'\n",
        to: "import { applyMacros, type MacroValues } from '@lib/utils/Macros'\nimport { getWhifTailText } from '@lib/whif/store'\n",
        guard: 'getWhifTailText } from',
    },
    {
        label: 'หาข้อความผู้ใช้ล่าสุด',
        from: '    const contextMessages: ContextMessage[] = []\n',
        to: '    const contextMessages: ContextMessage[] = []\n    const whifLastUserId = [...messages].reverse().find((m) => m.is_user)?.id\n',
        guard: 'whifLastUserId =',
    },
    {
        label: 'ต่อสถานะท้ายข้อความผู้ใช้ล่าสุด',
        from: 'replaceMacros(`${timestamp}${name}${reasoning}${swipe.swipe}`, params.macros),',
        to:
            "replaceMacros(\n                `${timestamp}${name}${reasoning}${swipe.swipe}${message.id === whifL" +
            "astUserId ? getWhifTailText(swipe.swipe) : ''}`,\n                params.macros\n            ),",
        guard: 'getWhifTailText(swipe.swipe)',
    },
])

patchFile('lib/engine/generation/lifecycle.ts', [
    {
        label: 'import whif',
        from: "import { mmkv } from '@lib/storage/MMKV'\n",
        to: "import { mmkv } from '@lib/storage/MMKV'\nimport { cleanWhifReplyText } from '@lib/whif/store'\nimport { processWhifSpeakerReply } from '@lib/whif/whifSpeakerGlue'\n",
        guard: 'processWhifSpeakerReply }',
    },
    {
        label: 'อ่านแท็กสถานะตอนเซฟคำตอบ',
        from: 'updateSwipe(generation.swipeId, generation.text, {',
        to: 'updateSwipe(generation.swipeId, processWhifSpeakerReply(generation.chatId, generation.text), {',
        guard: 'processWhifSpeakerReply(generation.chatId',
    },
    {
        label: 'ตัดแท็กออกจากข้อความแจ้งเตือน',
        from: '                text: generation.text,',
        to: '                text: cleanWhifReplyText(generation.text),',
        guard: 'cleanWhifReplyText(generation.text)',
    },
])

patchFile('lib/engine/Inference.ts', [
    {
        label: 'import ตัวสลับผู้พูด',
        from: "import { Logger } from '../state/Logger'\n",
        to: "import { Logger } from '../state/Logger'\nimport {\n    clearWhifSpeakerOverride,\n    setWhifSpeakerForSwipe,\n    setWhifSpeakerFromText,\n} from '@lib/whif/whifSpeakerGlue'\n",
        guard: 'setWhifSpeakerFromText,',
    },
    {
        label: 'เลือกผู้พูดตอนส่งข้อความใหม่',
        from: '        const inputs = captureGenerationInputs(chatId, mode)\n        await runGenerationTask(',
        to: '        setWhifSpeakerFromText(chatId, input.text)\n        const inputs = captureGenerationInputs(chatId, mode)\n        clearWhifSpeakerOverride()\n        await runGenerationTask(',
        guard: 'setWhifSpeakerFromText(chatId, input.text)',
    },
    {
        label: 'เลือกผู้พูดตอนสร้างข้อความเดิมซ้ำ/ต่อ',
        from: '        const inputs = captureGenerationInputs(context.chat_id, mode)\n',
        to: '        setWhifSpeakerForSwipe(\n            context.chat_id,\n            swipeId,\n            Chats.db.query.chat(context.chat_id)?.messages ?? []\n        )\n        const inputs = captureGenerationInputs(context.chat_id, mode)\n        clearWhifSpeakerOverride()\n',
        guard: 'setWhifSpeakerForSwipe(',
    },
])

patchFile('screens/ChatScreen/ChatWindow/ChatFrame.tsx', [
    {
        label: 'import avatar hook',
        from: "import { Theme } from '@lib/theme/ThemeManager'\n",
        to: "import { Theme } from '@lib/theme/ThemeManager'\nimport { useWhifSpeakerImageId } from '@lib/whif/whifAvatar'\n",
        guard: 'useWhifSpeakerImageId }',
    },
    {
        label: 'รูปโปรไฟล์ตามผู้พูด',
        from: '    const characterImageId = Characters.useCharacterState((state) => state.card?.image_id) ?? 0\n',
        to: '    const mainCharacterImageId =\n        Characters.useCharacterState((state) => state.card?.image_id) ?? 0\n    const characterImageId = useWhifSpeakerImageId(entry.name, mainCharacterImageId)\n',
        guard: 'useWhifSpeakerImageId(entry.name',
    },
])

patchFile('screens/CharacterEditorScreen.tsx', [
    {
        label: 'import WhifTraitCard',
        from: "import { Theme } from '@lib/theme/ThemeManager'\n",
        to: "import { Theme } from '@lib/theme/ThemeManager'\nimport WhifTraitCard from '@lib/whif/WhifTraitCard'\n",
        guard: 'import WhifTraitCard',
    },
    {
        label: 'วางการ์ดสุ่มนิสัย',
        from: 'contentContainerStyle={{ rowGap: 8, paddingBottom: 24 }}>',
        to: 'contentContainerStyle={{ rowGap: 8, paddingBottom: 24 }}>\n                        <WhifTraitCard\n                            characterId={characterId}\n                            card={cardDraft}\n                            onChange={updateCardDraft}\n                        />',
        guard: '<WhifTraitCard',
    },
])

// ---- ชื่อแอป / package / SDK ----
const configPath = ['app.config.ts', 'app.config.js', 'app.config.mjs']
    .map((f) => path.join(upstreamRoot, f))
    .find((p) => fs.existsSync(p))
if (configPath) {
    let cfg = fs.readFileSync(configPath, 'utf8')
    const before = cfg
    const appName = process.env.APP_NAME || 'Whif AI'
    const appPackage = process.env.APP_PACKAGE || 'com.whifai.chat'
    const minSdk = Number(process.env.MIN_SDK || 34)
    const compileSdk = Number(process.env.COMPILE_SDK || 37)
    const targetSdk = Number(process.env.TARGET_SDK || 37)

    cfg = cfg
        .split("'com.Vali98.ChatterUIDev'").join("'" + appPackage + ".dev'")
        .split("'com.Vali98.ChatterUI'").join("'" + appPackage + "'")
        .split("IS_DEV ? 'ChatterUI (DEV)' : 'ChatterUI'").join("IS_DEV ? '" + appName + " (DEV)' : '" + appName + "'")

    if (!cfg.includes('minSdkVersion: ' + minSdk) && cfg.includes('largeHeap: true,')) {
        cfg = cfg.split('largeHeap: true,').join(
            'largeHeap: true,\n                        minSdkVersion: ' + minSdk + ',\n                        compileSdkVersion: ' + compileSdk + ',\n                        targetSdkVersion: ' + targetSdk + ','
        )
    }
    if (cfg === before) console.warn('[WARN] ไม่พบข้อความชื่อแอป/package ใน ' + configPath + ' ชื่อแอปอาจยังเป็น ChatterUI')
    fs.writeFileSync(configPath, cfg, 'utf8')
    console.log('[OK] Customized ' + path.basename(configPath))
} else {
    console.warn('[WARN] ไม่พบ app.config.* ข้ามการตั้งชื่อแอป')
}

// ---- ตัวละครหลายคนตอบต่อกัน ----
patchFile("lib/whif/store.ts", [
    {"label":"ล้างคำสั่งผู้ร่วมฉากตอบก่อน (ใช้ตอนตอบต่อกัน)","from":"/** ใช้ตอนผู้ร่วมฉากเป็นคนตอบ: แทนที่สถานะท้ายข้อความผู้ใช้ด้วยของผู้ร่วมฉากคนนั้น */\n","to":"/** เทิร์นตอบต่อกัน: ลำดับผู้พูดถูกจัดโดยคิวแล้ว จึงไม่ต้องสั่งให้ผู้ร่วมฉากตอบก่อนซ้ำ */\nexport function clearWhifGuestHints() {\n    whifGuests = []\n}\n\n/** ใช้ตอนผู้ร่วมฉากเป็นคนตอบ: แทนที่สถานะท้ายข้อความผู้ใช้ด้วยของผู้ร่วมฉากคนนั้น */\n","guard":"export function clearWhifGuestHints"},
])

patchFile("lib/whif/whifSpeakerGlue.ts", [
    {"label":"import store","from":"import { processWhifModelReply, setWhifTailOverride, useWhifStore, withWhifScene } from './store'\n","to":"import {\n    clearWhifGuestHints,\n    processWhifModelReply,\n    setWhifTailOverride,\n    useWhifStore,\n    withWhifScene,\n} from './store'\n","guard":"clearWhifGuestHints,\n    processWhifModelReply"},
    {"label":"import whifRelay","from":"import { WHIF_STATUS_TH } from './types'\n","to":"import { WHIF_STATUS_TH } from './types'\nimport { dropRelay, getRelay, getWhifRelayStarter, mentionOrder, planRelay, popRelay } from './whifRelay'\n","guard":"from './whifRelay'"},
    {"label":"ล้างคิวเมื่อมีข้อความใหม่","from":"        setPendingGuestTurn(null)\n        if (!room || room.guests.length === 0) {\n","to":"        setPendingGuestTurn(null)\n        dropWhifRelay(safe)\n        if (!room || room.guests.length === 0) {\n","guard":"dropWhifRelay(safe)\n        if (!room || room.guests.length === 0) {"},
    {"label":"วางคิวผู้พูด","from":"        let who = 'main'\n","to":"        planRelayFromText(chatId, room, text)\n        let who = 'main'\n","guard":"planRelayFromText(chatId, room, text)"},
    {"label":"ฟังก์ชันคิวตอบต่อ","from":"export function clearWhifSpeakerOverride(): void {\n","to":"/** วางคิวผู้พูดจากข้อความผู้ใช้: เอ่ยหลายคน -> คนแรกตอบทันที ที่เหลือตอบต่อกันอัตโนมัติ */\nfunction planRelayFromText(chatId: number | string, room: NonNullable<ReturnType<typeof roomOf>>, text: string): void {\n    const safe = safeId(chatId)\n    const speakers = [\n        { id: 'main', terms: [normName(room.mainName)] },\n        ...room.guests\n            .filter((g) => g.libraryId !== undefined)\n            .map((g) => ({ id: g.id, terms: [g.name, ...(g.aliases ?? [])].map(normName).filter(Boolean) })),\n    ]\n    planRelay(safe, mentionOrder(text, speakers))\n}\n\nexport function dropWhifRelay(chatId: number | string): void {\n    dropRelay(safeId(chatId))\n}\n\nconst relayNameOf = (chatId: number | string, id?: string): string | undefined => {\n    if (!id) return undefined\n    const room = roomOf(chatId)\n    if (!room) return undefined\n    return id === 'main' ? room.mainName : room.guests.find((g) => g.id === id)?.name\n}\n\nasync function runWhifRelay(chatId: number | string): Promise<void> {\n    const safe = safeId(chatId)\n    try {\n        const step = popRelay(safe)\n        const name = relayNameOf(chatId, step?.id)\n        const start = getWhifRelayStarter()\n        if (!step || !name || !start) {\n            dropRelay(safe)\n            return\n        }\n        await start(Number(chatId), name)\n    } catch {\n        dropRelay(safe)\n    }\n}\n\n/** เรียกหลังคำตอบหนึ่งเสร็จและเซฟแล้ว: ถ้ายังมีคนรอตอบต่อ ให้เริ่มข้อความถัดไป */\nexport function scheduleWhifRelay(chatId: number | string): void {\n    const safe = safeId(chatId)\n    const st = getRelay(safe)\n    if (!st) return\n    if (st.queue.length === 0) {\n        dropRelay(safe)\n        return\n    }\n    setTimeout(() => {\n        void runWhifRelay(chatId)\n    }, 500)\n}\n\n/** ต่อโน้ตลำดับการตอบท้าย description ของคนที่กำลังจะตอบ และปิดคำสั่ง \"ผู้ร่วมฉากตอบก่อน\" ที่ซ้ำซ้อน */\nfunction withRelayNote<T>(chatId: number | string, character: T): T {\n    try {\n        const st = getRelay(safeId(chatId))\n        const c = character as any\n        if (!st || !c || typeof c !== 'object') return character\n        clearWhifGuestHints()\n        const me = String(c.name ?? '')\n        const prev = relayNameOf(chatId, st.prevId)\n        const others = st.queue.map((id) => relayNameOf(chatId, id)).filter(Boolean) as string[]\n        const lines: string[] = []\n        if (prev) {\n            lines.push(\n                '[ฉากต่อเนื่อง: ' +\n                    prev +\n                    ' เพิ่งพูดไปในข้อความก่อนหน้า ตอนนี้ถึงตา ' +\n                    me +\n                    ' ให้ตอบสนองต่อสิ่งที่ ' +\n                    prev +\n                    ' พูด และตอบเรื่องที่ผู้ใช้ถามด้วยมุมมองของตัวเอง ห้ามพูดซ้ำกับ ' +\n                    prev +\n                    ' ห้ามเขียนแทน ' +\n                    prev +\n                    ']'\n            )\n        }\n        lines.push(\n            '[เขียนเฉพาะบทพูด ท่าทาง และความรู้สึกของ ' +\n                me +\n                ' เท่านั้น' +\n                (others.length > 0 ? ' ' + others.join(', ') + ' จะตอบต่อในข้อความถัดไป' : '') +\n                ' ห้ามเขียนบทพูดหรือการกระทำของคนอื่น]'\n        )\n        const desc = typeof c.description === 'string' ? c.description : ''\n        return { ...c, description: desc ? desc + '\\n\\n' + lines.join('\\n') : lines.join('\\n') } as T\n    } catch {\n        return character\n    }\n}\n\nexport function clearWhifSpeakerOverride(): void {\n","guard":"function planRelayFromText"},
    {"label":"โน้ตลำดับการตอบ","from":"export function withWhifSceneForSpeaker<T>(chatId: number | string, character: T): T {\n","to":"export function withWhifSceneForSpeaker<T>(chatId: number | string, character: T): T {\n    return withRelayNote(chatId, withWhifSceneForSpeakerBase(chatId, character))\n}\n\nfunction withWhifSceneForSpeakerBase<T>(chatId: number | string, character: T): T {\n","guard":"function withWhifSceneForSpeakerBase"},
])

patchFile("lib/engine/generation/lifecycle.ts", [
    {"label":"import relay","from":"import { processWhifSpeakerReply } from '@lib/whif/whifSpeakerGlue'\n","to":"import { dropWhifRelay, processWhifSpeakerReply, scheduleWhifRelay } from '@lib/whif/whifSpeakerGlue'\n","guard":"import { dropWhifRelay, processWhifSpeakerReply, scheduleWhifRelay } from '@lib/whif/whifSpeakerGlue'"},
    {"label":"เริ่มคนถัดไปตอบต่อ","from":"    const context = db.query.swipeContext(generation.swipeId)\n","to":"    if (saved && !preserveOriginal && reason === 'completed') scheduleWhifRelay(generation.chatId)\n    else dropWhifRelay(generation.chatId)\n    const context = db.query.swipeContext(generation.swipeId)\n","guard":"if (saved && !preserveOriginal && reason === 'completed') scheduleWhifRelay"},
])

patchFile("lib/engine/Inference.ts", [
    {"label":"import relay starter","from":"} from '@lib/whif/whifSpeakerGlue'\n","to":"} from '@lib/whif/whifSpeakerGlue'\nimport { registerWhifRelayStarter } from '@lib/whif/whifRelay'\n","guard":"from '@lib/whif/whifRelay'"},
    {"label":"ลงทะเบียนตัวเริ่มข้อความถัดไป","from":"const startGenerationTask = async (generationId: number) => {\n","to":"// ตัวละครคนถัดไปตอบต่อ: สร้างข้อความว่างที่ใช้ชื่อคนนั้น (ใช้เลือกการ์ดผู้พูด) แล้วสั่งสร้างคำตอบ\nregisterWhifRelayStarter(async (chatId, speakerName) => {\n    let swipeId: number | undefined\n    for (let attempt = 0; attempt < 4 && swipeId === undefined; attempt++) {\n        try {\n            const message = await Chats.actions.createMessage(chatId, {\n                name: speakerName,\n                is_user: false,\n                text: '',\n            })\n            swipeId = message.swipes.find((item) => item.active)?.id\n            break\n        } catch (error) {\n            if (attempt === 3) {\n                Logger.stackTrace(error)\n                return\n            }\n            await new Promise((resolve) => setTimeout(resolve, 700))\n        }\n    }\n    if (swipeId === undefined) return\n    try {\n        await generateResponse(swipeId)\n    } catch (error) {\n        Logger.stackTrace(error)\n    }\n})\n\nconst startGenerationTask = async (generationId: number) => {\n","guard":"registerWhifRelayStarter(async"},
])

patchFile("lib/whif/WhifSceneHeader.tsx", [
    {"label":"import relay store","from":"import { useDirectorStore } from './storyDirector'\n","to":"import { useDirectorStore } from './storyDirector'\nimport { useWhifRelayStore } from './whifRelay'\n","guard":"from './whifRelay'"},
    {"label":"hook relay","from":"    const nudgeNow = useDirectorStore((s) => s.nudgeNow)\n","to":"    const nudgeNow = useDirectorStore((s) => s.nudgeNow)\n    const relayEnabled = useWhifRelayStore((s) => s.enabled)\n    const setRelayEnabled = useWhifRelayStore((s) => s.setEnabled)\n","guard":"const setRelayEnabled"},
    {"label":"ปุ่มเปิดปิดตอบต่อกัน","from":"                        <Pressable\n                            onPress={() => setDirectorEnabled(!directorEnabled)}","to":"                        <Pressable\n                            onPress={() => setRelayEnabled(!relayEnabled)}\n                            style={actionBtn(relayEnabled ? '#312e81' : '#334155', relayEnabled ? '#818cf8' : '#475569')}>\n                            <Text style={{ color: '#f8fafc', fontSize: 11, fontWeight: '700' }}>\n                                {relayEnabled ? 'เอ่ยหลายคน ให้ตอบต่อกันทันที: เปิด' : 'เอ่ยหลายคน ให้ตอบต่อกันทันที: ปิด'}\n                            </Text>\n                        </Pressable>\n\n                        <Pressable\n                            onPress={() => setDirectorEnabled(!directorEnabled)}","guard":"setRelayEnabled(!relayEnabled)"},
])

console.log('[DONE] Whif AI patch completed.')
