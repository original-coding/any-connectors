import type { TransitFileAccess, TransitFileUpload } from "../../core/types.ts";
import type { IStagedTransitFileService } from "./transit-file-store.ts";
interface NodeTransitFileUploadOptions {
    transitFiles: IStagedTransitFileService;
    tempDir: string;
}
export declare function createNodeTransitFileUpload(options: NodeTransitFileUploadOptions): (request: Request, uploadOptions?: TransitFileAccess) => Promise<TransitFileUpload>;
export declare function cleanupStagedTransitFiles(tempDir: string, maxAgeMs: number): Promise<void>;
export {};
