import * as Binary from "#/src/kit/binary.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const MAX_U8 = 0xff;

const MAX_U16 = 0xffff;

const MAX_U32 = 0xffff_ffff;

const MANY_BYTES = 1000;

const PAYLOAD = [1, 1, 0];

describe("binary", () => {
  it("reads back what was written, in order", () => {
    const writer = new Binary.Writer();
    writer.u8(MAX_U8);
    writer.u16(MAX_U16);
    writer.u32(MAX_U32);
    writer.raw(Uint8Array.from(PAYLOAD));

    const reader = new Binary.Reader(writer.finish());

    assert.equal(reader.u8(), MAX_U8);
    assert.equal(reader.u16(), MAX_U16);
    assert.equal(reader.u32(), MAX_U32);
    assert.deepEqual([...reader.rest()], PAYLOAD);
  });

  it("finishes with exactly the written bytes", () => {
    const writer = new Binary.Writer();
    writer.u8(1);
    writer.u16(1);

    assert.equal(writer.finish().length, 1 + Uint16Array.BYTES_PER_ELEMENT);
  });

  it("grows past its initial capacity", () => {
    const writer = new Binary.Writer();
    const data = Uint8Array.from({ length: MANY_BYTES }, (_, index) => index);
    writer.u8(1);
    writer.raw(data);

    const reader = new Binary.Reader(writer.finish());

    assert.equal(reader.u8(), 1);
    assert.deepEqual(reader.rest(), data);
  });

  it("reads a view into a larger buffer from its own start", () => {
    const buffer = new Uint8Array([MAX_U8, 0, 1, MAX_U8]);

    const reader = new Binary.Reader(buffer.subarray(1));

    assert.equal(reader.u16(), 1);
    assert.deepEqual([...reader.rest()], [MAX_U8]);
  });

  it("throws when reading past the end", () => {
    const reader = new Binary.Reader(new Uint8Array([1]));

    assert.throws(() => reader.u16(), RangeError);
  });
});
