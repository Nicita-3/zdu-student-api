import { Discipline, DataStudent } from '../cabinetStudent/types.js';
import { DataTeacher, AcademicGroup } from '../cabinetTeacher/types.js';

function escapeRegExp(s: string): string {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Значення з `<li>Мітка <strong>значення</strong></li>` (n=31) */
function extractStrongValue(html: string, label: string): string | undefined {
    const m = html.match(new RegExp(`${escapeRegExp(label)}\\s*<strong>([^<]*)</strong>`));
    const value = m?.[1].replace(/\s+/g, ' ').trim();
    return value ? value : undefined;
}

/** ПІБ з `<h3>Талько Ангеліна Володимирівна </h3>` (n=31) */
function extractFullName(html: string): string | undefined {
    const m = html.match(/<h3>([^<]+)<\/h3>/);
    const value = m?.[1].replace(/\s+/g, ' ').trim();
    return value ? value : undefined;
}

/**
 * Парсить дані з сторінки n=31 (анкетні дані)
 */
export function parseDataPageN31(html: string): Partial<DataStudent> {
    const data: Partial<DataStudent> = {};
    const fullName = extractFullName(html);
    if (fullName) {
        data.fullName = fullName;
        const nameParts = parseFullName(fullName);
        Object.assign(data, nameParts);
    }

    data.birthDate = extractStrongValue(html, 'Дата народження');
    data.gender = extractStrongValue(html, 'Стать');
    data.previousFullName = extractStrongValue(html, 'Попереднє ПІБ студента');
    data.country = extractStrongValue(html, 'Країна, з якої навчається студент');
    data.lastNameEng = extractStrongValue(html, 'Прізвище англ.');
    data.firstNameEng = extractStrongValue(html, 'Ім`я англ.');
    data.middleNameEng = extractStrongValue(html, 'По батькові англ.');
    data.email = extractStrongValue(html, 'E-mail:');

    const phonesStr = extractStrongValue(html, 'Телефон(и)');
    if (phonesStr) {
        data.phones = phonesStr
            .split(';')
            .map((p) => p.trim())
            .filter((p) => p.length > 0);
    }

    return data;
}

/**
 * Парсить дані з сторінки n=3 (загальна інформація)
 */
export function parseDataPageN3(html: string): Partial<DataStudent> {
    const data: Partial<DataStudent> = {};

    const getParagraph = (label: string): string | undefined => {
        const labelIdx = html.indexOf(label);
        if (labelIdx === -1) return undefined;
        const pStart = html.lastIndexOf('<p>', labelIdx);
        if (pStart === -1) return undefined;
        const pEnd = html.indexOf('</p>', labelIdx);
        if (pEnd === -1) return undefined;
        return html.substring(pStart, pEnd);
    };

    const extractFromParagraph = (label: string): string | undefined => {
        const pContent = getParagraph(label);
        if (!pContent) return undefined;
        const strongMatch = pContent.match(/<strong>([^<]+)<\/strong>/);
        if (!strongMatch) return undefined;
        const value = strongMatch[1].trim();
        return value.length > 0 ? value : undefined;
    };

    data.faculty = extractFromParagraph('Факультет');

    // Нова розмітка: <p><strong>Спеціальність "А4 Середня освіта"</strong></p>
    const specialtyP = getParagraph('Спеціальність');
    if (specialtyP) {
        const specialtyMatch = specialtyP.match(/<strong>([^<]+)<\/strong>/);
        if (specialtyMatch) {
            data.specialty = specialtyMatch[1]
                .replace(/^Спеціальність\s*/, '')
                .replace(/["«»“”]/g, '')
                .replace(/^[A-ZА-ЯІЇЄҐ]\d+(\.\d+)?\s+/, '') // код на кшталт "А4 "
                .trim();
        }
    }

    data.degree = extractFromParagraph('Ступінь / Освітньо-професійний ступінь');
    data.group = extractFromParagraph('Група'); // було "Группа"
    data.studyForm = extractFromParagraph('Форма навчання');
    data.paymentForm = extractFromParagraph('Форма оплати навчання');
    data.studyDuration = extractFromParagraph('Термін навчання');
    data.graduationDate = extractFromParagraph('Дата закінчення навчання');

    // Тепер після мітки є двокрапка: "Наказ на зарахування: <strong>..</strong> від <strong>..</strong>"
    const orderP = getParagraph('Наказ на зарахування');
    if (orderP) {
        const orderMatch = orderP.match(
            /Наказ на зарахування:?\s*<strong>([^<]+)<\/strong>\s*від\s*<strong>([^<]+)<\/strong>/,
        );
        if (orderMatch) {
            data.enrollmentOrder = orderMatch[1].trim();
            data.enrollmentDate = orderMatch[2].trim();
        }
    }

    return data;
}

/**
 * Парсить повне ім'я на прізвище, ім'я та по батькові
 */
function parseFullName(fullName: string): {
    lastName?: string;
    firstName?: string;
    middleName?: string;
} {
    const parts = fullName.trim().split(/\s+/);

    if (parts.length === 0) return {};
    if (parts.length === 1) return { lastName: parts[0] };
    if (parts.length === 2) return { lastName: parts[0], firstName: parts[1] };

    return {
        lastName: parts[0],
        firstName: parts[1],
        middleName: parts.slice(2).join(' '),
    };
}

/**
 * Парсить сторінку "Семестрові бали" (n=6) і повертає список дисциплін
 */
export function parseDisciplinesPageN6(html: string): Discipline[] {
    const result: Discipline[] = [];
    const tbody = html.match(/<tbody>([\s\S]*?)<\/tbody>/i)?.[1] ?? html;
    const rowRegex = /<tr>([\s\S]*?)<\/tr>/gi;
    const decode = (s: string) =>
        s
            .replace(/&amp;/g, '&')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'")
            .replace(/\s+/g, ' ')
            .trim();

    let row: RegExpExecArray | null;
    while ((row = rowRegex.exec(tbody)) !== null) {
        const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => c[1]);
        if (cells.length < 3) continue;

        const prId = cells[2].match(/prID=(\d+)/)?.[1];
        const name = decode(cells[0].replace(/<[^>]+>/g, ''));
        if (!name || !prId) continue;

        const scoreText = decode(cells[2].replace(/<[^>]+>/g, ''));
        const hasScore = /^\d+\s*\//.test(scoreText); // "82 / B / 4"
        result.push({
            name,
            prId,
            // hours: Number(decode(cells[1])),
            // score: hasScore ? scoreText : undefined,
        });
    }
    return result;
}

/**
 * Парсить HTML і повертає масив дисциплін (n=7)
 * @param html - HTML сторінки з select[id="prt"]
 */
export function parseDisciplinesPageN7(html: string): Discipline[] {
    const disciplines: Discipline[] = [];
    const selectMatch = html.match(/<select[^>]*\bid="prt"[^>]*>([\s\S]*?)<\/select>/);
    const scope = selectMatch ? selectMatch[1] : html;
    const optionRegex = /<option\b[^>]*\bvalue="(\d+)"[^>]*>([\s\S]*?)<\/option>/g;
    let match: RegExpExecArray | null;

    while ((match = optionRegex.exec(scope)) !== null) {
        const name = match[2]
            .replace(/&amp;/g, '&')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'")
            .replace(/\s+/g, ' ')
            .trim();
        if (name) disciplines.push({ prId: match[1], name });
    }

    return disciplines;
}

/**
 * Парсить головну сторінку кабінету викладача
 * @param html - HTML сторінки кабінету викладача
 * @returns Дані викладача
 */
export function parseTeacherData(html: string): DataTeacher {
    const data: DataTeacher = { ok: false };

    try {
        const fullName = extractTeacherFullName(html);
        if (fullName) {
            data.fullName = fullName;
            const nameParts = parseFullName(fullName);
            Object.assign(data, nameParts);
        }
        data.department = extractDepartment(html);
        data.partTimeHours = extractHoursValue(
            html,
            /за сумісництвом\s*:\s*<strong>[^0-9]*\((\d+)[^)]*\)<\/strong>/,
        );
        data.workDurationMonths = extractNumericValue(
            html,
            /Тривалість роботи в навч\. році \(місяців\):\s*<strong>(\d+)<\/strong>/,
        );
        data.totalPositionHours = extractHoursValue(
            html,
            /загалом\s*<strong>(\d+)\s*год\.<\/strong>\s*за ставками/,
        );
        data.workloadByStaff = extractHoursValue(
            html,
            /за штатом\s*-\s*<strong>(\d+)\s*год\.<\/strong>/,
        );
        const workloadSectionIndex = html.indexOf('Розподілене навчальне навантаження:');
        if (workloadSectionIndex !== -1) {
            const workloadSection = html.substring(workloadSectionIndex);
            data.totalWorkload = extractHoursValue(
                workloadSection,
                /загалом\s*<strong>(\d+)\s*год\.<\/strong>/,
            );
        }

        data.ok = true;
    } catch (error) {
        data.ok = false;
    }

    return data;
}

/**
 * Витягує повне ім'я викладача з h2 тегу
 */
function extractTeacherFullName(html: string): string | undefined {
    const h2Match = html.match(/<h2[^>]*>Викладач:\s*([^<]+)<\/h2>/);
    if (!h2Match) return undefined;
    return h2Match[1].trim();
}

/**
 * Витягує назву кафедри з h3 тегу
 */
function extractDepartment(html: string): string | undefined {
    const h3Match = html.match(/<h3[^>]*>Кафедра:\s*([^<]+)<\/h3>/);
    if (!h3Match) return undefined;
    return h3Match[1].trim();
}

/**
 * Витягує числове значення годин за регулярним виразом
 */
function extractHoursValue(html: string, regex: RegExp): number | undefined {
    const match = html.match(regex);
    if (!match) return undefined;
    const value = parseInt(match[1], 10);
    return isNaN(value) ? undefined : value;
}

/**
 * Витягує числове значення за регулярним виразом
 */
function extractNumericValue(html: string, regex: RegExp): number | undefined {
    const match = html.match(regex);
    if (!match) return undefined;
    const value = parseInt(match[1], 10);
    return isNaN(value) ? undefined : value;
}

/**
 * Парсить сторінку зі списком академічних груп викладача
 * @param html - HTML сторінки "Академічні групи"
 * @returns Список груп викладача
 */
export function parseGroupsPage(html: string, semester: number): AcademicGroup[] {
    try {
        const groups: AcademicGroup[] = [];
        // Кожен рядок розбираємо окремо: верстка комірок змінювалась (div, кнопка друку),
        // тож не прив'язуємось до точної структури всього рядка.
        const rows = html.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) ?? [];

        for (const row of rows) {
            const link =
                /href="\.\/teachers\.cgi\?[^"]*?n=1&(?:amp;)?grp=([^"&]+)&(?:amp;)?teacher=(\d+)"[^>]*>([^<]+)<\/a>/i.exec(
                    row,
                );
            if (!link) continue;

            const cells = row.match(/<td[^>]*>[\s\S]*?<\/td>/gi) ?? [];
            const course = parseInt(stripTags(cells[1] ?? ''), 10);
            const info = cells[2] ?? '';
            const specialty = stripTags(info.split(/<br\s*\/?>/i)[0] ?? '');
            const faculty = stripTags(/<em>([\s\S]*?)<\/em>/i.exec(info)?.[1] ?? '');
            const groupId = /[?&](?:amp;)?igrp=(\d+)/i.exec(row)?.[1];

            const encodedName = link[1].trim();
            const teacherId = link[2].trim();

            groups.push({
                name: link[3].trim(),
                semester,
                encodedName,
                course: isNaN(course) ? 0 : course,
                specialty,
                faculty,
                teacherId,
                groupId,
                journalUrl: `./teachers.cgi?sesID={sesID}&n=1&grp=${encodedName}&teacher=${teacherId}`,
            });
        }

        return groups;
    } catch {
        return [];
    }
}

/** Прибирає HTML-теги й зайві пробіли */
function stripTags(html: string): string {
    return html
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Декодує назву групи з URL-encoded формату
 * @param encodedName - URL-encoded назва групи
 * @returns Декодована назва групи
 */
export function decodeGroupName(encodedName: string): string {
    try {
        return decodeURIComponent(encodedName);
    } catch (error) {
        return encodedName;
    }
}
