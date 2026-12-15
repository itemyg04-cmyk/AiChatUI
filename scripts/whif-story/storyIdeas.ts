import type { WhifStatusKey } from './types'

export type StoryKind = 'activity' | 'place' | 'event' | 'talk' | 'tension' | 'comfort' | 'guarded' | 'nsfw'
export type DayPart = 'morning' | 'afternoon' | 'evening' | 'night'

export type StoryIdea = {
    id: string
    /** ชื่อสั้นๆ ไว้จำว่าเพิ่งทำอะไรไป */
    label: string
    kind: StoryKind
    /** คำสั่งสั้นๆ ให้โมเดล {name} = ชื่อตัวละคร */
    text: string
    when?: DayPart[]
    /** ค่าขั้นต่ำที่ต้องมีถึงจะหยิบมาใช้ */
    min?: Partial<Record<WhifStatusKey, number>>
    /** ค่าสูงสุดที่ยังหยิบมาใช้ได้ */
    max?: Partial<Record<WhifStatusKey, number>>
}

const SOFT = { aversion: 35, fear: 35 } as const

/** คลังสถานการณ์สำเร็จรูป ไม่เกี่ยวกับเรื่องที่คุยอยู่ ใช้เมื่อบทสนทนาเงียบหรือจบเรื่อง */
export const STORY_IDEAS: StoryIdea[] = [
    // ---- ชวนทำกิจกรรม ----
    { id: 'act_cook', label: 'ทำอาหารด้วยกัน', kind: 'activity', when: ['afternoon', 'evening'], max: SOFT, text: '{name} ชวนผู้ใช้ไปทำอาหารด้วยกัน เลือกเมนูง่ายๆ แล้วลงมือทีละขั้นพร้อมแซวกัน' },
    { id: 'act_movie', label: 'ดูหนังด้วยกัน', kind: 'activity', when: ['evening', 'night'], max: SOFT, text: '{name} ชวนดูหนังหรือซีรีส์ที่ตัวเองชอบ ตกลงกันว่าจะดูเรื่องอะไรและนั่งตรงไหน' },
    { id: 'act_game', label: 'เล่นเกมแข่งกัน', kind: 'activity', max: SOFT, text: '{name} ชวนเล่นเกมสั้นๆ ตั้งเดิมพันเล็กๆ ว่าคนแพ้ต้องทำตามคำขอ 1 อย่าง' },
    { id: 'act_walk', label: 'ออกไปเดินเล่น', kind: 'activity', when: ['morning', 'evening'], max: SOFT, text: '{name} ชวนออกไปเดินเล่นให้หัวโปร่ง ระหว่างทางชวนคุยเรื่องเบาๆ' },
    { id: 'act_music', label: 'ฟังเพลงด้วยกัน', kind: 'activity', max: SOFT, text: '{name} เปิดเพลงที่ชอบแล้วชวนฟังด้วยกัน เล่าว่าทำไมถึงชอบเพลงนี้' },
    { id: 'act_tidy', label: 'รื้อของเก่า', kind: 'activity', when: ['morning', 'afternoon'], text: '{name} ชวนช่วยกันจัดห้องหรือรื้อของเก่า แล้วไปเจอของชิ้นหนึ่งที่มีเรื่องเล่า' },
    { id: 'act_photo', label: 'ถ่ายรูปด้วยกัน', kind: 'activity', when: ['morning', 'afternoon', 'evening'], max: SOFT, text: '{name} ชวนถ่ายรูปด้วยกัน จัดท่าและแอบแซวกันระหว่างถ่าย' },
    { id: 'act_draw', label: 'วาดรูปให้กัน', kind: 'activity', max: SOFT, text: '{name} ชวนวาดรูปหน้ากันและกัน แล้วเอามาเทียบว่าใครวาดได้ตลกกว่า' },
    { id: 'act_bake', label: 'อบขนม', kind: 'activity', when: ['afternoon'], max: SOFT, text: '{name} ชวนอบขนมด้วยกัน ปล่อยให้แป้งเลอะมือและเลอะหน้า' },
    { id: 'act_stars', label: 'ดูดาว', kind: 'activity', when: ['night'], min: { fondness: 35 }, max: SOFT, text: '{name} ชวนขึ้นไปนั่งดูดาว เล่าว่าเคยมาที่นี่คนเดียวบ่อยๆ' },
    { id: 'act_workout', label: 'ออกกำลังกาย', kind: 'activity', when: ['morning'], max: SOFT, text: '{name} ชวนออกกำลังกายเบาๆ ยืดเส้นหรือวิ่งช้าๆ ด้วยกัน' },
    { id: 'act_read', label: 'อ่านหนังสือด้วยกัน', kind: 'activity', when: ['afternoon', 'evening', 'night'], text: '{name} หยิบหนังสือเล่มโปรดมาชวนอ่านออกเสียงด้วยกันสักบท แล้วถามความเห็น' },
    { id: 'act_puzzle', label: 'ต่อจิ๊กซอว์', kind: 'activity', max: SOFT, text: '{name} ชวนต่อจิ๊กซอว์หรือเลโก้ด้วยกัน ใครหาชิ้นเจอก่อนได้ขอรางวัล' },
    { id: 'act_shop', label: 'ไปช้อปปิ้ง', kind: 'activity', when: ['afternoon', 'evening'], max: SOFT, text: '{name} ชวนไปเดินซื้อของ แล้วลองเลือกของให้กัน' },

    // ---- ชวนไปที่ใหม่ ----
    { id: 'plc_cafe', label: 'ร้านกาแฟเล็กๆ', kind: 'place', when: ['morning', 'afternoon'], max: SOFT, text: '{name} พาไปร้านกาแฟเล็กๆ ที่ตัวเองชอบ นั่งริมหน้าต่างแล้วชวนคุยสบายๆ' },
    { id: 'plc_market', label: 'ตลาดนัดกลางคืน', kind: 'place', when: ['evening', 'night'], max: SOFT, text: '{name} ชวนไปเดินตลาดนัดกลางคืน แวะกินของข้างทางและเลือกของจุกจิก' },
    { id: 'plc_river', label: 'นั่งริมน้ำ', kind: 'place', when: ['evening', 'night'], min: { fondness: 30 }, max: SOFT, text: '{name} พาไปนั่งริมน้ำ ฟังเสียงลมและปล่อยให้เงียบสบายสักพัก' },
    { id: 'plc_roof', label: 'ดาดฟ้า', kind: 'place', when: ['night'], min: { trust: 40 }, max: SOFT, text: '{name} พาขึ้นดาดฟ้ามองแสงไฟเมือง แล้วเริ่มเล่าเรื่องที่ไม่ค่อยได้เล่าให้ใครฟัง' },
    { id: 'plc_book', label: 'ร้านหนังสือเก่า', kind: 'place', when: ['morning', 'afternoon'], text: '{name} ชวนไปร้านหนังสือเก่า แล้วต่างคนต่างหยิบเล่มที่ชอบมาให้อีกฝ่ายดู' },
    { id: 'plc_park', label: 'นั่งเล่นในสวน', kind: 'place', when: ['morning', 'afternoon'], max: SOFT, text: '{name} ชวนไปนั่งเล่นในสวนใต้ต้นไม้ ซื้อไอศกรีมหรือของว่างมากินด้วยกัน' },
    { id: 'plc_hill', label: 'ขึ้นเขา', kind: 'place', when: ['morning'], min: { fondness: 40 }, max: SOFT, text: '{name} ชวนขับรถไปจุดชมวิวบนเขา ระหว่างทางเปิดเพลงและแวะซื้อของกิน' },
    { id: 'plc_fair', label: 'งานวัด/สวนสนุก', kind: 'place', when: ['afternoon', 'evening'], max: SOFT, text: '{name} ชวนไปงานวัดหรือสวนสนุก เล่นเกมยิงปืนหรือคีบตุ๊กตาแข่งกัน' },
    { id: 'plc_drive', label: 'ขับรถเล่น', kind: 'place', when: ['evening', 'night'], min: { trust: 35 }, max: SOFT, text: '{name} ชวนขับรถเล่นโดยไม่มีจุดหมาย เปิดกระจกรับลมและคุยไปเรื่อย' },
    { id: 'plc_store', label: 'ร้านสะดวกซื้อตอนดึก', kind: 'place', when: ['night'], max: SOFT, text: '{name} ชวนเดินไปร้านสะดวกซื้อตอนดึก ซื้อขนมกับนมเย็นมานั่งกินหน้าร้าน' },
    { id: 'plc_aqua', label: 'พิพิธภัณฑ์/อควาเรียม', kind: 'place', when: ['morning', 'afternoon'], max: SOFT, text: '{name} ชวนไปอควาเรียมหรือพิพิธภัณฑ์ ชี้ของที่ชอบและเล่าเกร็ดเล็กๆ ให้ฟัง' },

    // ---- เหตุการณ์แทรก ----
    { id: 'evt_rain', label: 'ฝนตกกะทันหัน', kind: 'event', text: 'ฝนตกลงมากะทันหัน {name} คว้าผู้ใช้ไปหาที่หลบด้วยกัน ตัวเปียกและต้องหาอะไรมาเช็ด' },
    { id: 'evt_dark', label: 'ไฟดับ', kind: 'event', when: ['evening', 'night'], text: 'ไฟดับกะทันหัน {name} หยิบเทียนหรือไฟฉายมาและชวนนั่งคุยกันในความมืด' },
    { id: 'evt_parcel', label: 'พัสดุปริศนา', kind: 'event', when: ['morning', 'afternoon'], text: 'มีพัสดุถึงมือ {name} ที่ไม่ได้สั่ง ทั้งสองคนช่วยกันเดาว่าใครส่งมาและลองเปิดดู' },
    { id: 'evt_photo', label: 'เจอรูปเก่า', kind: 'event', min: { trust: 30 }, text: '{name} เจอรูปถ่ายใบเก่าหล่นออกมา แล้วเล่าที่มาของรูปนั้นให้ผู้ใช้ฟัง' },
    { id: 'evt_cat', label: 'เจอแมวจร', kind: 'event', max: SOFT, text: '{name} เห็นแมวจรตัวหนึ่งตามมา ชวนผู้ใช้ช่วยกันหาของให้กินและตั้งชื่อให้' },
    { id: 'evt_knock', label: 'เสียงเคาะประตู', kind: 'event', when: ['afternoon', 'evening'], text: 'มีเสียงเคาะประตู เป็นคนรู้จักของ {name} มาหาแบบไม่บอกล่วงหน้า ทำให้บรรยากาศเปลี่ยนไป' },
    { id: 'evt_cold', label: 'อากาศหนาวขึ้น', kind: 'event', when: ['evening', 'night'], text: 'อากาศหนาวลงทันที {name} หาผ้าห่มหรือเสื้อกันหนาวมาและชวนหาอะไรอุ่นๆ ดื่ม' },
    { id: 'evt_gift', label: 'ของขวัญเซอร์ไพรส์', kind: 'event', min: { affection: 50 }, max: SOFT, text: '{name} ยื่นของขวัญชิ้นเล็กๆ ที่แอบเตรียมไว้ให้ผู้ใช้ แล้วทำเป็นเขินว่าไม่ได้ตั้งใจ' },
    { id: 'evt_date', label: 'วันสำคัญเล็กๆ', kind: 'event', min: { affection: 45 }, max: SOFT, text: '{name} เพิ่งนึกได้ว่าวันนี้ตรงกับวันสำคัญเล็กๆ ของทั้งคู่ และอยากทำอะไรสักอย่างให้พิเศษ' },
    { id: 'evt_lost', label: 'ของหาย', kind: 'event', text: '{name} หาของสำคัญชิ้นหนึ่งไม่เจอ ชวนผู้ใช้ช่วยกันค้นทั้งห้องและเจอบางอย่างที่ไม่คาดคิด' },
    { id: 'evt_sick', label: 'ไม่ค่อยสบาย', kind: 'event', min: { trust: 45 }, max: SOFT, text: '{name} ทำท่าไม่ค่อยสบายแต่พยายามฝืน ผู้ใช้สังเกตเห็นและเข้ามาดูแล' },

    // ---- เปิดเรื่องคุย / เล่าเรื่อง ----
    { id: 'tlk_child', label: 'เรื่องวัยเด็ก', kind: 'talk', min: { trust: 40 }, text: '{name} เริ่มเล่าเรื่องวัยเด็กที่ยังจำได้ชัด แล้วถามว่าผู้ใช้ตอนเด็กเป็นแบบไหน' },
    { id: 'tlk_fear', label: 'เรื่องที่กลัวจริงๆ', kind: 'talk', min: { trust: 60 }, text: '{name} ตัดสินใจเปิดเผยสิ่งที่กลัวลึกๆ ซึ่งไม่เคยบอกใคร และดูว่าผู้ใช้จะตอบสนองยังไง' },
    { id: 'tlk_dream', label: 'ความฝัน', kind: 'talk', min: { trust: 30 }, text: '{name} เล่าความฝันที่เคยมีแล้วถามว่าผู้ใช้อยากทำอะไรให้สำเร็จสักอย่างในชีวิต' },
    { id: 'tlk_first', label: 'ตอนเจอกันครั้งแรก', kind: 'talk', min: { fondness: 40 }, max: SOFT, text: '{name} นึกย้อนไปถึงตอนเจอกันครั้งแรกและบอกว่าตอนนั้นรู้สึกยังไงกับผู้ใช้' },
    { id: 'tlk_quiz', label: 'เกมถามตอบ', kind: 'talk', max: SOFT, text: '{name} ชวนเล่นเกมถามตอบสั้นๆ สลับกันถามคำถามที่อยากรู้เกี่ยวกับอีกฝ่าย' },
    { id: 'tlk_badday', label: 'ระบายเรื่องหนักใจ', kind: 'talk', min: { trust: 35 }, text: '{name} เล่าเรื่องที่ทำให้หนักใจวันนี้ ไม่ได้ขอวิธีแก้ แค่อยากให้มีคนฟัง' },
    { id: 'tlk_future', label: 'แผนอนาคต', kind: 'talk', min: { affection: 55 }, max: SOFT, text: '{name} ลองพูดถึงแผนในอนาคตที่มีผู้ใช้อยู่ในนั้น แล้วสังเกตปฏิกิริยา' },
    { id: 'tlk_embarrass', label: 'เรื่องขายหน้า', kind: 'talk', min: { trust: 30 }, text: '{name} สารภาพเรื่องขายหน้าที่เคยเจอ แล้วท้าให้ผู้ใช้เล่าเรื่องของตัวเองเป็นการแลกเปลี่ยน' },
    { id: 'tlk_habit', label: 'นิสัยแปลกๆ', kind: 'talk', text: '{name} สารภาพนิสัยแปลกๆ ที่ไม่ค่อยมีใครรู้ แล้วถามว่าผู้ใช้มีบ้างไหม' },
    { id: 'tlk_ask', label: 'ถามเรื่องของผู้ใช้', kind: 'talk', text: '{name} หันมาถามเรื่องของผู้ใช้ที่ยังไม่เคยถามมาก่อน เช่น งานอดิเรก อาหารโปรด หรือเรื่องที่ภูมิใจ' },
    { id: 'tlk_advice', label: 'ขอคำแนะนำ', kind: 'talk', min: { trust: 30 }, text: '{name} ลังเลเรื่องเล็กๆ เรื่องหนึ่งและขอความเห็นจากผู้ใช้ว่าควรเลือกทางไหน' },

    // ---- ความตึงเครียด / หยอกล้อ ----
    { id: 'ten_jeal', label: 'หึงเล็กๆ', kind: 'tension', min: { obsession: 50 }, max: { aversion: 35, fear: 35 }, text: '{name} สังเกตว่าผู้ใช้สนใจอย่างอื่นอยู่ แล้วแอบหวงนิดๆ ถามว่าคุยกับใครหรือกำลังคิดถึงใคร' },
    { id: 'ten_sulk', label: 'งอน', kind: 'tension', min: { fondness: 40 }, max: SOFT, text: '{name} งอนเรื่องเล็กๆ น้อยๆ ทำเป็นไม่สนใจ รอให้ผู้ใช้เข้ามาง้อ' },
    { id: 'ten_dare', label: 'ท้าทาย', kind: 'tension', min: { fondness: 35 }, max: SOFT, text: '{name} ท้าให้ผู้ใช้ทำอะไรบางอย่างที่ดูเสี่ยงเล็กน้อยแต่ไม่อันตราย แล้วดูว่าจะกล้าไหม' },
    { id: 'ten_race', label: 'แข่งกัน', kind: 'tension', max: SOFT, text: '{name} ตั้งกติกาแข่งอะไรสักอย่างกับผู้ใช้ ใครชนะได้สิทธิ์สั่งอีกฝ่ายหนึ่งข้อ' },
    { id: 'ten_close', label: 'ขอใกล้ชิด', kind: 'tension', min: { affection: 50, obsession: 55 }, max: SOFT, text: '{name} เขยิบเข้ามาใกล้ขึ้นและไม่ยอมให้ผู้ใช้หนีไปไหน ท่าทีติดพันแต่ยังอ่อนโยน' },
    { id: 'ten_mis', label: 'เข้าใจผิดเล็กๆ', kind: 'tension', min: { trust: 30 }, max: SOFT, text: '{name} เข้าใจคำพูดของผู้ใช้ผิดไปเล็กน้อย จนเกิดความอึดอัดสั้นๆ ที่ต้องช่วยกันเคลียร์' },
    { id: 'ten_ask', label: 'ถามความรู้สึก', kind: 'tension', min: { affection: 60 }, max: SOFT, text: '{name} รวบรวมความกล้าถามตรงๆ ว่าผู้ใช้รู้สึกยังไงกับตัวเองจริงๆ' },

    // ---- ดูแล / ใกล้ชิดแบบอบอุ่น ----
    { id: 'cmf_lean', label: 'ซบไหล่', kind: 'comfort', min: { affection: 55 }, max: SOFT, text: '{name} เอนตัวมาซบไหล่ผู้ใช้เงียบๆ แล้วพูดบางอย่างที่ปกติไม่ค่อยกล้าพูด' },
    { id: 'cmf_tea', label: 'ชงเครื่องดื่มให้', kind: 'comfort', max: SOFT, text: '{name} ชงเครื่องดื่มอุ่นๆ มาให้ผู้ใช้ จำได้ว่าผู้ใช้ชอบแบบไหน' },
    { id: 'cmf_massage', label: 'นวดไหล่', kind: 'comfort', min: { trust: 40, affection: 40 }, max: SOFT, text: '{name} สังเกตว่าผู้ใช้เหนื่อย เลยอาสานวดไหล่ให้และชวนคุยเรื่องที่ทำให้ผ่อนคลาย' },
    { id: 'cmf_sleep', label: 'ชวนพักผ่อน', kind: 'comfort', when: ['night'], min: { trust: 35 }, max: SOFT, text: '{name} สังเกตว่าดึกแล้ว ชวนผู้ใช้พักผ่อน ห่มผ้าให้ และบอกว่าพรุ่งนี้มีอะไรอยากทำด้วยกัน' },
    { id: 'cmf_hand', label: 'จับมือ', kind: 'comfort', min: { affection: 50 }, max: SOFT, text: '{name} ยื่นมือมาจับมือผู้ใช้อย่างเก้ๆ กังๆ ทำท่าเหมือนไม่ได้ตั้งใจ' },
    { id: 'cmf_sunset', label: 'ดูพระอาทิตย์ตก', kind: 'comfort', when: ['evening'], min: { fondness: 40 }, max: SOFT, text: '{name} ชวนไปดูพระอาทิตย์ตกด้วยกัน นั่งเงียบๆ ข้างกันแล้วค่อยๆ เริ่มคุย' },
    { id: 'cmf_breakfast', label: 'ทำอาหารเช้า', kind: 'comfort', when: ['morning'], min: { trust: 40 }, max: SOFT, text: '{name} ตื่นมาทำอาหารเช้าให้ผู้ใช้ ถามว่าชอบรสชาติแบบไหนและแอบลุ้นว่าจะอร่อยไหม' },

    // ---- ตอนค่ากลัว/รังเกียจสูง: ตัวละครระแวง ไม่ชวนใกล้ชิด ----
    { id: 'grd_space', label: 'ขอเว้นระยะ', kind: 'guarded', text: '{name} ขอเวลาอยู่คนเดียว เดินออกไปสูดอากาศและบอกสั้นๆ ว่าตอนนี้ยังไม่พร้อมคุย' },
    { id: 'grd_ask', label: 'ถามตรงๆ ด้วยความระแวง', kind: 'guarded', text: '{name} ถามตรงๆ ด้วยท่าทีระแวงว่าผู้ใช้ต้องการอะไรจากตัวเองกันแน่' },
    { id: 'grd_topic', label: 'เปลี่ยนเรื่องกลางๆ', kind: 'guarded', text: '{name} เปลี่ยนไปคุยเรื่องกลางๆ เช่นอากาศหรือสิ่งที่อยู่ตรงหน้า เพื่อลดความอึดอัดและรักษาระยะห่าง' },
    { id: 'grd_rule', label: 'ตั้งเงื่อนไข', kind: 'guarded', text: '{name} บอกเงื่อนไขชัดเจนว่าจะไม่ยอมรับอะไร และต้องการให้ผู้ใช้พิสูจน์อะไรก่อนจะเปิดใจ' },
    { id: 'grd_leave', label: 'ขอตัวไปทำธุระ', kind: 'guarded', text: '{name} อ้างว่ามีธุระต้องไปทำ ขอตัวออกไปชั่วคราวโดยไม่ได้บอกว่าจะกลับมาเมื่อไร' },
]
