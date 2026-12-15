
import type { DayPart, StoryIdea, StoryKind } from './storyIdeas'
import type { WhifStatusKey } from './types'

export const SOFT = { aversion: 35, fear: 35 } as const

type Status = Partial<Record<WhifStatusKey, number>>
export type RowOpts = { min?: Status; max?: Status }

/**
 * แถวข้อมูลแบบย่อ: [id, ชื่อสั้น, คำสั่งให้โมเดล, ช่วงเวลา, เงื่อนไขค่าสถานะ]
 * ช่วงเวลา: m=เช้า a=บ่าย e=เย็น n=ดึก (เว้นว่าง = ได้ทุกช่วง)
 */
export type Row = [id: string, label: string, text: string, when?: string, opts?: RowOpts]

const PART: Record<string, DayPart> = { m: 'morning', a: 'afternoon', e: 'evening', n: 'night' }

export function build(kind: StoryKind, prefix: string, rows: Row[], base?: RowOpts): StoryIdea[] {
    return rows.map(([id, label, text, when, opts]) => {
        const idea: StoryIdea = { id: prefix + '_' + id, label, kind, text }
        if (when) idea.when = when.split('').map((c) => PART[c]).filter(Boolean)
        const min = { ...(base?.min ?? {}), ...(opts?.min ?? {}) }
        const max = { ...(base?.max ?? {}), ...(opts?.max ?? {}) }
        if (Object.keys(min).length) idea.min = min
        if (Object.keys(max).length) idea.max = max
        return idea
    })
}
