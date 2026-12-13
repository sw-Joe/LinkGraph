import { test } from "node:test";
import assert from "node:assert/strict";
import { rrfFuse } from "../src/services/rrf.js";

const d = (id: string) => ({ _id: id });

test("두 목록에 모두 있는 문서가 한쪽에만 있는 1위보다 앞선다", () => {
    const r = rrfFuse([
        [d("a"), d("b")],
        [d("c"), d("b")],
    ]);
    assert.equal(r[0]._id, "b");
});
test("점수는 1/(k+rank)의 합", () => {
    const r = rrfFuse([[d("a")], [d("a")]], 60);
    assert.ok(Math.abs(r[0].score - 2 / 61) < 1e-12);
});
test("한 목록만 있어도 그 순서를 유지", () => {
    assert.deepEqual(
        rrfFuse([[d("x"), d("y"), d("z")]]).map((x) => x._id),
        ["x", "y", "z"],
    );
});
test("빈 입력", () => assert.deepEqual(rrfFuse([]), []));
test("limit 적용", () =>
    assert.equal(rrfFuse([[d("a"), d("b"), d("c")]], 60, 2).length, 2));
test("ObjectId 같은 비문자열 _id도 문자열로 비교", () => {
    const id = { toString: () => "same" };
    assert.equal(
        rrfFuse([[{ _id: id }], [{ _id: { toString: () => "same" } }]]).length,
        1,
    );
});
