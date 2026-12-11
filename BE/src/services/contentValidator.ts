/**
 * 사이트 본문 내용 유효성 검사 로직
 * 차단·오류 안내 페이지는 짧다 - 이 길이 이상의 본문은 정상 글로 보고
 * 404/WAF/JS 키워드 검사는 적용하지 않음(보안·자바스크립트를 다루는 정상 글 오탐 방지)
 */
const BLOCK_PAGE_MAX_LEN = 1000;

const NOT_FOUND = /(404\s?(not\s?found|페이지)|존재하지\s?않는\s?페이지|ã€€)/i;

const WAF_PATTERNS = [
    "access denied",
    "403 forbidden",
    "captcha",
    "보안 확인",
    "are you a robot",
    "not a robot",
    "checking your browser",
    "attention required! | cloudflare",
    "cloudflare ray id",
    "sucuri website firewall",
    "ddos protection by",
];

const JS_PATTERNS = [
    "javascript is required",
    "enable javascript",
    "please turn on javascript",
    "자바스크립트를 활성화",
    "자바스크립트가 활성화",
    "자바스크립트를 켜",
];

export function validateContent(
    title: string,
    content: string,
): { ok: boolean; value: string } {
    if (!content?.trim()) return { ok: false, value: "ERR_EMPTY_CONTENT" };
    const clean = content.trim();

    if (clean.length < BLOCK_PAGE_MAX_LEN) {
        const all = `${title} ${clean}`.toLowerCase();
        if (NOT_FOUND.test(all))
            return { ok: false, value: "ERR_404_NOT_FOUND" };
        if (WAF_PATTERNS.some((x) => all.includes(x)))
            return { ok: false, value: "ERR_ACCESS_DENIED_WAF" };
        if (JS_PATTERNS.some((x) => all.includes(x)))
            return { ok: false, value: "ERR_JAVASCRIPT_REQUIRED" };
    }

    if (clean.length < 150)
        return {
            ok: false,
            value: `ERR_TOO_SHORT_CONTENT (${clean.length} chars)`,
        };
    const special = (clean.match(/[^a-zA-Z0-9가-힣\s]/gu) || []).length;
    if (special / clean.length > 0.4)
        return { ok: false, value: "ERR_HIGH_NOISE_RATIO" };
    return { ok: true, value: clean };
}
