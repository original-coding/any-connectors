import type { TransitFileAccess, TransitFileUpload } from "../../core/types.ts";
import type { ITransitFileService } from "../files/transit-file-store.ts";
import { Hono } from "hono";
interface TransitFileRoutesOptions {
    transitFiles: ITransitFileService;
    uploadTransitFile?: (request: Request, options?: TransitFileAccess) => Promise<TransitFileUpload>;
}
/** Transit file upload, retrieval and deletion routes. */
export declare function createTransitFileRoutes({ transitFiles, uploadTransitFile }: TransitFileRoutesOptions): Hono;
export {};
