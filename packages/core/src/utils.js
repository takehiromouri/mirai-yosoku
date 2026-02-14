import crypto from 'node:crypto';
export function createId() {
    return crypto.randomUUID();
}
export function sha256(value) {
    return crypto.createHash('sha256').update(value).digest('hex');
}
export function bodyHash(body) {
    return sha256(JSON.stringify(normalize(body)));
}
function normalize(value) {
    if (Array.isArray(value)) {
        return value.map(normalize);
    }
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value)
            .sort(([left], [right]) => left.localeCompare(right))
            .map(([key, entry]) => [key, normalize(entry)]));
    }
    return value;
}
export function maskPhone(phoneE164) {
    const suffix = phoneE164.slice(-4);
    return `${phoneE164.slice(0, 3)}******${suffix}`;
}
export function parseDomain(url) {
    try {
        const parsed = new URL(url);
        return parsed.hostname.toLowerCase();
    }
    catch {
        return '';
    }
}
export function canonicalUrl(input) {
    const parsed = new URL(input);
    parsed.hash = '';
    parsed.search = '';
    parsed.protocol = parsed.protocol.toLowerCase();
    parsed.hostname = parsed.hostname.toLowerCase();
    return parsed.toString();
}