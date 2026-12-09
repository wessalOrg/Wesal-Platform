import { expect, test } from "@playwright/test";
import { isValidRegisterPhone, normalizeRegisterPhone } from "../src/lib/register-validation";

test("local PS mobiles normalize to E.164 whether compact, spaced, or dashed", () => {
  for (const input of ["0595988398", "059 598 8398", "059-598-8398", " 059-598-8398 "]) {
    expect(isValidRegisterPhone(input), input).toBe(true);
    expect(normalizeRegisterPhone(input), input).toBe("+970595988398");
  }
});

test("international compact forms keep a leading plus without inventing a local trunk", () => {
  expect(normalizeRegisterPhone("+970595988398")).toBe("+970595988398");
  expect(normalizeRegisterPhone("970595988398")).toBe("+970595988398");
  expect(normalizeRegisterPhone("+970 595 988 398")).toBe("+970595988398");
});
