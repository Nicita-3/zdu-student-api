import { Schedule } from '../schedule.js';
import type { DetailedLesson } from '../types.js';
import type { JournalLesson, LessonTypeCode, ScheduledLesson } from './journalTypes.js';
import { PAIR_TIMES } from './journal.js';

/** Вид заняття з розкладу → код виду в журналі */
const SCHEDULE_TYPES: Record<string, LessonTypeCode> = {
    лек: 1,
    пр: 2,
    сем: 2,
    прсем: 2,
    'пр/сем': 2,
    лаб: 3,
    мк: 13,
    зал: 13,
    екз: 14,
};

/**
 * Вид заняття з розкладу ('Лаб', 'Лек', 'Пр', 'Зал' …) → код виду в журналі.
 * Залік — як модульний контроль. Невідомий вид — undefined.
 * @category CabinetTeacher
 */
export function scheduleTypeToLessonType(type: string): LessonTypeCode | undefined {
    return SCHEDULE_TYPES[type.trim().toLowerCase().replace(/\s+/g, '')];
}

/**
 * Межі півріччя навчального року, до якого належить `ref`.
 * Перше півріччя — 1 вересня … 31 січня, друге — 1 лютого … 30 червня.
 * @category CabinetTeacher
 */
export function semesterRange(half: 0 | 1, ref: Date = new Date()): { from: Date; to: Date } {
    // Навчальний рік починається у вересні; січень ще належить до першого півріччя
    const startYear = ref.getMonth() >= 7 ? ref.getFullYear() : ref.getFullYear() - 1;
    return half === 0
        ? { from: new Date(startYear, 8, 1), to: new Date(startYear + 1, 0, 31) }
        : { from: new Date(startYear + 1, 1, 1), to: new Date(startYear + 1, 5, 30) };
}

const norm = (s: string) =>
    s
        .toLowerCase()
        .replace(/[\s.,]+/g, ' ')
        .trim();

/** Назви дисциплін у розкладі й журналі бувають обрізані — порівнюємо за спільним початком */
function sameDiscipline(a: string, b: string): boolean {
    const x = norm(a);
    const y = norm(b);
    if (!x || !y) return false;
    return x === y || x.startsWith(y) || y.startsWith(x);
}

function toIso(d: string): string {
    const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(d);
    return m ? `${m[3]}-${m[2]}-${m[1]}` : d;
}

/**
 * Заняття викладача з дисципліни за розкладом групи.
 *
 * Бере публічний розклад групи за період, залишає пари цього викладача з цієї дисципліни
 * і позначає ті, що вже є в журналі (власне заняття з тією ж датою й парою).
 * Нічого не записує.
 * @category CabinetTeacher
 * @param params.teacherName - як у розкладі й шапці журналу, напр. "Яценко О.С."
 * @param params.discipline - назва дисципліни з журналу
 * @param params.existing - заняття журналу (`TeacherJournal.lessons`)
 */
export async function getScheduledLessons(params: {
    group: string;
    teacherName: string;
    discipline: string;
    from: Date;
    to: Date;
    existing?: JournalLesson[];
}): Promise<ScheduledLesson[]> {
    const schedule = new Schedule();
    schedule.type = 'group';
    schedule.group = params.group;
    schedule.rosText = true;
    schedule.allStreamComponents = true;
    schedule.beginDate = params.from;
    schedule.endDate = params.to;
    const items = (await schedule.getSchedule()) as DetailedLesson[];

    const teacher = norm(params.teacherName);
    const own = (params.existing ?? []).filter((l) => l.own);
    const seen = new Set<string>();
    const result: ScheduledLesson[] = [];

    for (const it of items) {
        const teachers = [it.teacher, ...(it.teachers_add ?? '').split(',')].map(norm);
        if (!teachers.includes(teacher)) continue;
        if (!sameDiscipline(it.title ?? '', params.discipline)) continue;
        const pair = Number(it.lesson_number);
        if (!pair) continue;
        const key = `${it.date}:${pair}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const isoDate = toIso(it.date);
        result.push({
            date: it.date,
            isoDate,
            pair,
            time: PAIR_TIMES[pair] ?? it.lesson_time,
            scheduleType: it.type,
            type: scheduleTypeToLessonType(it.type ?? ''),
            title: it.title,
            teacher: it.teacher,
            subgroup: it.group ?? '',
            room: it.room ?? '',
            existingLessonId: own.find((l) => l.isoDate === isoDate && l.pair === pair)?.id,
        });
    }
    return result.sort((a, b) => (a.isoDate + a.pair).localeCompare(b.isoDate + b.pair));
}
