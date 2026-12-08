import { getSesId } from '../cabinet/session.js';
import { isValidSession } from '../cabinet/session.js';
import { getAcademicGroups } from './academicGroups.js';
import { DataTeacher, AcademicGroups, AcademicGroup } from './types.js';
import { getDataTeacher } from '../cabinet/data.js';
import { getSemester } from '../cabinet/utils.js';
import { TeacherSession } from './forms.js';
import {
    getJournalDisciplines,
    getTeacherJournal,
    getLessonMarks,
    saveLessonMarks,
    createLesson,
    updateLesson,
    deleteLesson,
    getJournalModules,
    validateLessonInput,
    isValidMark,
} from './journal.js';
import { getScheduledLessons, semesterRange } from './schedulePlan.js';
import {
    JournalContext,
    JournalDiscipline,
    TeacherJournal,
    LessonMarks,
    MarkChange,
    SaveMarksResult,
    LessonInput,
    JournalModule,
    JournalDraft,
    PublishResult,
    PublishStep,
    ScheduledLesson,
} from './journalTypes.js';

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
export class CabinetTeacher {
    /**
     * Логін користувача
     */
    public login: string;

    /**
     * Пароль від кабінету викладача
     */
    public password: string;

    /**
     * ID сесії викладача
     */
    public sesID?: string;

    /**
     * GUID сесії з cookie
     */
    public sessGUID?: string;

    /**
     * Семестр для пошуку оцінок (0 - перший, 1 - другий)
     */
    public semester: 1 | 2 = 1;

    /**
     * Данні викладача {@link DataTeacher}
     */
    public data?: DataTeacher;

    /**
     * Список академічних груп {@link AcademicGroup}
     */
    public academicGroups: AcademicGroup[] = [];

    /**
     * Конструктор
     * @param login - Логін користувача
     * @param password - Пароль
     */
    constructor(login: string, password: string) {
        this.login = login;
        this.password = password;
    }

    /**
     * Авторизація
     */
    public async auth(login?: string, password?: string): Promise<boolean> {
        const accountData = await getSesId(
            login ?? this.login,
            password ?? this.password,
            'teacher',
        );
        this.setSemester();
        if (accountData.ok) {
            this.sesID = accountData.sesID;
            this.sessGUID = accountData.sessGUID;
            return true;
        }
        return false;
    }

    /**
     * Базове значення семестру
     */
    private setSemester() {
        this.semester = getSemester();
    }

    /**
     * Отримання всіх данних
     */
    public async loadData(): Promise<boolean> {
        const one = (await this.getAcademicGroups()).ok;
        const two = (await this.getData()).ok;
        return one && two;
    }

    /**
     * Відновлення сесії
     */
    public async setSession(sesID: string, sessGUID: string): Promise<boolean> {
        this.setSemester();
        const ses = await isValidSession(sesID, sessGUID, 'teacher');
        if (ses) {
            this.sesID = sesID;
            this.sessGUID = sessGUID;
        }
        return ses;
    }

    /**
     * Перевірка валідності сесії
     */
    public async isValidSession(): Promise<boolean> {
        if (!this.sesID || !this.sessGUID) return false;
        return await isValidSession(this.sesID, this.sessGUID, 'teacher');
    }

    /**
     * Отримати всі академічні групи
     * @returns Об'єкт академічних груп {@link AcademicGroups}
     */
    public async getAcademicGroups(): Promise<AcademicGroups> {
        if (!this.sesID || !this.sessGUID) return { ok: false, groups: [] };
        try {
            const academicGroupsData = await getAcademicGroups(this.sesID, this.sessGUID);
            if (academicGroupsData.ok) {
                this.academicGroups = academicGroupsData.groups;
            }
            return academicGroupsData;
        } catch {
            return { ok: false, groups: [] };
        }
    }

    /**
     * Отримати анкетні данні викладача
     * @returns Об'єкт {@link DataTeacher}
     */
    public async getData(): Promise<DataTeacher> {
        if (!this.sesID || !this.sessGUID) return { ok: false };
        try {
            const data = await getDataTeacher(this.sesID, this.sessGUID);
            if (data.ok) {
                this.data = data;
            }
            return data;
        } catch (err) {
            console.log(err);
            return { ok: false };
        }
    }

    /**
     * Обмеження на запис у журнал {@link TeacherWriteGuard}
     */
    public writeGuard: TeacherWriteGuard = {};

    /**
     * ID занять, створених цим екземпляром
     */
    public createdLessonIds = new Set<string>();

    private session(): TeacherSession {
        if (!this.sesID || !this.sessGUID) throw new Error('Спершу виконайте auth()');
        return { sesID: this.sesID, sessGUID: this.sessGUID };
    }

    private checkWrite(ctx: JournalContext): void {
        const groups = this.writeGuard.groups;
        if (groups && !groups.includes(ctx.group)) {
            throw new Error(`Запис у групу «${ctx.group}» заборонено запобіжником`);
        }
    }

    /**
     * Дисципліни викладача в групі та курс групи
     */
    public async getJournalDisciplines(
        group: string,
        teacherId: string,
    ): Promise<{ course: number; disciplines: JournalDiscipline[] }> {
        return getJournalDisciplines(this.session(), group, teacherId);
    }

    /**
     * Журнал групи з дисципліни {@link TeacherJournal}
     * @param options.onlyMine - лише власні заняття
     */
    public async getJournal(
        ctx: JournalContext,
        options: { onlyMine?: boolean } = {},
    ): Promise<TeacherJournal> {
        return getTeacherJournal(this.session(), ctx, options);
    }

    /**
     * Оцінки одного заняття {@link LessonMarks}
     */
    public async getLessonMarks(ctx: JournalContext, lessonId: string): Promise<LessonMarks> {
        return getLessonMarks(this.session(), ctx, lessonId);
    }

    /**
     * Зберегти оцінки заняття (з підстановкою поточних значень і перевіркою після запису)
     */
    public async saveLessonMarks(
        ctx: JournalContext,
        lessonId: string,
        changes: MarkChange[],
        options: { dryRun?: boolean } = {},
    ): Promise<SaveMarksResult> {
        if (!options.dryRun) this.checkWrite(ctx);
        return saveLessonMarks(this.session(), ctx, lessonId, changes, options);
    }

    /**
     * Створити заняття
     */
    public async createLesson(
        ctx: JournalContext,
        input: LessonInput,
    ): Promise<{ ok: boolean; lessonId?: string; error?: string }> {
        this.checkWrite(ctx);
        const res = await createLesson(this.session(), ctx, input);
        if (res.ok && res.lessonId) this.createdLessonIds.add(res.lessonId);
        return res;
    }

    /**
     * Змінити дані заняття
     */
    public async updateLesson(
        ctx: JournalContext,
        lessonId: string,
        patch: Partial<LessonInput>,
    ): Promise<{ ok: boolean; error?: string }> {
        this.checkWrite(ctx);
        return updateLesson(this.session(), ctx, lessonId, patch);
    }

    /**
     * Видалити заняття. Незворотно!
     */
    public async deleteLesson(
        ctx: JournalContext,
        lessonId: string,
    ): Promise<{ ok: boolean; error?: string }> {
        this.checkWrite(ctx);
        if (this.writeGuard.deleteOnlyCreated && !this.createdLessonIds.has(lessonId)) {
            throw new Error(
                `Видалення заняття ${lessonId} заборонено: його створено не цим екземпляром`,
            );
        }
        const res = await deleteLesson(this.session(), ctx, lessonId);
        if (res.ok) this.createdLessonIds.delete(lessonId);
        return res;
    }

    /**
     * Модулі дисципліни {@link JournalModule} (з форми заняття, нічого не створює)
     */
    public async getJournalModules(ctx: JournalContext): Promise<JournalModule[]> {
        return getJournalModules(this.session(), ctx);
    }

    /**
     * Заняття викладача з дисципліни за розкладом групи на півріччя {@link ScheduledLesson}.
     * Ті, що вже є в журналі, мають `existingLessonId`.
     * @param journal - поточний журнал (для назви викладача й наявних занять)
     * @param discipline - назва дисципліни
     * @param range - період; за замовчуванням — півріччя з `ctx.half` поточного навчального року
     */
    public async getScheduledLessons(
        journal: TeacherJournal,
        discipline: string,
        range: { from: Date; to: Date } = semesterRange(journal.context.half),
    ): Promise<ScheduledLesson[]> {
        if (!journal.teacherName) throw new Error('У журналі немає імені викладача');
        return getScheduledLessons({
            group: journal.context.group,
            teacherName: journal.teacherName,
            discipline,
            from: range.from,
            to: range.to,
            existing: journal.lessons,
        });
    }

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
    public async publishDraft(
        ctx: JournalContext,
        draft: JournalDraft,
        options: { dryRun?: boolean } = {},
    ): Promise<PublishResult> {
        const steps: PublishStep[] = [];
        const createdIds: Record<string, string> = {};
        const deletes = [...new Set(draft.deleteLessons ?? [])];
        const updates = (draft.updateLessons ?? []).filter((u) => !deletes.includes(u.lessonId));
        const creates = draft.createLessons ?? [];
        const tempIds = new Set(creates.map((c) => c.tempId));
        const marks = (draft.marks ?? []).filter((m) => !deletes.includes(m.lessonId));

        // Перевірка всієї чернетки до будь-якого запису
        const problems: string[] = [];
        for (const u of updates) {
            const e = validateLessonInput(u.patch, true);
            if (e) problems.push(`Заняття ${u.lessonId}: ${e}`);
        }
        for (const c of creates) {
            const e = validateLessonInput(c.input);
            if (e) problems.push(`Нове заняття ${c.input.date}: ${e}`);
        }
        for (const m of marks) {
            for (const v of [m.first, m.second]) {
                if (v !== undefined && !isValidMark(v)) problems.push(`Некоректне значення «${v}»`);
            }
        }
        if (problems.length) {
            return {
                ok: false,
                dryRun: options.dryRun,
                steps: problems.map((error) => ({ action: 'marks', ok: false, error })),
                createdIds,
            };
        }
        if (!options.dryRun) this.checkWrite(ctx);

        const byLesson = new Map<string, MarkChange[]>();
        for (const m of marks) {
            const list = byLesson.get(m.lessonId) ?? [];
            list.push({
                studentId: m.studentId,
                first: m.first,
                second: m.second,
                expected: m.expected,
            });
            byLesson.set(m.lessonId, list);
        }

        if (options.dryRun) {
            for (const [lessonId, changes] of byLesson) {
                if (tempIds.has(lessonId)) continue;
                const r = await this.saveLessonMarks(ctx, lessonId, changes, { dryRun: true });
                steps.push({
                    action: 'marks',
                    lessonId,
                    ok: r.ok,
                    error: r.error,
                    applied: r.applied,
                    conflicts: r.conflicts,
                });
            }
            return {
                ok: steps.every((s) => s.ok && !s.conflicts?.length),
                dryRun: true,
                steps,
                createdIds,
            };
        }

        const run = async (
            step: Omit<PublishStep, 'ok'>,
            fn: () => Promise<Partial<PublishStep>>,
        ) => {
            try {
                const r = await fn();
                steps.push({ ...step, ok: false, ...r } as PublishStep);
            } catch (e: any) {
                steps.push({ ...step, ok: false, error: e?.message ?? String(e) });
            }
            return steps[steps.length - 1];
        };

        // 1. Видалення — без перевірки кожного, потім одна звірка з журналом
        if (deletes.length) {
            for (const lessonId of deletes) {
                await run({ action: 'delete', lessonId }, async () => {
                    if (this.writeGuard.deleteOnlyCreated && !this.createdLessonIds.has(lessonId)) {
                        throw new Error(`Видалення заняття ${lessonId} заборонено запобіжником`);
                    }
                    await deleteLesson(this.session(), ctx, lessonId, { verify: false });
                    return { ok: true };
                });
            }
            const journal = await this.getJournal(ctx);
            for (const s of steps) {
                if (
                    s.action === 'delete' &&
                    s.ok &&
                    journal.lessons.some((l) => l.id === s.lessonId)
                ) {
                    s.ok = false;
                    s.error = 'Заняття не видалено';
                } else if (s.action === 'delete' && s.ok) {
                    this.createdLessonIds.delete(s.lessonId!);
                }
            }
        }

        // 2. Зміни занять
        for (const u of updates) {
            await run({ action: 'update', lessonId: u.lessonId }, () =>
                this.updateLesson(ctx, u.lessonId, u.patch),
            );
        }

        // 3. Нові заняття
        for (const c of creates) {
            await run({ action: 'create', tempId: c.tempId }, async () => {
                const r = await this.createLesson(ctx, c.input);
                if (r.ok && r.lessonId) createdIds[c.tempId] = r.lessonId;
                return { ok: r.ok, lessonId: r.lessonId, error: r.error };
            });
        }

        // 4. Оцінки
        for (const [key, changes] of byLesson) {
            const isNew = tempIds.has(key);
            const lessonId = isNew ? createdIds[key] : key;
            if (!lessonId) {
                steps.push({
                    action: 'marks',
                    tempId: key,
                    ok: false,
                    error: 'Заняття не створено — оцінки не збережено',
                });
                continue;
            }
            await run({ action: 'marks', lessonId, tempId: isNew ? key : undefined }, async () => {
                const r = await this.saveLessonMarks(ctx, lessonId, changes);
                return {
                    ok: r.ok,
                    error: r.error,
                    applied: r.applied,
                    conflicts: r.conflicts,
                    mismatches: r.mismatches,
                };
            });
        }

        return {
            ok: steps.every((s) => s.ok && !s.conflicts?.length),
            steps,
            createdIds,
        };
    }
}
