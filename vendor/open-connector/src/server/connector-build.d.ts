export interface ConnectorBuildOptions {
    /** Omit to include all providers. An empty array includes none. */
    providers?: readonly string[];
}
export interface ConnectorBuild {
    /** Pass to Bun.build's compile.assets. */
    assets: string[];
    /** Pass to Bun.build alongside plugins. */
    external: string[];
    plugins: ConnectorBuildPlugin[];
    /** Remove staged assets after the build, including when it fails. */
    dispose(): Promise<void>;
}
interface ConnectorBuildPlugin {
    name: string;
    setup(build: ConnectorBuildHooks): void;
}
interface ConnectorBuildHooks {
    onLoad(options: {
        filter: RegExp;
    }, callback: (args: {
        path: string;
    }) => {
        contents: string;
        loader: "js";
    } | undefined): unknown;
    onEnd(callback: (result: {
        success: boolean;
    }) => void): unknown;
}
/** Prepare a headless Bun executable with only the requested provider code and catalog entries. */
export declare function getConnectorBuildOptions(options?: ConnectorBuildOptions): Promise<ConnectorBuild>;
export {};
