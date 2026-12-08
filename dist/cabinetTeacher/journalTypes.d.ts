import type { FormField } from './forms.js';
/**
 * Код виду заняття у деканаті: 1 Лек, 2 ПрСем, 3 Лаб, 13 МК, 14 Екз
 * @category CabinetTeacher
 */
export type LessonTypeCode = 1 | 2 | 3 | 13 | 14;
/**
 * Контекст журналу: група, дисципліна, півріччя
 * @category CabinetTeacher
 */
export interface JournalContext {
    /** Назва групи, напр. "33Бд-СОінф" */
    group: string;
    /** Курс групи */
    course: number;
    /** ID викладача (`teacher`) */
    teacherId: string;
    /** ID дисципліни (`prt`) */
    disciplineId: string;
    /** Півріччя: 0 — перше, 1 — друге */
    half: 0 | 1;
}
/**
 * Дисципліна в журналі групи
 * @category CabinetTeacher
 */
export interface JournalDiscipline {
    id: string;
    name: string;
}
/**
 * Заняття (колонка журналу)
 * @category CabinetTeacher
 */
export interface JournalLesson {
    /** ID заняття (`prti`) */
    id: string;
    /** Дата 'DD.MM.YYYY' */
    date: string;
    /** Дата 'YYYY-MM-DD' */
    isoDate: string;
    /** Час '13:20-14:40' */
    time: string;
    /** Номер пари 1–8, якщо час збігається з розкладом дзвінків */
    pair?: number;
    /** Скорочений вид: 'Лаб', 'Лек', 'ПрСем', 'МК', 'Екз' */
    type: string;
    /** Викладач, що зареєстрував заняття (напр. 'Яценко О.С.') */
    teacher: string;
    /** Чи це заняття поточного викладача (можна редагувати) */
    own?: boolean;
    /** Заняття зареєстроване у збірній групі (тут не редагується) */
    combined: boolean;
    /** Примітка (тема) */
    remark?: string;
    remarkPublic: boolean;
    /**
     * Порядковий номер модуля (1, 2, …) — за положенням колонки в журналі:
     * заняття до «Всього за М1» належать до першого модуля і т.д.
     */
    module: number;
    /** Внутрішні ключі колонок у даних сторінки */
    firstField: string;
    secondField: string;
}
/**
 * Значення клітинки: дві колонки заняття.
 * Деканат називає їх «перша/друга напівпара»; на практиці друга — виправлення/перескладання.
 * @category CabinetTeacher
 */
export interface MarkPair {
    first: string;
    second: string;
}
/**
 * Студент у журналі
 * @category CabinetTeacher
 */
export interface JournalStudent {
    id: string;
    num: number;
    name: string;
    /** Оцінки: id заняття → дві колонки */
    marks: Record<string, MarkPair>;
    /** Підсумки за модулі (у порядку `TeacherJournal.modules`) */
    moduleTotals: string[];
    /** Підсумковий бал за семестр */
    total: string;
    /** Пропусків з дисципліни всього */
    absences: string;
    /** Невиправданих пропусків */
    unexcusedAbsences: string;
}
/**
 * Журнал викладача для групи й дисципліни
 * @category CabinetTeacher
 */
export interface TeacherJournal {
    ok: boolean;
    context: JournalContext;
    /** Скорочене ПІБ поточного викладача з шапки сторінки */
    teacherName?: string;
    lessons: JournalLesson[];
    /** Назви підсумкових колонок модулів */
    modules: string[];
    students: JournalStudent[];
}
/**
 * Оцінки одного заняття з форми редагування
 * @category CabinetTeacher
 */
export interface LessonMarks {
    ok: boolean;
    lessonId: string;
    /** id студента → дві колонки */
    marks: Record<string, MarkPair>;
    /** Усі поля форми (для повторного надсилання) */
    fields: FormField[];
}
/**
 * Зміна оцінки студента на занятті. Не вказана колонка — не змінюється.
 * Порожній рядок — очистити клітинку.
 * @category CabinetTeacher
 */
export interface MarkChange {
    studentId: string;
    first?: string;
    second?: string;
    /**
     * Значення, яке очікується в деканаті перед записом (те, що бачив викладач).
     * Якщо в деканаті вже інше — клітинка не перезаписується, а потрапляє в `conflicts`.
     */
    expected?: Partial<MarkPair>;
}
/**
 * Результат збереження оцінок заняття
 * @category CabinetTeacher
 */
export interface SaveMarksResult {
    ok: boolean;
    lessonId: string;
    /** Що саме змінено (або було б змінено при dryRun) */
    applied: {
        studentId: string;
        column: 'first' | 'second';
        before: string;
        after: string;
    }[];
    dryRun?: boolean;
    /** Розбіжності після перечитування (якщо є — щось пішло не так) */
    mismatches?: string[];
    /** Клітинки, які в деканаті змінились після завантаження журналу (не перезаписані) */
    conflicts?: {
        studentId: string;
        column: 'first' | 'second';
        expected: string;
        actual: string;
    }[];
    error?: string;
}
/**
 * Дані заняття для створення/редагування
 * @category CabinetTeacher
 */
export interface LessonInput {
    /** Дата 'DD.MM.YYYY' */
    date: string;
    /** Номер пари 1–8 */
    pair: number;
    /** Вид заняття */
    type: LessonTypeCode;
    /** Модуль: значення `id` з {@link JournalModule} (за замовчуванням як у формі деканату) */
    module?: string;
    /** Примітка / тема */
    remark?: string;
    /** Примітка видима студентам */
    remarkPublic?: boolean;
}
/**
 * Модуль дисципліни (список «Оберіть потрібний модуль» у формі заняття)
 * @category CabinetTeacher
 */
export interface JournalModule {
    /** Значення для поля `modul` */
    id: string;
    /** Напр. "Модуль 1 (Змістовий модуль)" */
    name: string;
}
/**
 * Заняття з розкладу, яке можна додати в журнал
 * @category CabinetTeacher
 */
export interface ScheduledLesson {
    /** 'DD.MM.YYYY' */
    date: string;
    /** 'YYYY-MM-DD' */
    isoDate: string;
    pair: number;
    time: string;
    /** Вид з розкладу: 'Лаб', 'Лек', 'Зал' … */
    scheduleType: string;
    /** Відповідний вид у журналі, якщо його можна визначити */
    type?: LessonTypeCode;
    title: string;
    teacher: string;
    /** Підгрупа / примітка з розкладу, напр. "(підгр. 1)" */
    subgroup: string;
    room: string;
    /** ID власного заняття в журналі з тією ж датою й парою, якщо воно вже є */
    existingLessonId?: string;
}
/**
 * Зміна оцінки в чернетці. `lessonId` — id заняття в деканаті або `tempId` нового заняття.
 * @category CabinetTeacher
 */
export interface DraftMark extends MarkChange {
    lessonId: string;
}
/**
 * Чернетка журналу: усе, що треба опублікувати в деканат одним кроком
 * @category CabinetTeacher
 */
export interface JournalDraft {
    /** Видалити заняття (разом з усіма їхніми оцінками) */
    deleteLessons?: string[];
    /** Змінити дані занять */
    updateLessons?: {
        lessonId: string;
        patch: Partial<LessonInput>;
    }[];
    /** Створити заняття; `tempId` — тимчасовий id, на який посилаються `marks` */
    createLessons?: {
        tempId: string;
        input: LessonInput;
    }[];
    /** Оцінки (для існуючих і нових занять) */
    marks?: DraftMark[];
}
/**
 * Крок публікації чернетки
 * @category CabinetTeacher
 */
export interface PublishStep {
    action: 'delete' | 'update' | 'create' | 'marks';
    /** id заняття в деканаті (для створеного — новий id, якщо вдалося) */
    lessonId?: string;
    tempId?: string;
    ok: boolean;
    error?: string;
    applied?: SaveMarksResult['applied'];
    conflicts?: SaveMarksResult['conflicts'];
    mismatches?: string[];
}
/**
 * Результат публікації чернетки
 * @category CabinetTeacher
 */
export interface PublishResult {
    /** Усі кроки успішні й без конфліктів */
    ok: boolean;
    dryRun?: boolean;
    steps: PublishStep[];
    /** tempId → id створеного заняття */
    createdIds: Record<string, string>;
}
