/** Directory to include in a host's Bun compile.assets. Its basename keeps connector assets namespaced. */
export declare function getConnectorAssetDirectory(): string;
/** Only Bun defines the `Bun` global; Node and workerd never do, so the read is safe everywhere. */
export declare function isStandaloneExecutable(): boolean;
