/**
 * Type definitions for VertiGIS AddLayer Component.
 */

import type { MyFileShareScope } from "./myFiles";
import type { LayerLabelConfig, LayerSymbology, UploadGeometryType } from "./upload";

export interface SubGroupRawConfig {
    title: string;
    layers: string[];
}

export type WebMapLayerRawItem = string | SubGroupRawConfig;

export interface WebMapCategoryMap {
    [webMapId: string]: WebMapLayerRawItem[];
}

export interface AddLayerRawConfig {
    serverUrl?: string;
    server_url?: string;
    portalUrl?: string;
    portal_url?: string;
    defaultWebMapId?: string;
    primaryGroupId?: string;
    primary_group_id?: string;
    getTokenURL?: string;
    getTokenUrl?: string;
    myFilesServiceUrl?: string;
    my_files_service_url?: string;
    myFilesItemId?: string;
    my_files_item_id?: string;
}

export interface LayerNode {
    id: string;
    title: string;
    mainGroup: string;
    subGroup?: string;
    webMapId: string;
    url?: string;
    layerType?: string;
    iconKey?: string;
    fileFormat?: string;
    geometryType?: UploadGeometryType;
    symbology?: LayerSymbology;
    availableFields?: string[];
    displayField?: string;
    identifyTitle?: string;
    labelConfig?: LayerLabelConfig;
    spec?: ResolvedLayerSpec;
    isOnMap?: boolean;
    isLoading?: boolean;
    errorMessage?: string;
    myFileId?: string;
    myFileSubName?: string;
    sessionUploadId?: string;
    isUnsavedUpload?: boolean;
    owner?: string;
    shareScope?: MyFileShareScope;
    sharedWith?: string[];
    isOwner?: boolean;
    canShare?: boolean;
    canDelete?: boolean;
    allowReshare?: boolean;
    allowDelete?: boolean;
}

export interface ActiveLayerMapState {
    activeIds: Set<string>;
    hiddenIds: Set<string>;
    activeGroupTitles: Set<string>;
    hiddenGroupTitles: Set<string>;
    taggedGroupTitles: Set<string>;
    activeTitles: Set<string>;
    hiddenTitles: Set<string>;
}

export interface SubGroupNode {
    key: string;
    title: string;
    mainGroup: string;
    webMapId: string;
    iconKey?: string;
    layers: LayerNode[];
    subGroups?: SubGroupNode[];
    childOrder?: string[];
    myFileRecordNode?: LayerNode;
    count: number;
    activeCount: number;
}

export interface MainGroupNode {
    key: string;
    title: string;
    webMapId: string;
    iconKey?: string;
    subGroups: SubGroupNode[];
    directLayers: LayerNode[];
    childOrder?: string[];
    count: number;
    activeCount: number;
}

export interface AddLayerFilterState {
    status: "all" | "active" | "inactive";
    selectedCategories: string[];
}

export interface ResolvedLayerSpec {
    url: string;
    title: string;
    itemId?: string;
    layerType?: string;
    showLabels?: boolean;
    layerDefinition?: {
        definitionExpression?: string;
        drawingInfo?: {
            renderer?: unknown;
            labelingInfo?: unknown[];
        };
    };
    popupInfo?: unknown;
}

export type AddLayerLoadItemStatus = "pending" | "loading" | "done" | "error";

export interface AddLayerLoadingProgressState {
    percent: number;
    message: string;
    jsonStatus: AddLayerLoadItemStatus;
    itemsStatus: AddLayerLoadItemStatus;
    verifiedItems: number;
    totalItems: number;
    isReady: boolean;
}
