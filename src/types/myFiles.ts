/**
 * Type definitions and storage provider contract for the My Files subsystem.
 * Supports local JSON file persistence (PoC) and ArcGIS Feature Service backend swap-in.
 */

import type { CadGpResults } from "../services/addLayerCadGpService";
import type { LayerLabelConfig, LayerSymbology, ParsedUploadData, SupportedCrs, UploadGeometryType, UploadOptions } from "./upload";

export type MyFileShareScope = "private" | "colleagues" | "project";

export interface MyFileSharePermissions {
    allowReshare?: boolean;
    allowDelete?: boolean;
}

export interface SavedLayerStyle {
    rendererJson?: Record<string, any>;
    opacity?: number;
    labelsVisible?: boolean;
    labelingInfoJson?: Record<string, any>[];
}

export interface MyFileSubItemConfig {
    name: string;
    displayName?: string;
    geometryType?: UploadGeometryType;
    availableFields?: string[];
    selectedCrs?: SupportedCrs;
    symbology?: LayerSymbology;
    savedStyle?: SavedLayerStyle;
    displayField?: string;
    identifyTitle?: string;
    labelConfig?: LayerLabelConfig;
    shareScope?: MyFileShareScope;
    sharedWith?: string[];
    allowReshare?: boolean;
    allowDelete?: boolean;
}

export interface MyFileTabularMapping {
    xField?: string;
    yField?: string;
    zField?: string;
    symbology?: LayerSymbology;
    displayField?: string;
    identifyTitle?: string;
    labelConfig?: LayerLabelConfig;
}

export type MyFilePayload =
    | {
          kind: "raw-file";
          base64: string;
          mimeType: string;
          selectedSubNames?: string[];
          itemConfigs?: Record<string, MyFileSubItemConfig>;
          tabularConfig?: MyFileTabularMapping;
          savedStyle?: SavedLayerStyle;
      }
    | {
          kind: "cad-cached";
          gpResults: CadGpResults;
          symbology?: LayerSymbology;
          savedStyle?: SavedLayerStyle;
          labelConfig?: LayerLabelConfig;
      }
    | {
          kind: "remote-attachment";
          objectId: number;
          subKind: "raw-file" | "cad-cached";
          selectedSubNames?: string[];
          itemConfigs?: Record<string, MyFileSubItemConfig>;
          tabularConfig?: MyFileTabularMapping;
          symbology?: LayerSymbology;
          savedStyle?: SavedLayerStyle;
          styleAttachment?: boolean;
          labelConfig?: LayerLabelConfig;
      };

export interface MyFileRecord {
    id: string;
    fileName: string;
    fileExt: string;
    fileSizeBytes: number;
    layerName: string;
    category: string;
    categoryIcon: string;
    crs: SupportedCrs;
    owner: string;
    shareScope: MyFileShareScope;
    sharedWith: string[];
    allowReshare?: boolean;
    allowDelete?: boolean;
    createdAt: string;
    updatedAt: string;
    payload: MyFilePayload;
}

export interface MyFileLibraryDocument {
    version: 1;
    records: MyFileRecord[];
}

export interface MyFileSaveConfig {
    save: boolean;
    shareScope: MyFileShareScope;
    sharedWith: string[];
}

export interface MyFilesStorageProvider {
    listAccessibleRecords(currentUser: string, forceRefresh?: boolean): Promise<MyFileRecord[]>;
    saveRecord(record: MyFileRecord): Promise<void>;
    updateSharing(recordId: string, shareScope: MyFileShareScope, sharedWith: string[]): Promise<MyFileRecord | null>;
    deleteRecord(recordId: string): Promise<void>;
}

export interface SessionUploadEntry {
    id: string;
    file: File;
    parsedData: ParsedUploadData;
    options: UploadOptions;
    createdLayers: any[];
    fileName: string;
    fileSizeBytes: number;
    layerName: string;
    category: string;
    categoryIcon: string;
    subNames: string[];
    createdAt: string;
}

export interface ExistingFileSummary {
    id: string;
    fileName: string;
    layerName: string;
    subNames?: string[];
    fileSizeBytes: number;
    category: string;
    isUnsaved?: boolean;
}
