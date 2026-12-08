/** Адреса CGI-скриптів кабінету викладача */
export declare const TEACHER_CGI = "https://dekanat.zu.edu.ua/cgi-bin/";
/**
 * Сесія викладача
 * @category CabinetTeacher
 */
export interface TeacherSession {
    sesID: string;
    sessGUID: string;
}
/**
 * Помилка: сесія недійсна (деканат повернув сторінку входу)
 * @category CabinetTeacher
 */
export declare class TeacherSessionError extends Error {
    constructor();
}
/** Поле форми: ім'я та значення (порядок важливий, імена можуть повторюватись) */
export type FormField = [name: string, value: string];
/**
 * URL-кодування рядка у windows-1251 (так кодує форми сам деканат)
 */
export declare function encodeCp1251(value: string): string;
/** Тіло application/x-www-form-urlencoded у windows-1251 */
export declare function encodeForm(fields: FormField[]): string;
/**
 * Запит до кабінету викладача. Повертає декодований HTML.
 * @throws {TeacherSessionError} якщо сесія недійсна
 */
export declare function teacherRequest(session: TeacherSession, path: string, options?: {
    body?: FormField[];
    cookies?: Record<string, string>;
}): Promise<string>;
/** Декодування базових HTML-сутностей */
export declare function decodeEntities(s: string): string;
/** Прибирає HTML-теги й зайві пробіли */
export declare function stripHtml(html: string): string;
/**
 * Розібрана HTML-форма
 * @category CabinetTeacher
 */
export interface ParsedForm {
    /** Атрибут action (відносний шлях) */
    action: string;
    /** Поля так, як їх надіслав би браузер (без кнопок) */
    fields: FormField[];
    /** Варіанти для select: ім'я → [{value, text}] */
    options: Record<string, {
        value: string;
        text: string;
    }[]>;
}
/**
 * Розбирає форму за id так, як її надіслав би браузер:
 * текстові й приховані поля, відмічені radio/checkbox, textarea, обрані option.
 * Вимкнені поля й кнопки пропускаються.
 */
export declare function parseForm(html: string, formId: string): ParsedForm | null;
/** Встановити значення поля (замінює перше входження або додає) */
export declare function setField(fields: FormField[], name: string, value: string): void;
/** Значення поля форми */
export declare function getField(fields: FormField[], name: string): string | undefined;
/**
 * Безпечний розбір JS-літерала масиву об'єктів з вбудованого скрипта сторінки,
 * наприклад `[{id:26125, pib:'<strong>…</strong>', L0a:'55', sumAll_red:false}]`.
 * Код НЕ виконується: підтримуються лише рядки, числа, true/false/null.
 */
export declare function parseJsObjectArray(src: string): Record<string, string | number | boolean | null>[];
/**
 * Вирізає JS-літерал масиву, що починається після `marker` (напр. `var rowsData =`),
 * з урахуванням рядків і вкладених дужок.
 */
export declare function extractJsArray(html: string, marker: string): string | null;
