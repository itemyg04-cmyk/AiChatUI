// รันหลัง apply-whif-app.mjs: ติดตั้งคลังเหตุการณ์ 600 อัน + สวิตช์ 18+ โดยไม่ต้องแก้ apply-whif-app.mjs
// ใช้: node scripts/apply-whif-story.mjs upstream
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const upstreamRoot = process.argv[2] || 'upstream'
const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'whif-story')

function must(cond, msg) {
    if (!cond) throw new Error(msg)
}

// 1) คัดลอกไฟล์ข้อมูลทั้งหมดไป lib/whif/ (storyDirector.ts จะทับตัวเดิม)
const files = fs.readdirSync(dataDir).filter((f) => f.endsWith('.ts'))
must(files.length > 0, 'ไม่พบไฟล์ .ts ใน ' + dataDir)
for (const f of files) {
    const dest = path.join(upstreamRoot, 'lib/whif', f)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, fs.readFileSync(path.join(dataDir, f), 'utf8'), 'utf8')
    console.log('[OK] Wrote lib/whif/' + f)
}

// helper: แก้ข้อความแบบต้องเจอ anchor 1 ที่เท่านั้น (ถ้าแก้แล้วจะข้าม)
function patch(rel, guard, from, to) {
    const abs = path.join(upstreamRoot, rel)
    must(fs.existsSync(abs), 'ไม่พบไฟล์ ' + rel + ' (ต้องรัน apply-whif-app.mjs ที่มี story director ก่อน)')
    let t = fs.readFileSync(abs, 'utf8')
    if (t.includes(guard)) return console.log('[SKIP] ' + rel + ' (' + guard + ') patched already')
    const n = t.split(from).length - 1
    must(n === 1, rel + ': anchor เจอ ' + n + ' ที่ (ต้อง 1): ' + from.slice(0, 60))
    fs.writeFileSync(abs, t.replace(from, () => to), 'utf8')
    console.log('[OK] ' + rel + ' (' + guard + ')')
}

// 2) เพิ่มชนิด 'nsfw' ใน storyIdeas.ts (ไฟล์เดิมที่ apply-whif-app.mjs เขียนไว้ ยังเป็นแหล่ง STORY_IDEAS ชุดแรก)
patch('lib/whif/storyIdeas.ts', "| 'guarded' | 'nsfw'", "| 'comfort' | 'guarded'", "| 'comfort' | 'guarded' | 'nsfw'")

// 3) สวิตช์ 18+ ในหน้าแชท (WhifSceneHeader.tsx)
const ui = 'lib/whif/WhifSceneHeader.tsx'
patch(
    ui,
    'const setNsfwOn',
    "    const nudgeNow = useDirectorStore((s) => s.nudgeNow)\n",
    "    const nudgeNow = useDirectorStore((s) => s.nudgeNow)\n    const nsfwOn = useDirectorStore((s) => s.nsfw)\n    const setNsfwOn = useDirectorStore((s) => s.setNsfw)\n"
)
patch(
    ui,
    'setNsfwOn(!nsfwOn)',
    `                                    ให้ชวนเรื่องใหม่ในข้อความถัดไป
                                </Text>
                            </Pressable>
                        )}
`,
    `                                    ให้ชวนเรื่องใหม่ในข้อความถัดไป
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
`
)
console.log('[DONE] Whif story library patch completed.')
