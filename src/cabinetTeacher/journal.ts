import {
    TeacherSession,
    FormField,
    teacherRequest,
    parseForm,
    setField,
    getField,
    parseJsObjectArray,
    extractJsArray,
    stripHtml,
    decodeEntities,
    encodeCp1251,
} from './forms.js';
import {
    JournalContext,
    JournalDiscipline,
    JournalLesson,
    JournalStudent,
    TeacherJournal,
    LessonMarks,
    MarkChange,
    SaveMarksResult,
    LessonInput,
    LessonTypeCode,
    JournalModule,
} from './journalTypes.js';

/** Час пар деканату (номер пари → час) */
export const PAIR_TIMES: Record<number, string> = {
    1: '08:30-09:50',
    2: '10:00-11:20',
    3: '11:30-12:50',
    4: '13:20-14:40',
    5: '14:50-16:10',
    6: '16:20-17:40',
    7: '17:50-19:10',
    8: '19:20-20:40',
};

/** Коди видів занять у формі деканату (`tzn`) */
export const LESSON_TYPES: { code: LessonTypeCode; short: string; name: string }[] = [
    { code: 1, short: 'Лек', name: 'Контроль на лекції' },
    { code: 2, short: 'ПрСем', name: 'Практич./Семін. зан.' },
    { code: 3, short: 'Лаб', name: 'Лабораторна роб.' },
    { code: 13, short: 'МК', name: 'Модульний контроль' },
    { code: 14, short: 'Екз', name: 'Екзамен' },
];

/** Коди пропусків, які приймає деканат */
export const ABSENCE_CODES: { code: string; name: string }[] = [
    { code: 'нб/нп', name: 'неповажний пропуск' },
    { code: 'нб/хв', name: 'хвороба' },
    { code: 'нб/в', name: 'відрядження' },
    { code: 'нб/вп', name: 'відпустка' },
    { code: 'нб/ч', name: 'чергування' },
    { code: 'нб/зп', name: 'запізнення' },
    { code: 'нб/і', name: 'інд. графік' },
];

/**
 * Перевірка значення оцінки: порожньо, ціле число 0–100 або код пропуску.
 * @category CabinetTeacher
 */
export function isValidMark(value: string): boolean {
    const v = value.trim();
    if (v === '') return true;
    if (ABSENCE_CODES.some((a) => a.code === v)) return true;
    return /^\d{1,3}$/.test(v) && Number(v) <= 100;
}

/** URL сторінки групи (назва групи у windows-1251) */
function groupPagePath(session: TeacherSession, group: string, teacherId: string): string {
    return `teachers.cgi?sesID=${session.sesID}&n=1&grp=${encodeCp1251(group)}&teacher=${teacherId}`;
}

/** Текст, яким деканат повідомляє, що поточна група в сесії не відкрита */
const STATE_ERROR = /Під час обробки запиту сталася помилка. Відкрийте журнал повторно/;

/**
 * Деканат тримає поточну групу в сесії: перед журналом і діями із заняттям
 * треба відкрити сторінку групи (n=1).
 */
async function openGroup(session: TeacherSession, ctx: JournalContext): Promise<string> {
    return teacherRequest(session, groupPagePath(session, ctx.group, ctx.teacherId));
}

/** Запит із повтором: якщо деканат «забув» групу — відкриваємо її й повторюємо один раз */
async function requestInGroup(
    session: TeacherSession,
    ctx: JournalContext,
    path: string,
    options: Parameters<typeof teacherRequest>[2] = {},
): Promise<string> {
    const html = await teacherRequest(session, path, options);
    if (!STATE_ERROR.test(html)) return html;
    await openGroup(session, ctx);
    const retry = await teacherRequest(session, path, options);
    if (STATE_ERROR.test(retry)) throw new Error('Деканат не відкрив журнал групи');
    return retry;
}

/** Параметри дій із заняттям (як їх формує сторінка журналу) */
function lessonQuery(ctx: JournalContext, lessonId: string): string {
    return `prti=${lessonId}&prt=${ctx.disciplineId}&d1=&d2=&m=&hlf=${ctx.half}&course=`;
}

/** Тіло форми журналу групи (`fbig`) */
function journalFormBody(session: TeacherSession, ctx: JournalContext): FormField[] {
    return [
        ['grp', ctx.group],
        ['curCourse', String(ctx.course)],
        ['n', '7'],
        ['sesID', session.sesID],
        ['teacher', ctx.teacherId],
        ['irc', '0'],
        ['tid', '0'],
        ['CYKLE', '-1'],
        ['prt', ctx.disciplineId],
        ['hlf', String(ctx.half)],
        ['m', '-1'],
    ];
}

/**
 * Дисципліни, доступні викладачу в групі (сторінка групи)
 * @category CabinetTeacher
 */
export async function getJournalDisciplines(
    session: TeacherSession,
    group: string,
    teacherId: string,
): Promise<{ course: number; disciplines: JournalDiscipline[] }> {
    const html = await teacherRequest(session, groupPagePath(session, group, teacherId));
    const form = parseForm(html, 'fbig');
    const course = Number(getField(form?.fields ?? [], 'curCourse') ?? 0);

    // Кілька дисциплін — select prt; одна — приховане поле prt і вимкнене текстове Sprt
    const select = form?.options['prt'];
    if (select && select.length) {
        return {
            course,
            disciplines: select
                .filter((o) => o.value && o.value !== '-1')
                .map((o) => ({ id: o.value, name: o.text })),
        };
    }
    const id = getField(form?.fields ?? [], 'prt');
    const name = /<input[^>]*\bid="Sprt"[^>]*\bvalue="([^"]*)"/i.exec(html)?.[1];
    return {
        course,
        disciplines: id && id !== '-1' ? [{ id, name: decodeEntities(name ?? '') }] : [],
    };
}

/** Перетворює 'DD.MM.YYYY' на 'YYYY-MM-DD' */
function toIsoDate(d: string): string {
    const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(d);
    return m ? `${m[3]}-${m[2]}-${m[1]}` : d;
}

/**
 * Розбирає колонки занять з `var tableColumns = [...]`.
 *
 * Проходимо по ВСІХ колонках верхнього рівня: у журналі бувають заняття інших викладачів
 * (напр. друга підгрупа). У них немає посилання `mmodal` (редагувати не можна), тому
 * id заняття беремо з `L{i}a_hist` = "студент_заняття" у даних рядка.
 */
function parseLessons(
    html: string,
    firstRow: Record<string, unknown> | undefined,
): {
    lessons: JournalLesson[];
    moduleFields: { title: string; field: string }[];
} {
    const cols = extractJsArray(html, 'var tableColumns') ?? '';
    const lessons: JournalLesson[] = [];
    const starts = [...cols.matchAll(/\{title:'/g)]
        .map((m) => m.index!)
        // верхній рівень: після нього одразу йдуть headerHozAlign + headerWordWrap
        .filter((pos) =>
            /^\{title:'(?:[^'\\]|\\.)*',\s*headerHozAlign:'center',\s*headerWordWrap:true/.test(
                cols.slice(pos, pos + 2000),
            ),
        );

    // Номер модуля: заняття до колонки «Всього за М1» — модуль 1, далі — модуль 2 і т.д.
    let module = 1;
    starts.forEach((pos, idx) => {
        const seg = cols.slice(pos, starts[idx + 1] ?? cols.length);
        const fields = [...seg.matchAll(/field:'(L\d+[ab])'/g)].map((m) => m[1]);
        const firstField = fields.find((f) => f.endsWith('a'));
        if (!firstField) {
            // підсумкові колонки (М1, семестр)
            if (/title:'Всього за М/.test(seg)) module++;
            return;
        }

        const histId = String(firstRow?.[`${firstField}_hist`] ?? '').split('_')[1];
        const linkId = /data-ind="(\d+)"/.exec(seg)?.[1];
        const id = linkId ?? histId;
        if (!id || id === '0') return;

        // "Яценко О.І., 19.10.2026 Лаб"
        const tooltip = decodeEntities(/headerTooltip:'([^']*)'/.exec(seg)?.[1] ?? '');
        const [teacher = '', rest = ''] = tooltip.split(/,\s*/, 2);
        const [tipDate = '', ...typeParts] = rest.split(' ');
        const date = /(\d{2}\.\d{2}\.\d{4})/.exec(seg)?.[1] ?? tipDate;
        const time = /<br>\s*(\d{1,2}:\d{2}-\d{1,2}:\d{2})/.exec(seg)?.[1] ?? '';
        const pair =
            Number(Object.entries(PAIR_TIMES).find(([, t]) => t === time)?.[0]) || undefined;
        const remarkHtml =
            new RegExp(`<div id="r${id}"[^>]*>([\\s\\S]*?)</div>`).exec(html)?.[1] ?? '';
        const remarkPublic = /<em>\s*Примітка публічна\s*<\/em>/i.test(remarkHtml);
        const remark = stripHtml(remarkHtml.replace(/<em>\s*Примітка публічна\s*<\/em>/i, ''));

        lessons.push({
            id,
            date,
            isoDate: toIsoDate(date),
            time,
            pair,
            type: typeParts.join(' '),
            teacher: teacher.trim(),
            // Посилання на дії є лише у власних занять — їх і можна редагувати
            own: !!linkId && !/data-cg="1"/.test(seg),
            combined: /data-cg="1"/.test(seg),
            remark: remark || undefined,
            remarkPublic,
            module,
            firstField,
            secondField: fields.find((f) => f.endsWith('b')) ?? '',
        });
    });

    // Підсумки модулів: колонки "Всього за М1" тощо
    const moduleFields = [...cols.matchAll(/title:'(Всього за [^']+)',\s*field:'(L\d+)'/g)].map(
        (m) => ({
            title: m[1],
            field: m[2],
        }),
    );
    return { lessons, moduleFields };
}

/**
 * Журнал групи з дисципліни.
 * @category CabinetTeacher
 * @param options.onlyMine - лише заняття цього викладача (як галочка «Тільки мої заняття»).
 * За замовчуванням false — усі заняття групи, у кожного є `own`.
 */
export async function getTeacherJournal(
    session: TeacherSession,
    ctx: JournalContext,
    options: { onlyMine?: boolean } = {},
): Promise<TeacherJournal> {
    const body = journalFormBody(session, ctx);
    body.push(['grade', '0']);
    await openGroup(session, ctx);
    const html = await requestInGroup(session, ctx, `teachers.cgi?sesID=${session.sesID}`, {
        body,
        cookies: { gbMyZan: options.onlyMine ? '1' : '0' },
    });

    const ownName = /<span class="text-end[^"]*"><span class="d-block">([^<]+)<\/span>/
        .exec(html)?.[1]
        ?.trim();
    const rowsSrc = extractJsArray(html, 'var rowsData');
    const rows = rowsSrc ? parseJsObjectArray(rowsSrc) : [];
    const { lessons, moduleFields } = parseLessons(html, rows[0]);
    const students: JournalStudent[] = rows.map((r) => {
        const marks: JournalStudent['marks'] = {};
        for (const l of lessons) {
            marks[l.id] = {
                first: String(r[l.firstField] ?? ''),
                second: l.secondField ? String(r[l.secondField] ?? '') : '',
            };
        }
        return {
            id: String(r.id),
            num: Number(r.num) || 0,
            name: stripHtml(String(r.pib ?? '')),
            marks,
            moduleTotals: moduleFields.map((m) => String(r[m.field] ?? '')),
            total: String(r.sumAll ?? ''),
            absences: String(r.propAll ?? ''),
            unexcusedAbsences: String(r.propB ?? ''),
        };
    });

    return {
        ok: !!rowsSrc,
        context: ctx,
        teacherName: ownName,
        lessons,
        modules: moduleFields.map((m) => m.title),
        students,
    };
}

/**
 * Оцінки одного заняття з форми редагування (найточніше джерело перед записом).
 * @category CabinetTeacher
 */
export async function getLessonMarks(
    session: TeacherSession,
    ctx: JournalContext,
    lessonId: string,
): Promise<LessonMarks> {
    const html = await requestInGroup(
        session,
        ctx,
        `teachers.cgi?sesID=${session.sesID}&n=3&${lessonQuery(ctx, lessonId)}`,
    );
    const form = parseForm(html, 'reg');
    if (!form || getField(form.fields, 'prti') !== lessonId) {
        return { ok: false, lessonId, marks: {}, fields: [] };
    }
    const marks: LessonMarks['marks'] = {};
    for (const [name, value] of form.fields) {
        const m = /^st(\d+)_([12])-(\d+)$/.exec(name);
        if (!m || m[3] !== lessonId) continue;
        marks[m[1]] ??= { first: '', second: '' };
        marks[m[1]][m[2] === '1' ? 'first' : 'second'] = value;
    }
    return { ok: true, lessonId, marks, fields: form.fields };
}

/**
 * Зберегти оцінки одного заняття.
 *
 * Безпечний порядок: (1) читаємо поточну форму заняття, (2) міняємо лише передані клітинки,
 * решта полів відправляється з поточними значеннями, (3) після запису перечитуємо й звіряємо.
 * @category CabinetTeacher
 */
export async function saveLessonMarks(
    session: TeacherSession,
    ctx: JournalContext,
    lessonId: string,
    changes: MarkChange[],
    options: { dryRun?: boolean } = {},
): Promise<SaveMarksResult> {
    for (const c of changes) {
        for (const v of [c.first, c.second]) {
            if (v !== undefined && !isValidMark(v)) {
                return { ok: false, lessonId, applied: [], error: `Некоректне значення «${v}»` };
            }
        }
    }

    const current = await getLessonMarks(session, ctx, lessonId);
    if (!current.ok)
        return { ok: false, lessonId, applied: [], error: 'Не вдалося відкрити форму заняття' };

    const fields: FormField[] = current.fields.map(([k, v]) => [k, v]);
    const applied: SaveMarksResult['applied'] = [];
    const conflicts: NonNullable<SaveMarksResult['conflicts']> = [];
    for (const c of changes) {
        const before = current.marks[c.studentId];
        if (!before) {
            return {
                ok: false,
                lessonId,
                applied: [],
                error: `Студента ${c.studentId} немає на занятті`,
            };
        }
        for (const col of ['first', 'second'] as const) {
            const value = c[col];
            if (value === undefined || value.trim() === before[col]) continue;
            const expected = c.expected?.[col];
            if (expected !== undefined && expected.trim() !== before[col]) {
                // У деканаті вже інше значення, ніж бачив викладач — не перезаписуємо
                conflicts.push({
                    studentId: c.studentId,
                    column: col,
                    expected: expected.trim(),
                    actual: before[col],
                });
                continue;
            }
            setField(
                fields,
                `st${c.studentId}_${col === 'first' ? 1 : 2}-${lessonId}`,
                value.trim(),
            );
            applied.push({
                studentId: c.studentId,
                column: col,
                before: before[col],
                after: value.trim(),
            });
        }
    }

    const conflictsOut = conflicts.length ? conflicts : undefined;
    if (!applied.length || options.dryRun)
        return { ok: true, lessonId, applied, conflicts: conflictsOut, dryRun: options.dryRun };

    setField(fields, 'AddEstim', '0');
    const html = await requestInGroup(session, ctx, `teachers.cgi?sesID=${session.sesID}&n=4`, {
        body: fields,
    });
    const saved = /Дані успішно збережені/i.test(html);

    // Звіряємо: кожна змінена клітинка має нове значення, а решта — як було
    const after = await getLessonMarks(session, ctx, lessonId);
    const mismatches: string[] = [];
    for (const [sid, before] of Object.entries(current.marks)) {
        for (const col of ['first', 'second'] as const) {
            const expected =
                applied.find((a) => a.studentId === sid && a.column === col)?.after ?? before[col];
            const actual = after.marks[sid]?.[col] ?? '';
            if (actual !== expected)
                mismatches.push(`${sid}.${col}: очікувалось «${expected}», є «${actual}»`);
        }
    }
    return {
        ok: saved && after.ok && mismatches.length === 0,
        lessonId,
        applied,
        mismatches: mismatches.length ? mismatches : undefined,
        conflicts: conflictsOut,
        error: saved ? undefined : 'Деканат не підтвердив збереження',
    };
}

/** Заповнює форму заняття значеннями з input */
function applyLessonInput(fields: FormField[], input: Partial<LessonInput>): void {
    if (input.date !== undefined) setField(fields, 'date_z', input.date);
    if (input.pair !== undefined) setField(fields, 'numpary', String(input.pair));
    if (input.type !== undefined) setField(fields, 'tzn', String(input.type));
    if (input.module !== undefined) setField(fields, 'modul', input.module);
    if (input.remark !== undefined) setField(fields, 'remr', input.remark);
    if (input.remarkPublic !== undefined) {
        const i = fields.findIndex(([k]) => k === 'remark_publ');
        if (input.remarkPublic && i < 0) fields.push(['remark_publ', '1']);
        if (!input.remarkPublic && i >= 0) fields.splice(i, 1);
    }
}

/**
 * Відкриває форму «Додати заняття» (сама по собі нічого не зберігає).
 * Якщо деканат не віддав форму — відкриває групу заново й пробує ще раз.
 */
async function openAddLessonForm(session: TeacherSession, ctx: JournalContext) {
    for (let attempt = 0; attempt < 2; attempt++) {
        if (attempt) await openGroup(session, ctx);
        const body = journalFormBody(session, ctx);
        body.push(['addgrade', '2']);
        const html = await requestInGroup(session, ctx, `teachers.cgi?sesID=${session.sesID}`, {
            body,
        });
        const form = parseForm(html, 'reg');
        if (form && getField(form.fields, 'action') === 'insert') return form;
    }
    return null;
}

/**
 * Модулі дисципліни (список «Оберіть потрібний модуль» у формі заняття).
 * Лише читає форму, нічого не створює.
 * @category CabinetTeacher
 */
export async function getJournalModules(
    session: TeacherSession,
    ctx: JournalContext,
): Promise<JournalModule[]> {
    const form = await openAddLessonForm(session, ctx);
    return (form?.options['modul'] ?? [])
        .filter((o) => o.value)
        .map((o) => ({ id: o.value, name: o.text }));
}

/**
 * Перевірка даних заняття. Повертає текст помилки або undefined.
 * @category CabinetTeacher
 */
export function validateLessonInput(
    input: Partial<LessonInput>,
    partial = false,
): string | undefined {
    if (!partial || input.date !== undefined) {
        const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(input.date ?? '');
        const d = m ? new Date(`${m[3]}-${m[2]}-${m[1]}T00:00:00`) : null;
        if (!m || !d || isNaN(d.getTime()) || d.getDate() !== Number(m[1])) {
            return `Некоректна дата «${input.date ?? ''}» (потрібно ДД.ММ.РРРР)`;
        }
    }
    if (!partial || input.pair !== undefined) {
        if (!Number.isInteger(input.pair) || input.pair! < 1 || input.pair! > 8) {
            return `Некоректний номер пари «${input.pair}»`;
        }
    }
    if (!partial || input.type !== undefined) {
        if (!LESSON_TYPES.some((t) => t.code === input.type)) {
            return `Некоректний вид заняття «${input.type}»`;
        }
    }
    return undefined;
}

/**
 * Створити заняття. Повертає id нового заняття (`prti`).
 * @category CabinetTeacher
 */
export async function createLesson(
    session: TeacherSession,
    ctx: JournalContext,
    input: LessonInput,
): Promise<{ ok: boolean; lessonId?: string; error?: string }> {
    const invalid = validateLessonInput(input);
    if (invalid) return { ok: false, error: invalid };
    const form = await openAddLessonForm(session, ctx);
    if (!form) return { ok: false, error: 'Не вдалося відкрити форму додавання заняття' };
    if (
        input.module !== undefined &&
        !(form.options['modul'] ?? []).some((o) => o.value === input.module)
    ) {
        return { ok: false, error: `Модуля «${input.module}» немає в дисципліні` };
    }
    applyLessonInput(form.fields, input);
    // Як кнопка «Зберегти та перейти до оцінок»: відповідь — форма оцінок нового заняття
    setField(form.fields, 'result', '3');
    const html = await requestInGroup(session, ctx, `teachers.cgi?sesID=${session.sesID}&n=10`, {
        body: form.fields,
    });
    const marksForm = parseForm(html, 'reg');
    const lessonId = getField(marksForm?.fields ?? [], 'prti');
    if (!lessonId || lessonId === '0') {
        return {
            ok: false,
            error:
                stripHtml(/class="alert[^"]*"[^>]*>([\s\S]*?)<\/div>/.exec(html)?.[1] ?? '') ||
                'Заняття не створено',
        };
    }
    return { ok: true, lessonId };
}

/**
 * Змінити дані заняття (дата, пара, вид, модуль, примітка).
 * @category CabinetTeacher
 */
export async function updateLesson(
    session: TeacherSession,
    ctx: JournalContext,
    lessonId: string,
    patch: Partial<LessonInput>,
): Promise<{ ok: boolean; error?: string }> {
    const invalid = validateLessonInput(patch, true);
    if (invalid) return { ok: false, error: invalid };
    const formHtml = await requestInGroup(
        session,
        ctx,
        `teachers.cgi?sesID=${session.sesID}&n=2&action=edit&${lessonQuery(ctx, lessonId)}`,
    );
    const form = parseForm(formHtml, 'reg');
    if (
        !form ||
        getField(form.fields, 'prti') !== lessonId ||
        getField(form.fields, 'action') !== 'edit'
    ) {
        return { ok: false, error: 'Не вдалося відкрити форму редагування заняття' };
    }
    applyLessonInput(form.fields, patch);
    setField(form.fields, 'grade', '2'); // як «Зберегти без реєстрації оцінок»
    const html = await requestInGroup(session, ctx, `teachers.cgi?sesID=${session.sesID}&n=10`, {
        body: form.fields,
    });
    return /успішно збережено/i.test(html)
        ? { ok: true }
        : { ok: false, error: 'Деканат не підтвердив збереження' };
}

/**
 * Видалити заняття («як зареєстроване помилково»). Незворотно!
 * Перевіряє, що заняття зникло з журналу (`verify: false` — без перевірки, для пакетного видалення).
 * @category CabinetTeacher
 */
export async function deleteLesson(
    session: TeacherSession,
    ctx: JournalContext,
    lessonId: string,
    options: { verify?: boolean } = {},
): Promise<{ ok: boolean; error?: string }> {
    await requestInGroup(
        session,
        ctx,
        `teachers.cgi?sesID=${session.sesID}&n=11&action=delete&${lessonQuery(ctx, lessonId)}`,
    );
    if (options.verify === false) return { ok: true };
    const journal = await getTeacherJournal(session, ctx);
    const stillThere = journal.lessons.some((l) => l.id === lessonId);
    return stillThere ? { ok: false, error: 'Заняття не видалено' } : { ok: true };
}
