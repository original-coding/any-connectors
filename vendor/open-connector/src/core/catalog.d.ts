/**
 * Return providers in stable catalog order and sort each provider's actions.
 */
export declare function sortProviders<T extends {
    service: string;
    actions: readonly {
        id: string;
    }[];
}>(providers: T[]): T[];
