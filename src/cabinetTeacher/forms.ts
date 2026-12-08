import { fetch } from '../http.js';
import iconv from 'iconv-lite';
import { Buffer } from 'buffer';
import { generateCookieString, isLoginPage } from '../cabinet/session.js';

/** Адреса CGI-скриптів кабінету викладача */
export const TEACHER_CGI = 'https://dekanat.zu.edu.ua/cgi-bin/';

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
export class TeacherSessionError extends Error {
    constructor() {
        super('Сесія викладача недійсна або завершилась');
        this.name = 'TeacherSessionError';
    }
}

/** Поле форми: ім'я та значення (порядок важливий, імена можуть повторюватись) */
export type FormField = [name: string, value: string];

/**
 * URL-кодування рядка у windows-1251 (так кодує форми сам деканат)
 */
export function encodeCp1251(value: string): string {
    const bytes = iconv.encode(value, 'windows-1251');
    let out = '';
    for (const b of bytes) {
        const ch = String.fromCharCode(b);
        out += /[A-Za-z0-9\-_.~]/.test(ch)
            ? ch
            : '%' + b.toString(16).toUpperCase().padStart(2, '0');
    }
    return out;
}

/** Тіло application/x-www-form-urlencoded у windows-1251 */
export function encodeForm(fields: FormField[]): string {
    return fields.map(([k, v]) => `${encodeCp1251(k)}=${encodeCp1251(v)}`).join('&');
}

/**
 * Запит до кабінету викладача. Повертає декодований HTML.
 * @throws {TeacherSessionError} якщо сесія недійсна
 */
export async function teacherRequest(
    session: TeacherSession,
    path: string,
    options: { body?: FormField[]; cookies?: Record<string, string> } = {},
): Promise<string> {
    let cookie = generateCookieString(session.sessGUID);
    for (const [k, v] of Object.entries(options.cookies ?? {})) cookie += `; ${k}=${v}`;

    const init: RequestInit = { headers: { Cookie: cookie } };
    if (options.body) {
        init.method = 'POST';
        init.headers = {
            Cookie: cookie,
            'Content-Type': 'application/x-www-form-urlencoded',
        };
        init.body = encodeForm(options.body);
    }

    const response = await fetch(TEACHER_CGI + path, init);
    const html = iconv.decode(Buffer.from(await response.arrayBuffer()), 'windows-1251');
    // Деканат при недійсній сесії відправляє на сторінку входу або на корінь сайту
    if (isLoginPage(html) || /location\.assign\('\.\/\.\.\/'\)/.test(html)) {
        throw new TeacherSessionError();
    }
    return html;
}

/** Значення атрибута тегу */
function attr(tag: string, name: string): string | undefined {
    const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
    if (!m) return undefined;
    return decodeEntities(m[1] ?? m[2] ?? m[3] ?? '');
}

function hasAttr(tag: string, name: string): boolean {
    return new RegExp(`\\s${name}(?:\\s*=|[\\s/>])`, 'i').test(tag);
}

/** Декодування базових HTML-сутностей */
export function decodeEntities(s: string): string {
    return s
        .replace(/&quot;/g, '"')
        .replace(/&#39;|&#039;|&apos;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&nbsp;/g, ' ')
        .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
        .replace(/&amp;/g, '&');
}

/** Прибирає HTML-теги й зайві пробіли */
export function stripHtml(html: string): string {
    return decodeEntities(html.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' '))
        .replace(/[ \t]+/g, ' ')
        .replace(/\s*\n\s*/g, '\n')
        .trim();
}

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
    options: Record<string, { value: string; text: string }[]>;
}

/**
 * Розбирає форму за id так, як її надіслав би браузер:
 * текстові й приховані поля, відмічені radio/checkbox, textarea, обрані option.
 * Вимкнені поля й кнопки пропускаються.
 */
export function parseForm(html: string, formId: string): ParsedForm | null {
    const idPos = html.search(new RegExp(`<form\\b[^>]*\\sid=["']${formId}["']`, 'i'));
    if (idPos < 0) return null;
    const tagEnd = html.indexOf('>', idPos);
    const end = html.indexOf('</form>', tagEnd);
    const formTag = html.slice(idPos, tagEnd + 1);
    const body = html.slice(tagEnd + 1, end < 0 ? undefined : end);

    const fields: FormField[] = [];
    const options: ParsedForm['options'] = {};
    const re =
        /<input\b[^>]*>|<textarea\b[^>]*>[\s\S]*?<\/textarea>|<select\b[^>]*>[\s\S]*?<\/select>/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(body))) {
        const el = m[0];
        const open = el.slice(0, el.indexOf('>') + 1);
        const name = attr(open, 'name');
        if (!name || hasAttr(open, 'disabled')) continue;

        if (/^<input/i.test(el)) {
            const type = (attr(open, 'type') ?? 'text').toLowerCase();
            if (['submit', 'button', 'image', 'reset', 'file'].includes(type)) continue;
            if ((type === 'radio' || type === 'checkbox') && !hasAttr(open, 'checked')) continue;
            fields.push([name, attr(open, 'value') ?? (type === 'checkbox' ? 'on' : '')]);
        } else if (/^<textarea/i.test(el)) {
            fields.push([
                name,
                decodeEntities(el.slice(open.length).replace(/<\/textarea>$/i, '')),
            ]);
        } else {
            const opts = [...el.matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/gi)].map((o) => ({
                value: attr(`<x ${o[1]}>`, 'value') ?? stripHtml(o[2]),
                text: stripHtml(o[2]),
                selected: hasAttr(`<x ${o[1]}>`, 'selected'),
            }));
            options[name] = opts.map(({ value, text }) => ({ value, text }));
            const sel = opts.find((o) => o.selected) ?? opts[0];
            if (sel) fields.push([name, sel.value]);
        }
    }
    return { action: attr(formTag, 'action') ?? '', fields, options };
}

/** Встановити значення поля (замінює перше входження або додає) */
export function setField(fields: FormField[], name: string, value: string): void {
    const i = fields.findIndex(([k]) => k === name);
    if (i >= 0) fields[i] = [name, value];
    else fields.push([name, value]);
}

/** Значення поля форми */
export function getField(fields: FormField[], name: string): string | undefined {
    return fields.find(([k]) => k === name)?.[1];
}

/**
 * Безпечний розбір JS-літерала масиву об'єктів з вбудованого скрипта сторінки,
 * наприклад `[{id:26125, pib:'<strong>…</strong>', L0a:'55', sumAll_red:false}]`.
 * Код НЕ виконується: підтримуються лише рядки, числа, true/false/null.
 */
export function parseJsObjectArray(
    src: string,
): Record<string, string | number | boolean | null>[] {
    let i = 0;
    const ws = () => {
        while (i < src.length && /\s/.test(src[i])) i++;
    };
    const expect = (ch: string) => {
        ws();
        if (src[i] !== ch)
            throw new Error(`parseJsObjectArray: очікувався '${ch}' на позиції ${i}`);
        i++;
    };
    const readString = (): string => {
        const q = src[i++];
        let out = '';
        while (i < src.length && src[i] !== q) {
            if (src[i] === '\\') {
                const n = src[i + 1];
                const map: Record<string, string> = {
                    n: '\n',
                    t: '\t',
                    r: '\r',
                    '\\': '\\',
                    "'": "'",
                    '"': '"',
                    '/': '/',
                };
                if (n === 'u') {
                    out += String.fromCharCode(parseInt(src.slice(i + 2, i + 6), 16));
                    i += 6;
                    continue;
                }
                out += map[n] ?? n;
                i += 2;
                continue;
            }
            out += src[i++];
        }
        i++;
        return out;
    };
    const readValue = (): string | number | boolean | null => {
        ws();
        const ch = src[i];
        if (ch === "'" || ch === '"') return readString();
        const m = /^(-?\d+(?:\.\d+)?|true|false|null)/.exec(src.slice(i, i + 32));
        if (!m) throw new Error(`parseJsObjectArray: непідтримуване значення на позиції ${i}`);
        i += m[1].length;
        if (m[1] === 'true') return true;
        if (m[1] === 'false') return false;
        if (m[1] === 'null') return null;
        return Number(m[1]);
    };

    const result: Record<string, string | number | boolean | null>[] = [];
    expect('[');
    ws();
    if (src[i] === ']') return result;
    for (;;) {
        expect('{');
        const obj: Record<string, string | number | boolean | null> = {};
        ws();
        if (src[i] !== '}') {
            for (;;) {
                ws();
                let key: string;
                if (src[i] === "'" || src[i] === '"') key = readString();
                else {
                    const km = /^[A-Za-z_$][\w$]*/.exec(src.slice(i, i + 64));
                    if (!km)
                        throw new Error(`parseJsObjectArray: некоректний ключ на позиції ${i}`);
                    key = km[0];
                    i += key.length;
                }
                expect(':');
                obj[key] = readValue();
                ws();
                if (src[i] === ',') {
                    i++;
                    continue;
                }
                break;
            }
        }
        expect('}');
        result.push(obj);
        ws();
        if (src[i] === ',') {
            i++;
            continue;
        }
        break;
    }
    expect(']');
    return result;
}

/**
 * Вирізає JS-літерал масиву, що починається після `marker` (напр. `var rowsData =`),
 * з урахуванням рядків і вкладених дужок.
 */
export function extractJsArray(html: string, marker: string): string | null {
    const start = html.indexOf(marker);
    if (start < 0) return null;
    let i = html.indexOf('[', start + marker.length);
    if (i < 0) return null;
    const from = i;
    let depth = 0;
    let quote: string | null = null;
    for (; i < html.length; i++) {
        const ch = html[i];
        if (quote) {
            if (ch === '\\') i++;
            else if (ch === quote) quote = null;
            continue;
        }
        if (ch === "'" || ch === '"') quote = ch;
        else if (ch === '[' || ch === '{') depth++;
        else if (ch === ']' || ch === '}') {
            depth--;
            if (depth === 0) return html.slice(from, i + 1);
        }
    }
    return null;
}
