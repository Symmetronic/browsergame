import assert from "node:assert/strict";

function isObject(
  value: unknown,
  message: string,
): asserts value is Readonly<Record<string, unknown>> {
  assert.ok(typeof value === "object" && value !== null, message);
}

function isString(value: unknown, message: string): asserts value is string {
  assert.equal(typeof value, "string", message);
}

function isNumber(value: unknown, message: string): asserts value is number {
  assert.equal(typeof value, "number", message);
}

export const Assert: {
  readonly isObject: typeof isObject;
  readonly isString: typeof isString;
  readonly isNumber: typeof isNumber;
} = { isObject, isString, isNumber };
