import type { MarketplaceService } from "../../marketplace/marketplace-service.ts";
import { Hono } from "hono";
interface MarketplaceRoutesOptions {
    marketplace: MarketplaceService;
}
/** Marketplace configuration and provider preference routes. */
export declare function createMarketplaceRoutes({ marketplace }: MarketplaceRoutesOptions): Hono;
export {};
