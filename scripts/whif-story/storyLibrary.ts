import { STORY_IDEAS as CORE_IDEAS, type StoryIdea } from './storyIdeas'
import { ACTIVITY_IDEAS } from './ideasActivity'
import { PLACE_IDEAS } from './ideasPlace'
import { EVENT_IDEAS } from './ideasEvent'
import { TALK_IDEAS } from './ideasTalk'
import { TENSION_IDEAS, COMFORT_IDEAS, GUARDED_IDEAS } from './ideasMood'
import { NSFW_IDEAS } from './ideasNsfw'

/** เหตุการณ์ทั่วไป (ไม่มี 18+) รวมชุดเดิมแล้ว */
export const SFW_IDEAS: StoryIdea[] = [
    ...CORE_IDEAS,
    ...ACTIVITY_IDEAS,
    ...PLACE_IDEAS,
    ...EVENT_IDEAS,
    ...TALK_IDEAS,
    ...TENSION_IDEAS,
    ...COMFORT_IDEAS,
    ...GUARDED_IDEAS,
]

export { NSFW_IDEAS }

export const ALL_IDEAS: StoryIdea[] = [...SFW_IDEAS, ...NSFW_IDEAS]
