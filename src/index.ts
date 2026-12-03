import type { LibraryRegistry } from "@vertigis/web/config";
import {
    applyLayoutDesignerSettings,
    getLayoutDesignerSettings,
    getLayoutDesignerSettingsSchema,
    type ApplyLayoutDesignerSettingsArgs,
    type GetLayoutDesignerSettingsArgs,
    type LayoutDesignerSettings,
    type SettingsSchema,
} from "@vertigis/web/designer";
import CustomWidget, { CustomWidgetModel } from "./components/CustomWidget";
import type { CustomWidgetConfig } from "./components/CustomWidget/CustomWidgetModel";
import { initPortalAuth } from "./auth";
import { DEFAULT_CATALOG_WEBMAP_ID, DEFAULT_PORTAL_URL } from "./services/addLayerPortalService";
import { DEFAULT_MY_FILES_ITEM_ID, DEFAULT_MY_FILES_SERVICE_URL } from "./services/myFilesFeatureServiceProvider";
import { DEFAULT_PRIMARY_GROUP_ID } from "./services/myFilesGroupUsersService";

// Automatically initialize ArcGIS Enterprise Portal OAuth if configured via `npm run auth:portal`
// Guarded for development only: guest extension libraries must never register OAuth callbacks in production
if (process.env.NODE_ENV !== "production") {
    initPortalAuth();
}

const LAYOUT_NAMESPACE = "custom.dc89f4b7";
type AddLayerLayoutSettings = LayoutDesignerSettings & CustomWidgetConfig;

function safeTrim(val: unknown): string | undefined {
    if (typeof val !== "string") return undefined;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : undefined;
}

export default function (registry: LibraryRegistry): void {
    registry.registerComponent({
        category: "ETSA",
        iconId: "map",
        name: "add-layer",
        namespace: LAYOUT_NAMESPACE,
        earlyActivation: true,
        getComponentType: () => CustomWidget,
        itemType: "add-layer-model",
        title: "Add Layer",
        getLayoutDesignerSettingsSchema: async (
            args: GetLayoutDesignerSettingsArgs
        ): Promise<SettingsSchema<AddLayerLayoutSettings>> => {
            const baseSchema = await getLayoutDesignerSettingsSchema(args);
            return {
                ...baseSchema,
                settings: [
                    ...(baseSchema.settings || []),
                    {
                        id: "webMapId",
                        type: "text",
                        displayName: "Catalog WebMap ID or URL",
                        description:
                            "ArcGIS WebMap item ID or MapViewer URL containing the categorized Add Layer structure.",
                    },
                    {
                        id: "myFilesItemId",
                        type: "text",
                        displayName: "My Files Item ID",
                        description:
                            "ArcGIS Portal item ID for the My Files JSON / hosted storage item.",
                    },
                    {
                        id: "myFilesServiceUrl",
                        type: "text",
                        displayName: "My Files Feature Service URL",
                        description:
                            "Optional ArcGIS Hosted FeatureServer layer URL used to persist My Files records.",
                    },
                    {
                        id: "primaryGroupId",
                        type: "text",
                        displayName: "Primary Portal Group ID",
                        description:
                            "ArcGIS Portal group ID whose members appear in the My Files sharing picker.",
                    },
                    {
                        id: "symbologyLayoutId",
                        type: "text",
                        displayName: "Symbology Component / Panel Layout ID",
                        description:
                            "Layout ID of the published Symbology component or its wrapping panel in VertiGIS Designer. Leave blank to use the fallback bundle when no host Symbology component is present.",
                    },
                    {
                        id: "portalUrl",
                        type: "text",
                        displayName: "Portal Base URL",
                        description: "ArcGIS Enterprise Portal or ArcGIS Online URL (optional override).",
                    },
                ],
            };
        },
        getLayoutDesignerSettings: async (
            args: GetLayoutDesignerSettingsArgs
        ): Promise<AddLayerLayoutSettings> => {
            const baseSettings = await getLayoutDesignerSettings(args);
            const model = args.node.model as CustomWidgetModel | undefined;
            const attr = (key: string): unknown => args.node.attributes.get(key);
            return {
                ...baseSettings,
                webMapId:
                    (attr("web-map-id") as string) ||
                    (attr("webMapId") as string) ||
                    model?.webMapId ||
                    DEFAULT_CATALOG_WEBMAP_ID,
                myFilesItemId:
                    (attr("my-files-item-id") as string) ||
                    (attr("myFilesItemId") as string) ||
                    model?.myFilesItemId ||
                    DEFAULT_MY_FILES_ITEM_ID,
                myFilesServiceUrl:
                    (attr("my-files-service-url") as string) ||
                    (attr("myFilesServiceUrl") as string) ||
                    model?.myFilesServiceUrl ||
                    DEFAULT_MY_FILES_SERVICE_URL,
                primaryGroupId:
                    (attr("primary-group-id") as string) ||
                    (attr("primaryGroupId") as string) ||
                    model?.primaryGroupId ||
                    DEFAULT_PRIMARY_GROUP_ID,
                symbologyLayoutId:
                    (attr("symbology-layout-id") as string) ||
                    (attr("symbologyLayoutId") as string) ||
                    model?.symbologyLayoutId ||
                    "",
                portalUrl:
                    (attr("portal-url") as string) ||
                    (attr("portalUrl") as string) ||
                    model?.portalUrl ||
                    DEFAULT_PORTAL_URL,
            };
        },
        applyLayoutDesignerSettings: async (
            args: ApplyLayoutDesignerSettingsArgs<AddLayerLayoutSettings>
        ): Promise<void> => {
            await applyLayoutDesignerSettings(args);
            const { node, settings } = args;
            const setOrDelete = (kebab: string, val: string | undefined) => {
                if (val) node.attributes.set(kebab, val);
                else node.attributes.delete(kebab);
            };

            const cleanWebMap = safeTrim(settings.webMapId);
            const cleanMyFilesItem = safeTrim(settings.myFilesItemId);
            const cleanMyFilesService = safeTrim(settings.myFilesServiceUrl);
            const cleanPrimaryGroup = safeTrim(settings.primaryGroupId);
            const cleanSymbologyId = safeTrim(settings.symbologyLayoutId);
            const cleanPortal = safeTrim(settings.portalUrl);

            setOrDelete("web-map-id", cleanWebMap);
            setOrDelete("my-files-item-id", cleanMyFilesItem);
            setOrDelete("my-files-service-url", cleanMyFilesService);
            setOrDelete("primary-group-id", cleanPrimaryGroup);
            setOrDelete("symbology-layout-id", cleanSymbologyId);
            setOrDelete("portal-url", cleanPortal);

            const model = node.model as CustomWidgetModel | undefined;
            model?.updateConfig({
                webMapId: cleanWebMap || DEFAULT_CATALOG_WEBMAP_ID,
                myFilesItemId: cleanMyFilesItem || DEFAULT_MY_FILES_ITEM_ID,
                myFilesServiceUrl: cleanMyFilesService || DEFAULT_MY_FILES_SERVICE_URL,
                primaryGroupId: cleanPrimaryGroup || DEFAULT_PRIMARY_GROUP_ID,
                symbologyLayoutId: cleanSymbologyId || "",
                portalUrl: cleanPortal || DEFAULT_PORTAL_URL,
            });
        },
    });
    registry.registerModel({
        getModel: config => new CustomWidgetModel(config),
        itemType: "add-layer-model",
    });
}
