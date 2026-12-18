import type { TransitFileAccess, TransitFileRead, TransitFileStream, TransitFileUpload } from "../../core/types.ts";
import type { IStagedTransitFileService, StagedTransitFile } from "./transit-file-store.ts";
interface TransitFileOptions {
    rootDir: string;
    publicOrigin: string;
    ttlSeconds: number;
    maxBytes: number;
}
export declare class TransitFileService implements IStagedTransitFileService {
    private readonly rootDir;
    private readonly publicOrigin;
    private readonly ttlMs;
    readonly maxBytes: number;
    private sweeping;
    private followUp;
    private lastSweepAt;
    constructor(options: TransitFileOptions);
    create(file: File, options?: TransitFileAccess): Promise<TransitFileUpload>;
    createFromStream(file: TransitFileStream): Promise<TransitFileUpload>;
    createFromPath(file: StagedTransitFile): Promise<TransitFileUpload>;
    read(fileId: string, access?: TransitFileAccess): Promise<TransitFileRead>;
    response(fileId: string, access?: TransitFileAccess): Promise<Response>;
    delete(fileId: string, access?: TransitFileAccess): Promise<boolean>;
    deleteByScope(scope: string): Promise<number>;
    /**
     * Remove expired files and their side-cars. One sweep runs at a time (a
     * caller arriving mid-sweep shares it), and the directory is walked in
     * bounded batches, so its size never turns into that many concurrent
     * filesystem requests on the heap.
     */
    cleanupExpired(): Promise<void>;
    private startSweep;
    /**
     * The write path's sweep: at most one every {@link sweepIntervalMs}, never
     * awaited. Sweeping on every write made each upload walk the whole
     * directory, so concurrent downloads into a store holding a day of files
     * queued hundreds of thousands of `stat` calls and exhausted the heap.
     */
    private sweepIfDue;
    private sweep;
    /** Resolve a live, unexpired file on disk together with its side-car metadata, or report it as missing. */
    private locate;
    private readMetadata;
    private writeStream;
}
export {};
