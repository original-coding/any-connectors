import { feishuResourceKind } from "../../providers/feishu_app_bot/trigger-config.js";
import { PermanentIntegrationError } from "../common/integration.js";
import { isJsonObject } from "../common/json.js";
export function feishuSubscriptions(config, provider) {
    if (config.resource == null)
        return [];
    if (!isJsonObject(config.resource))
        throw new PermanentIntegrationError("Invalid Feishu resource.");
    const { kind, id, documentType } = config.resource;
    if (typeof id != "string" || id.length == 0 || kind != feishuResourceKind(config.eventTypes))
        throw new PermanentIntegrationError("Invalid resource subscription.");
    if (kind == "document") {
        if (typeof documentType != "string" ||
            !["doc", "docx", "sheet", "bitable", "file", "folder", "slides"].includes(documentType))
            throw new PermanentIntegrationError("A supported document type is required.");
        return config.eventTypes.map((eventType) => ({
            key: JSON.stringify(["document", documentType, id, eventType]),
            config: { ...config, eventTypes: [eventType] },
        }));
    }
    if (kind == "calendar" || (kind == "approval" && provider == "feishu_app_bot"))
        return [{ key: JSON.stringify([kind, id]), config }];
    throw new PermanentIntegrationError("Unsupported Feishu resource subscription.");
}
