import { test } from "node:test";
import assert from "node:assert/strict";
import { validateContent } from "../src/services/contentValidator.js";

const pad = (s: string, n = 200) =>
    (s + " ").repeat(Math.ceil(n / s.length)).slice(0, n);
const article = pad(
    "이 글은 일반적인 기술 문서입니다 closures and modules explained in detail.",
    400,
);

// 정상 글 -> 통과 (오탐 방지)
test("제목에 자바스크립트", () =>
    assert.equal(
        validateContent("자바스크립트 클로저 설명", article).ok,
        true,
    ));
test("제목에 Robot", () =>
    assert.equal(
        validateContent("Robot Operating System 입문", article).ok,
        true,
    ));
test("제목에 Cloudflare", () =>
    assert.equal(
        validateContent("Cloudflare Workers guide", article).ok,
        true,
    ));
test("긴 본문에 forbidden/captcha", () => {
    const body =
        article +
        " The 403 Forbidden status and CAPTCHA are covered here. " +
        pad("보안 확인 절차를 설명합니다 ", 1200);
    assert.equal(validateContent("HTTP status codes", body).ok, true);
});

// 차단 페이지 -> 필터링
test("404 페이지", () =>
    assert.equal(
        validateContent(
            "x",
            pad("404 Not Found the page you requested does not exist", 200),
        ).value,
        "ERR_404_NOT_FOUND",
    ));
test("Cloudflare 차단", () =>
    assert.equal(
        validateContent(
            "Attention Required! | Cloudflare",
            pad("Please enable cookies. Cloudflare Ray ID: 123abc", 200),
        ).value,
        "ERR_ACCESS_DENIED_WAF",
    ));
test("로봇 확인", () =>
    assert.equal(
        validateContent("x", pad("Are you a robot? Please verify.", 200)).value,
        "ERR_ACCESS_DENIED_WAF",
    ));
test("Access Denied", () =>
    assert.equal(
        validateContent(
            "x",
            pad("Access Denied. You don't have permission.", 200),
        ).value,
        "ERR_ACCESS_DENIED_WAF",
    ));
test("JS 필요 (영문)", () =>
    assert.equal(
        validateContent(
            "x",
            pad("JavaScript is required to view this page.", 200),
        ).value,
        "ERR_JAVASCRIPT_REQUIRED",
    ));
test("JS 필요 (한글)", () =>
    assert.equal(
        validateContent("x", pad("자바스크립트를 활성화해 주세요.", 200)).value,
        "ERR_JAVASCRIPT_REQUIRED",
    ));

// 기존 규칙 유지
test("빈 본문", () =>
    assert.equal(validateContent("x", "  ").value, "ERR_EMPTY_CONTENT"));
test("150자 미만", () =>
    assert.match(
        validateContent("x", "짧은 글입니다").value,
        /ERR_TOO_SHORT_CONTENT/,
    ));
test("특수문자 노이즈", () =>
    assert.equal(
        validateContent("x", "{}[]();".repeat(40)).value,
        "ERR_HIGH_NOISE_RATIO",
    ));
