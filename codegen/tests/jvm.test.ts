import { describe, expect, it } from "vitest";
import { compileAndRunOnJvm, compileFunnySource } from "../src/Compiler.js";

describe("Funny -> JVM Bytecode End-to-End Tests", () => {
    it("выполняет арифметику, условия if-else и циклы while", () => {
        const code = `
            sumEven(n: int) returns s: int
            uses i
            {
                s = 0;
                i = 0;
                while (i <= n) {
                    if ((i / 2) * 2 == i) {
                        s = s + i;
                    }
                    i = i + 1;
                }
            }

            main() returns r: int {
                r = sumEven(10);
            }
        `;
        const res = compileAndRunOnJvm(code, { className: "SumEvenTest" });
        expect(res.exitCode).toBe(0);
        expect(res.stdout.trim()).toBe("30");
    });

    it("поддерживает рекурсивные вызовы", () => {
        const code = `
            fact(n: int) returns r: int {
                if (n <= 1) {
                    r = 1;
                } else {
                    r = n * fact(n - 1);
                }
            }

            main() returns r: int {
                r = fact(6);
            }
        `;
        const res = compileAndRunOnJvm(code, { className: "FactTest" });
        expect(res.exitCode).toBe(0);
        expect(res.stdout.trim()).toBe("720");
    });

    it("инициализирует локальные int[] пустым массивом и расширяет при записи (growarray)", () => {
        const code = `
            main() returns ok: int
            uses a
            {
                a[0] = 42;
                a[3] = 17;
                if (length(a) == 4 and a[0] == 42 and a[1] == 0 and a[2] == 0 and a[3] == 17) {
                    ok = 1;
                } else {
                    ok = 0;
                }
            }
        `;
        const res = compileAndRunOnJvm(code, { className: "GrowArrayTest" });
        expect(res.exitCode).toBe(0);
        expect(res.stdout.trim()).toBe("1");
    });

    it("сохраняет семантику копирования при присваивании массивов b = a", () => {
        const code = `
            main() returns ok: int
            uses a, b
            {
                a[0] = 10;
                b = a;
                b[0] = 99;
                if (a[0] == 10 and b[0] == 99) {
                    ok = 1;
                } else {
                    ok = 0;
                }
            }
        `;
        const res = compileAndRunOnJvm(code, { className: "CopyArrayTest" });
        expect(res.exitCode).toBe(0);
        expect(res.stdout.trim()).toBe("1");
    });

    it("поддерживает функции с множественным возвратом через int[]", () => {
        const code = `
            divmod(a: int, b: int) returns q: int, rem: int {
                q = a / b;
                rem = a - q * b;
            }

            main() returns res: int
            uses q, r
            {
                q, r = divmod(17, 5);
                res = q * 10 + r;
            }
        `;
        const res = compileAndRunOnJvm(code, { className: "MultiReturnTest" });
        expect(res.exitCode).toBe(0);
        expect(res.stdout.trim()).toBe("32");
    });

    it("бросает ArithmeticException при делении на 0 на JVM", () => {
        const code = `
            main() returns r: int
            uses z
            {
                z = 0;
                r = 10 / z;
            }
        `;
        const res = compileAndRunOnJvm(code, { className: "DivZeroTest" });
        expect(res.exitCode).not.toBe(0);
        expect(res.stderr).toContain("ArithmeticException");
    });

    it("бросает ArrayIndexOutOfBoundsException при чтении за границами и отрицательном индексе", () => {
        const outOfBoundsCode = `
            main() returns r: int
            uses a
            {
                a[0] = 1;
                r = a[5];
            }
        `;
        const res1 = compileAndRunOnJvm(outOfBoundsCode, { className: "OobReadTest" });
        expect(res1.exitCode).not.toBe(0);
        expect(res1.stderr).toContain("ArrayIndexOutOfBoundsException");

        const negIndexCode = `
            main() returns r: int
            uses a
            {
                a[0 - 1] = 10;
                r = 1;
            }
        `;
        const res2 = compileAndRunOnJvm(negIndexCode, { className: "NegWriteTest" });
        expect(res2.exitCode).not.toBe(0);
        expect(res2.stderr).toContain("ArrayIndexOutOfBoundsException");
    });

    it("отклоняет запись в read-only параметры на этапе компиляции", () => {
        const code = `
            bad(a: int[]) returns r: int {
                a[0] = 1;
                r = 0;
            }
        `;
        expect(() => compileFunnySource(code)).toThrow(/read-only parameter/);
    });

    it("передаёт входные аргументы командной строки (int[] и int) в точку входа main", () => {
        const code = `
            main(arr: int[], n: int)
            requires n == length(arr) and length(arr) > 0
            returns m: int[]
            ensures forall(j: int | not(0 <= j and j < n) or m[j] == arr[n - 1 - j])
            uses i: int, t: int
            {
                m = arr;
                i = 0;
                while (i < n / 2) {
                    t = m[i];
                    m[i] = m[n - 1 - i];
                    m[n - 1 - i] = t;
                    i = i + 1;
                }
            }
        `;

        const res = compileAndRunOnJvm(code, {
            className: "CliArgsReverseTest",
            runtimeAsserts: true,
            programArgs: ["1,2,3,4", "4"],
        });

        expect(res.exitCode).toBe(0);
        expect(res.stdout.trim()).toBe("[4, 3, 2, 1]");
    });
});

describe("Bonus: Runtime assert/assume (--runtime-asserts)", () => {
        it("игнорирует нарушение assert и assume без флага runtimeAsserts", () => {
            const code = `
                main() returns r: int
                uses x
                {
                    x = 5;
                    assume x > 100;
                    assert x == 0;
                    r = x + 1;
                }
            `;
            const res = compileAndRunOnJvm(code, {
                className: "NoRuntimeAssertsTest",
                runtimeAsserts: false,
            });
            expect(res.exitCode).toBe(0);
            expect(res.stdout.trim()).toBe("6");
        });

        it("бросает AssertionError при нарушении assert с флагом runtimeAsserts: true", () => {
            const code = `
                main() returns r: int
                uses x
                {
                    x = 5;
                    assert x > 10;
                    r = x;
                }
            `;
            const res = compileAndRunOnJvm(code, {
                className: "RuntimeAssertFailTest",
                runtimeAsserts: true,
            });
            expect(res.exitCode).not.toBe(0);
            expect(res.stderr).toContain("AssertionError");
            expect(res.stderr).toContain("Assertion failed in main");
        });

        it("бросает AssertionError при нарушении assume и requires/ensures с флагом runtimeAsserts: true", () => {
            const code = `
                positiveOnly(a: int)
                requires a > 0
                returns r: int
                ensures r > a
                {
                    assume a < 10;
                    r = a - 1;
                }

                main() returns r: int {
                    r = positiveOnly(5);
                }
            `;
            const res = compileAndRunOnJvm(code, {
                className: "RuntimeContractFailTest",
                runtimeAsserts: true,
            });
            expect(res.exitCode).not.toBe(0);
            expect(res.stderr).toContain("AssertionError");
        });

        it("успешно выполняется с флагом runtimeAsserts: true, когда все предикаты истинны", () => {
            const code = `
                clampPositive(a: int)
                requires a > 0
                returns r: int
                ensures r >= 1
                {
                    assume a >= 1;
                    assert a > 0;
                    r = a;
                }

                main() returns r: int {
                    r = clampPositive(42);
                }
            `;
            const res = compileAndRunOnJvm(code, {
                className: "RuntimeAssertPassTest",
                runtimeAsserts: true,
            });
            expect(res.exitCode).toBe(0);
            expect(res.stdout.trim()).toBe("42");
        });
    });