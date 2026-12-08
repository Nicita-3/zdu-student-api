import { TeacherSession } from './forms.js';
import { JournalContext, JournalDiscipline, TeacherJournal, LessonMarks, MarkChange, SaveMarksResult, LessonInput, LessonTypeCode, JournalModule } from './journalTypes.js';
/** Час пар деканату (номер пари → час) */
export declare const PAIR_TIMES: Record<number, string>;
/** Коди видів занять у формі деканату (`tzn`) */
export declare const LESSON_TYPES: {
    code: LessonTypeCode;
    short: string;
    name: string;
}[];
/** Коди пропусків, які приймає деканат */
export declare const ABSENCE_CODES: {
    code: string;
    name: string;
}[];
/**
 * Перевірка значення оцінки: порожньо, ціле число 0–100 або код пропуску.
 * @category CabinetTeacher
 */
export declare function isValidMark(value: string): boolean;
/**
 * Дисципліни, доступні викладачу в групі (сторінка групи)
 * @category CabinetTeacher
 */
export declare function getJournalDisciplines(session: TeacherSession, group: string, teacherId: string): Promise<{
    course: number;
    disciplines: JournalDiscipline[];
}>;
/**
 * Журнал групи з дисципліни.
 * @category CabinetTeacher
 * @param options.onlyMine - лише заняття цього викладача (як галочка «Тільки мої заняття»).
 * За замовчуванням false — усі заняття групи, у кожного є `own`.
 */
export declare function getTeacherJournal(session: TeacherSession, ctx: JournalContext, options?: {
    onlyMine?: boolean;
}): Promise<TeacherJournal>;
/**
 * Оцінки одного заняття з форми редагування (найточніше джерело перед записом).
 * @category CabinetTeacher
 */
export declare function getLessonMarks(session: TeacherSession, ctx: JournalContext, lessonId: string): Promise<LessonMarks>;
/**
 * Зберегти оцінки одного заняття.
 *
 * Безпечний порядок: (1) читаємо поточну форму заняття, (2) міняємо лише передані клітинки,
 * решта полів відправляється з поточними значеннями, (3) після запису перечитуємо й звіряємо.
 * @category CabinetTeacher
 */
export declare function saveLessonMarks(session: TeacherSession, ctx: JournalContext, lessonId: string, changes: MarkChange[], options?: {
    dryRun?: boolean;
}): Promise<SaveMarksResult>;
/**
 * Модулі дисципліни (список «Оберіть потрібний модуль» у формі заняття).
 * Лише читає форму, нічого не створює.
 * @category CabinetTeacher
 */
export declare function getJournalModules(session: TeacherSession, ctx: JournalContext): Promise<JournalModule[]>;
/**
 * Перевірка даних заняття. Повертає текст помилки або undefined.
 * @category CabinetTeacher
 */
export declare function validateLessonInput(input: Partial<LessonInput>, partial?: boolean): string | undefined;
/**
 * Створити заняття. Повертає id нового заняття (`prti`).
 * @category CabinetTeacher
 */
export declare function createLesson(session: TeacherSession, ctx: JournalContext, input: LessonInput): Promise<{
    ok: boolean;
    lessonId?: string;
    error?: string;
}>;
/**
 * Змінити дані заняття (дата, пара, вид, модуль, примітка).
 * @category CabinetTeacher
 */
export declare function updateLesson(session: TeacherSession, ctx: JournalContext, lessonId: string, patch: Partial<LessonInput>): Promise<{
    ok: boolean;
    error?: string;
}>;
/**
 * Видалити заняття («як зареєстроване помилково»). Незворотно!
 * Перевіряє, що заняття зникло з журналу (`verify: false` — без перевірки, для пакетного видалення).
 * @category CabinetTeacher
 */
export declare function deleteLesson(session: TeacherSession, ctx: JournalContext, lessonId: string, options?: {
    verify?: boolean;
}): Promise<{
    ok: boolean;
    error?: string;
}>;
