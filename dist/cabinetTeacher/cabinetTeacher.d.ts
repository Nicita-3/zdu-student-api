import { DataTeacher, AcademicGroups, AcademicGroup } from './types.js';
import { JournalContext, JournalDiscipline, TeacherJournal, LessonMarks, MarkChange, SaveMarksResult, LessonInput, JournalModule, JournalDraft, PublishResult, ScheduledLesson } from './journalTypes.js';
/**
 * Обмеження на запис у журнал (запобіжник)
 * @category CabinetTeacher
 * @remarks
 * - `groups` — якщо задано, змінювати можна лише ці групи
 * - `deleteOnlyCreated` — видаляти можна лише заняття, створені цим екземпляром
 */
export interface TeacherWriteGuard {
    groups?: string[];
    deleteOnlyCreated?: boolean;
}
/**
 * Клас кабінету викладача
 * @category CabinetTeacher
 */
export declare class CabinetTeacher {
    /**
     * Логін користувача
     */
    login: string;
    /**
     * Пароль від кабінету викладача
     */
    password: string;
    /**
     * ID сесії викладача
     */
    sesID?: string;
    /**
     * GUID сесії з cookie
     */
    sessGUID?: string;
    /**
     * Семестр для пошуку оцінок (0 - перший, 1 - другий)
     */
    semester: 1 | 2;
    /**
     * Данні викладача {@link DataTeacher}
     */
    data?: DataTeacher;
    /**
     * Список академічних груп {@link AcademicGroup}
     */
    academicGroups: AcademicGroup[];
    /**
     * Конструктор
     * @param login - Логін користувача
     * @param password - Пароль
     */
    constructor(login: string, password: string);
    /**
     * Авторизація
     */
    auth(login?: string, password?: string): Promise<boolean>;
    /**
     * Базове значення семестру
     */
    private setSemester;
    /**
     * Отримання всіх данних
     */
    loadData(): Promise<boolean>;
    /**
     * Відновлення сесії
     */
    setSession(sesID: string, sessGUID: string): Promise<boolean>;
    /**
     * Перевірка валідності сесії
     */
    isValidSession(): Promise<boolean>;
    /**
     * Отримати всі академічні групи
     * @returns Об'єкт академічних груп {@link AcademicGroups}
     */
    getAcademicGroups(): Promise<AcademicGroups>;
    /**
     * Отримати анкетні данні викладача
     * @returns Об'єкт {@link DataTeacher}
     */
    getData(): Promise<DataTeacher>;
    /**
     * Обмеження на запис у журнал {@link TeacherWriteGuard}
     */
    writeGuard: TeacherWriteGuard;
    /**
     * ID занять, створених цим екземпляром
     */
    createdLessonIds: Set<string>;
    private session;
    private checkWrite;
    /**
     * Дисципліни викладача в групі та курс групи
     */
    getJournalDisciplines(group: string, teacherId: string): Promise<{
        course: number;
        disciplines: JournalDiscipline[];
    }>;
    /**
     * Журнал групи з дисципліни {@link TeacherJournal}
     * @param options.onlyMine - лише власні заняття
     */
    getJournal(ctx: JournalContext, options?: {
        onlyMine?: boolean;
    }): Promise<TeacherJournal>;
    /**
     * Оцінки одного заняття {@link LessonMarks}
     */
    getLessonMarks(ctx: JournalContext, lessonId: string): Promise<LessonMarks>;
    /**
     * Зберегти оцінки заняття (з підстановкою поточних значень і перевіркою після запису)
     */
    saveLessonMarks(ctx: JournalContext, lessonId: string, changes: MarkChange[], options?: {
        dryRun?: boolean;
    }): Promise<SaveMarksResult>;
    /**
     * Створити заняття
     */
    createLesson(ctx: JournalContext, input: LessonInput): Promise<{
        ok: boolean;
        lessonId?: string;
        error?: string;
    }>;
    /**
     * Змінити дані заняття
     */
    updateLesson(ctx: JournalContext, lessonId: string, patch: Partial<LessonInput>): Promise<{
        ok: boolean;
        error?: string;
    }>;
    /**
     * Видалити заняття. Незворотно!
     */
    deleteLesson(ctx: JournalContext, lessonId: string): Promise<{
        ok: boolean;
        error?: string;
    }>;
    /**
     * Модулі дисципліни {@link JournalModule} (з форми заняття, нічого не створює)
     */
    getJournalModules(ctx: JournalContext): Promise<JournalModule[]>;
    /**
     * Заняття викладача з дисципліни за розкладом групи на півріччя {@link ScheduledLesson}.
     * Ті, що вже є в журналі, мають `existingLessonId`.
     * @param journal - поточний журнал (для назви викладача й наявних занять)
     * @param discipline - назва дисципліни
     * @param range - період; за замовчуванням — півріччя з `ctx.half` поточного навчального року
     */
    getScheduledLessons(journal: TeacherJournal, discipline: string, range?: {
        from: Date;
        to: Date;
    }): Promise<ScheduledLesson[]>;
    /**
     * Опублікувати чернетку журналу {@link JournalDraft} в деканат.
     *
     * Порядок: видалення занять → зміни занять → створення занять → оцінки
     * (оцінки нових занять прив'язуються через `tempId`).
     * Кожен крок незалежний: помилка одного не зупиняє інші, крім оцінок заняття,
     * яке не вдалося створити. Оцінки з `expected`, що вже змінились у деканаті,
     * не перезаписуються (див. `conflicts`).
     *
     * `dryRun` — нічого не записує: перевіряє дані й показує, які оцінки існуючих
     * занять змінились би та де є конфлікти.
     */
    publishDraft(ctx: JournalContext, draft: JournalDraft, options?: {
        dryRun?: boolean;
    }): Promise<PublishResult>;
}
