import { describe, it, expect, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { mergePrivate, EMPLOYEE_PRIVATE_COLUMNS, EMPLOYEE_PUBLIC_COLUMNS } from "./employeePrivate";

describe("employeePrivate", () => {
  it("merges private columns by id and leaves rows without access untouched", () => {
    const rows = [{ id: "a", first_name: "A" }, { id: "b", first_name: "B" }];
    const out = mergePrivate(rows, [{ id: "a", salary: "100" }]);
    expect(out[0]).toEqual({ id: "a", first_name: "A", salary: "100" });
    expect(out[1]).toEqual({ id: "b", first_name: "B" });
  });

  it("public and private column lists never overlap", () => {
    const pub = EMPLOYEE_PUBLIC_COLUMNS.split(",");
    for (const c of EMPLOYEE_PRIVATE_COLUMNS) expect(pub).not.toContain(c);
  });
});
