import type { RuntimeRow } from "./runtime-sql.ts";
export interface RequestStatement {
    sql: string;
    values: (string | number | null)[];
}
export type RequestTransaction = (statements: RequestStatement[]) => Promise<RuntimeRow[][]>;
