import type { MapModel } from "@vertigis/web/mapping";
import {
    ComponentModelBase,
    importModel,
    serializable,
    type ComponentModelProperties,
    type PropertyDefs,
} from "@vertigis/web/models";
import {
    DEFAULT_CATALOG_WEBMAP_ID,
    DEFAULT_PORTAL_URL,
    DEFAULT_SERVER_URL,
    extractWebMapId,
    normalizePortalUrl,
    normalizeServerUrl,
} from "../../services/addLayerPortalService";
import {
    DEFAULT_MY_FILES_ITEM_ID,
    DEFAULT_MY_FILES_SERVICE_URL,
} from "../../services/myFilesFeatureServiceProvider";
import { DEFAULT_PRIMARY_GROUP_ID, extractGroupId } from "../../services/myFilesGroupUsersService";

export interface CustomWidgetConfig {
    webMapId?: string;
    primaryGroupId?: string;
    primary_group_id?: string;
    serverUrl?: string;
    server_url?: string;
    portalUrl?: string;
    portal_url?: string;
    myFilesServiceUrl?: string;
    my_files_service_url?: string;
    myFilesItemId?: string;
    my_files_item_id?: string;
    symbologyLayoutId?: string;
    symbology_layout_id?: string;
    getTokenUrl?: string;
}

export interface CustomWidgetModelProperties extends ComponentModelProperties, CustomWidgetConfig {}

@serializable
export class CustomWidgetModel extends ComponentModelBase<CustomWidgetModelProperties> {
    @importModel("map-extension")
    map?: MapModel;

    webMapId: string = DEFAULT_CATALOG_WEBMAP_ID;
    primaryGroupId: string = DEFAULT_PRIMARY_GROUP_ID;
    primary_group_id?: string;
    serverUrl: string = DEFAULT_SERVER_URL;
    server_url?: string;
    portalUrl: string = DEFAULT_PORTAL_URL;
    portal_url?: string;
    myFilesServiceUrl: string = DEFAULT_MY_FILES_SERVICE_URL;
    my_files_service_url?: string;
    myFilesItemId: string = DEFAULT_MY_FILES_ITEM_ID;
    my_files_item_id?: string;
    symbologyLayoutId?: string;
    symbology_layout_id?: string;
    getTokenUrl?: string;

    public updateConfig(next: Partial<CustomWidgetConfig>): void {
        if (next.webMapId !== undefined) this.webMapId = extractWebMapId(next.webMapId);
        if (next.primary_group_id !== undefined || next.primaryGroupId !== undefined) {
            this.primaryGroupId = extractGroupId(next.primary_group_id ?? next.primaryGroupId);
        }
        if (next.server_url !== undefined || next.serverUrl !== undefined) {
            this.serverUrl = normalizeServerUrl(next.server_url ?? next.serverUrl);
        }
        if (next.portal_url !== undefined || next.portalUrl !== undefined) {
            this.portalUrl = normalizePortalUrl(next.portal_url ?? next.portalUrl, this.serverUrl);
        }
        if (next.my_files_service_url !== undefined || next.myFilesServiceUrl !== undefined) {
            this.myFilesServiceUrl = (next.my_files_service_url ?? next.myFilesServiceUrl ?? DEFAULT_MY_FILES_SERVICE_URL).trim();
        }
        if (next.my_files_item_id !== undefined || next.myFilesItemId !== undefined) {
            this.myFilesItemId = (next.my_files_item_id ?? next.myFilesItemId ?? DEFAULT_MY_FILES_ITEM_ID).trim();
        }
        if (next.symbology_layout_id !== undefined || next.symbologyLayoutId !== undefined) {
            const raw = (next.symbology_layout_id ?? next.symbologyLayoutId ?? "").trim();
            this.symbologyLayoutId = raw || undefined;
        }
        if (next.getTokenUrl !== undefined) this.getTokenUrl = next.getTokenUrl || undefined;
    }

    public async openLayerStyler(layerId: string, layer?: unknown, layoutIdOverride?: string): Promise<boolean> {
        let handled = false;
        const layoutId = (layoutIdOverride ?? this.symbologyLayoutId)?.trim();
        if (layoutId) {
            try {
                const activateCmd = this.messages.commands.ui.activate;
                if (activateCmd.canExecute(layoutId)) {
                    await activateCmd.execute(layoutId);
                    handled = true;
                }
            } catch {
                // Ignore activation failure if host layout ID is unavailable.
            }
        }

        try {
            const cmd = this.messages.command<{ layerId?: string; layers?: unknown[] }>("layer-styler.open");
            const cleanPayload = { layerId };
            if (cmd.canExecute(cleanPayload)) {
                await cmd.execute(cleanPayload);
                handled = true;
            } else if (layer && cmd.canExecute({ layerId, layers: [layer] })) {
                await cmd.execute({ layerId, layers: [layer] });
                handled = true;
            }
        } catch (err) {
            console.warn("[AddLayer] layer-styler.open failed:", err);
        }

        return handled;
    }

    protected override _getSerializableProperties(): PropertyDefs<CustomWidgetModelProperties> {
        return {
            ...super._getSerializableProperties(),
            webMapId: { serializeModes: ["initial"], default: DEFAULT_CATALOG_WEBMAP_ID },
            primaryGroupId: { serializeModes: ["initial"], default: DEFAULT_PRIMARY_GROUP_ID },
            primary_group_id: { serializeModes: ["initial"], default: undefined },
            serverUrl: { serializeModes: ["initial"], default: DEFAULT_SERVER_URL },
            server_url: { serializeModes: ["initial"], default: undefined },
            portalUrl: { serializeModes: ["initial"], default: DEFAULT_PORTAL_URL },
            portal_url: { serializeModes: ["initial"], default: undefined },
            myFilesServiceUrl: { serializeModes: ["initial"], default: DEFAULT_MY_FILES_SERVICE_URL },
            my_files_service_url: { serializeModes: ["initial"], default: undefined },
            myFilesItemId: { serializeModes: ["initial"], default: DEFAULT_MY_FILES_ITEM_ID },
            my_files_item_id: { serializeModes: ["initial"], default: undefined },
            symbologyLayoutId: { serializeModes: ["initial"], default: undefined },
            symbology_layout_id: { serializeModes: ["initial"], default: undefined },
            getTokenUrl: { serializeModes: ["initial"], default: undefined },
        };
    }

    protected override async _onInitialize(): Promise<void> {
        await super._onInitialize();
        if (!this.title) this.title = "Add Layer";

        const attrs = (this as unknown as { node?: { attributes?: { get(key: string): unknown } } }).node?.attributes;
        const attr = (kebab: string, camel: string): string | undefined => {
            const v = attrs?.get(kebab) ?? attrs?.get(camel);
            return typeof v === "string" && v.trim() ? v.trim() : undefined;
        };

        this.webMapId = extractWebMapId(attr("web-map-id", "webMapId") || this.webMapId);
        this.primaryGroupId = extractGroupId(
            attr("primary-group-id", "primaryGroupId") || this.primary_group_id || this.primaryGroupId
        );
        this.serverUrl = normalizeServerUrl(
            attr("server-url", "serverUrl") || this.server_url || this.serverUrl || this.portalUrl
        );
        this.portalUrl = normalizePortalUrl(
            attr("portal-url", "portalUrl") || this.portal_url || this.portalUrl,
            this.serverUrl
        );
        this.myFilesServiceUrl = (
            attr("my-files-service-url", "myFilesServiceUrl") ||
            this.my_files_service_url ||
            this.myFilesServiceUrl ||
            DEFAULT_MY_FILES_SERVICE_URL
        ).trim();
        this.myFilesItemId = (
            attr("my-files-item-id", "myFilesItemId") ||
            this.my_files_item_id ||
            this.myFilesItemId ||
            DEFAULT_MY_FILES_ITEM_ID
        ).trim();
        this.symbologyLayoutId =
            attr("symbology-layout-id", "symbologyLayoutId") ||
            this.symbology_layout_id?.trim() ||
            this.symbologyLayoutId?.trim() ||
            undefined;
    }
}

export default CustomWidgetModel;
