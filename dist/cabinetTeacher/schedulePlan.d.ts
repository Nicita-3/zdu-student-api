import type { JournalLesson, LessonTypeCode, ScheduledLesson } from './journalTypes.js';
/**
 * Вид заняття з розкладу ('Лаб', 'Лек', 'Пр', 'Зал' …) → код виду в журналі.
 * Залік — як модульний контроль. Невідомий вид — undefined.
 * @category CabinetTeacher
 */
export declare function scheduleTypeToLessonType(type: string): LessonTypeCode | undefined;
/**
 * Межі півріччя навчального року, до якого належить `ref`.
 * Перше півріччя — 1 вересня … 31 січня, друге — 1 лютого … 30 червня.
 * @category CabinetTeacher
 */
export declare function semesterRange(half: 0 | 1, ref?: Date): {
    from: Date;
    to: Date;
};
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
export declare function getScheduledLessons(params: {
    group: string;
    teacherName: string;
    discipline: string;
    from: Date;
    to: Date;
    existing?: JournalLesson[];
}): Promise<ScheduledLesson[]>;
