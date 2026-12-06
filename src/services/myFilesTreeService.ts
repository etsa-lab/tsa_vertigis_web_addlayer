/**
 * Builds the collapsible "My Files" and "Shared With Me" catalog groups,
 * organized by each file's saved Category subgroup at the top of the AddLayer tree.
 * Multi-layer archives / File Geodatabases (.gdb.zip) are grouped under a nested collapsible SubGroupNode.
 */

import { resolveFileIconKey } from "../components/CustomWidget/components/upload/FileTypeIcon";
import type { LayerNode, MainGroupNode, SubGroupNode } from "../types/addLayer";
import type { MyFileRecord, MyFileSubItemConfig, SessionUploadEntry } from "../types/myFiles";
import type { UploadGeometryType } from "../types/upload";
import { getDefaultSymbology } from "../utils/symbologyUtils";

function inferGeometryType(rec: MyFileRecord): UploadGeometryType {
    const ext = rec.fileExt.toLowerCase();
    if (ext === "dgn" || ext === "dwg" || ext === "dxf") return "cad";
    if (ext === "pdf") return "raster";
    if (ext === "csv" || ext === "txt" || ext === "xls" || ext === "xlsx") return "point";
    return "polyline";
}

function inferSubItemGeometryType(subName: string, explicitGeom?: UploadGeometryType, rec?: MyFileRecord): UploadGeometryType {
    if (explicitGeom) return explicitGeom;
    const low = subName.toLowerCase();
    if (low.includes("poly") || low.includes("area") || low.includes("bound")) return "polygon";
    if (low.includes("point") || low.includes("pt") || low.includes("node")) return "point";
    return rec ? inferGeometryType(rec) : "polyline";
}

function getRecordSubNames(rec: MyFileRecord): string[] {
    const p = rec.payload.kind === "raw-file" || rec.payload.kind === "remote-attachment" ? rec.payload : null;
    const sel = p?.selectedSubNames;
    if (sel && sel.length > 0) return sel.filter(Boolean);
    return p?.itemConfigs ? Object.keys(p.itemConfigs).filter(Boolean) : [];
}

function isMultiLayerOrGdbRecord(rec: MyFileRecord, subNames: string[]): boolean {
    if (subNames.length > 1) return true;
    const isGdb = rec.fileName.toLowerCase().includes(".gdb") || rec.layerName.toLowerCase().includes(".gdb");
    return isGdb && subNames.length >= 1;
}

export function sessionEntryToVirtualRecord(entry: SessionUploadEntry, owner: string): MyFileRecord {
    const ext = entry.fileName.split(".").pop()?.toLowerCase() || "dat";
    if (entry.parsedData.type === "cad") {
        const meta = (entry.createdLayers[0] as any)?.__layerMeta || {};
        return {
            id: entry.id, fileName: entry.fileName, fileExt: ext, fileSizeBytes: entry.fileSizeBytes,
            layerName: entry.layerName, category: entry.category, categoryIcon: entry.categoryIcon,
            crs: entry.options.crs, owner, shareScope: "private", sharedWith: [],
            createdAt: entry.createdAt, updatedAt: entry.createdAt,
            payload: { kind: "cad-cached", gpResults: null, symbology: meta.sym, labelConfig: meta.labelConfig },
        };
    }
    if (entry.parsedData.type === "tabular") {
        return {
            id: entry.id, fileName: entry.fileName, fileExt: ext, fileSizeBytes: entry.fileSizeBytes,
            layerName: entry.layerName, category: entry.category, categoryIcon: entry.categoryIcon,
            crs: entry.options.crs, owner, shareScope: "private", sharedWith: [],
            createdAt: entry.createdAt, updatedAt: entry.createdAt,
            payload: {
                kind: "raw-file", base64: "", mimeType: entry.file.type || "text/csv",
                tabularConfig: {
                    xField: entry.options.xField, yField: entry.options.yField, zField: entry.options.zField,
                    symbology: entry.options.symbology, displayField: entry.options.displayField,
                    identifyTitle: entry.options.identifyTitle, labelConfig: entry.options.labelConfig,
                },
            },
        };
    }
    const itemConfigs: Record<string, MyFileSubItemConfig> = {};
    const selectedItems = entry.parsedData.data.items.filter(i => entry.subNames.includes(i.name));
    selectedItems.forEach(i => {
        itemConfigs[i.name] = {
            name: i.name, geometryType: i.geometryType,
            availableFields: Object.keys(i.rawGeoJson?.features?.[0]?.properties || {}).slice(0, 25),
            selectedCrs: i.selectedCrs, symbology: i.symbology, displayField: i.displayField,
            identifyTitle: i.identifyTitle, labelConfig: i.labelConfig,
        };
    });
    return {
        id: entry.id, fileName: entry.fileName, fileExt: ext, fileSizeBytes: entry.fileSizeBytes,
        layerName: entry.layerName, category: entry.category, categoryIcon: entry.categoryIcon,
        crs: entry.options.crs, owner, shareScope: "private", sharedWith: [],
        createdAt: entry.createdAt, updatedAt: entry.createdAt,
        payload: { kind: "raw-file", base64: "", mimeType: entry.file.type || "application/octet-stream", selectedSubNames: entry.subNames, itemConfigs },
    };
}

function toMyFileLayerNode(rec: MyFileRecord, mainGroupTitle: string, isOwner: boolean, isUnsaved = false): LayerNode {
    const rawPayload = rec.payload.kind === "raw-file" ? rec.payload : null;
    const remotePayload = rec.payload.kind === "remote-attachment" ? rec.payload : null;
    const cadPayload = rec.payload.kind === "cad-cached" ? rec.payload : null;
    const firstItemCfg = (rawPayload?.itemConfigs || remotePayload?.itemConfigs)
        ? Object.values((rawPayload?.itemConfigs || remotePayload?.itemConfigs)!)[0]
        : undefined;
    const geomType = firstItemCfg?.geometryType || inferGeometryType(rec);
    const symbology = cadPayload?.symbology || remotePayload?.symbology || rawPayload?.tabularConfig?.symbology || remotePayload?.tabularConfig?.symbology || firstItemCfg?.symbology || getDefaultSymbology(geomType, 0);
    const activeLabel = cadPayload?.labelConfig || remotePayload?.labelConfig || rawPayload?.tabularConfig?.labelConfig || remotePayload?.tabularConfig?.labelConfig || firstItemCfg?.labelConfig;

    return {
        id: `myfile::${rec.id}`, title: rec.layerName || rec.fileName, mainGroup: mainGroupTitle,
        subGroup: rec.category || "Uploaded Files", webMapId: "my-files", iconKey: rec.categoryIcon || "upload",
        fileFormat: resolveFileIconKey(rec.fileName, rec.fileExt),
        geometryType: geomType, symbology,
        availableFields: firstItemCfg?.availableFields?.length ? firstItemCfg.availableFields : activeLabel?.field ? [activeLabel.field, "CADLayer"] : undefined,
        displayField: rawPayload?.tabularConfig?.displayField || remotePayload?.tabularConfig?.displayField || firstItemCfg?.displayField,
        identifyTitle: rawPayload?.tabularConfig?.identifyTitle || remotePayload?.tabularConfig?.identifyTitle || firstItemCfg?.identifyTitle,
        labelConfig: activeLabel, myFileId: rec.id,
        ...(isUnsaved ? { sessionUploadId: rec.id, isUnsavedUpload: true } : {}),
        owner: rec.owner, shareScope: rec.shareScope, sharedWith: rec.sharedWith, isOwner,
        allowReshare: Boolean(rec.allowReshare), allowDelete: Boolean(rec.allowDelete),
        canShare: !isUnsaved && (isOwner || Boolean(rec.allowReshare)),
        canDelete: isOwner || isUnsaved || Boolean(rec.allowDelete),
    };
}

function toMyFileSubGroupNode(
    rec: MyFileRecord, mainGroupTitle: string, cat: string, isOwner: boolean, subNames: string[], currentUser: string, isUnsaved = false
): SubGroupNode | null {
    const rawPayload = rec.payload.kind === "raw-file" ? rec.payload : null;
    const remotePayload = rec.payload.kind === "remote-attachment" ? rec.payload : null;
    const itemConfigs = rawPayload?.itemConfigs || remotePayload?.itemConfigs || {};
    const gdbTitle = rec.layerName || rec.fileName;
    const me = currentUser.trim().toLowerCase();

    const visibleSubNames = isOwner ? subNames : subNames.filter(subName => {
        const cfg = itemConfigs[subName];
        const scope = cfg?.shareScope ?? rec.shareScope;
        if (scope === "private") return false;
        return scope === "project" || (cfg?.sharedWith ?? rec.sharedWith ?? []).some(u => u.trim().toLowerCase() === me);
    });
    if (visibleSubNames.length === 0) return null;

    const layers: LayerNode[] = visibleSubNames.map((subName, idx) => {
        const cfg = itemConfigs[subName];
        const geomType = inferSubItemGeometryType(subName, cfg?.geometryType, rec);
        return {
            id: `myfile::${rec.id}::${subName}`, title: cfg?.displayName?.trim() || subName, mainGroup: mainGroupTitle,
            subGroup: `${cat} / ${gdbTitle}`, webMapId: "my-files", iconKey: rec.categoryIcon || "layers",
            geometryType: geomType, symbology: cfg?.symbology || getDefaultSymbology(geomType, idx),
            availableFields: cfg?.availableFields?.length ? cfg.availableFields : cfg?.labelConfig?.field ? [cfg.labelConfig.field] : undefined,
            displayField: cfg?.displayField, identifyTitle: cfg?.identifyTitle, labelConfig: cfg?.labelConfig,
            myFileId: rec.id, myFileSubName: subName,
            ...(isUnsaved ? { sessionUploadId: rec.id, isUnsavedUpload: true } : {}),
            owner: isOwner ? undefined : rec.owner, shareScope: cfg?.shareScope ?? rec.shareScope,
            sharedWith: cfg?.sharedWith ?? rec.sharedWith, isOwner,
            allowReshare: Boolean(cfg?.allowReshare ?? rec.allowReshare),
            allowDelete: Boolean(cfg?.allowDelete ?? rec.allowDelete),
            canShare: !isUnsaved && (isOwner || Boolean(cfg?.allowReshare ?? rec.allowReshare)),
            canDelete: isOwner || isUnsaved || Boolean(cfg?.allowDelete ?? rec.allowDelete),
        };
    });

    return {
        key: `${mainGroupTitle}::${cat}::${rec.id}`, title: gdbTitle, mainGroup: mainGroupTitle,
        webMapId: "my-files", iconKey: resolveFileIconKey(rec.fileName, rec.fileExt) || "layers", layers,
        myFileRecordNode: toMyFileLayerNode(rec, mainGroupTitle, isOwner, isUnsaved),
        count: layers.length, activeCount: 0,
    };
}

function buildCategorySubGroups(
    records: MyFileRecord[], mainGroupTitle: string, isOwner: boolean, currentUser: string, unsavedIds: Set<string>
): SubGroupNode[] {
    const byCategory = new Map<string, { iconKey?: string; layers: LayerNode[]; subGroupsByTitle: Map<string, SubGroupNode> }>();
    for (const rec of records) {
        const cat = rec.category?.trim() || "Uploaded Files";
        if (!byCategory.has(cat)) {
            byCategory.set(cat, { iconKey: rec.categoryIcon || "upload", layers: [], subGroupsByTitle: new Map() });
        }
        const bucket = byCategory.get(cat)!;
        const subNames = getRecordSubNames(rec);
        const isUnsaved = unsavedIds.has(rec.id);
        if (isMultiLayerOrGdbRecord(rec, subNames)) {
            const nested = toMyFileSubGroupNode(rec, mainGroupTitle, cat, isOwner, subNames, currentUser, isUnsaved);
            if (nested) {
                const mergeKey = nested.title.trim().toLowerCase();
                const existing = bucket.subGroupsByTitle.get(mergeKey);
                if (existing) {
                    const seenIds = new Set(existing.layers.map(l => l.id));
                    for (const layer of nested.layers) {
                        if (!seenIds.has(layer.id)) {
                            existing.layers.push(layer);
                            seenIds.add(layer.id);
                        }
                    }
                    existing.count = existing.layers.length;
                    if (!existing.myFileRecordNode && nested.myFileRecordNode) {
                        existing.myFileRecordNode = nested.myFileRecordNode;
                    }
                } else {
                    bucket.subGroupsByTitle.set(mergeKey, nested);
                }
            }
        } else {
            bucket.layers.push(toMyFileLayerNode(rec, mainGroupTitle, isOwner, isUnsaved));
        }
    }
    return Array.from(byCategory.entries()).map(([catTitle, entry]) => {
        const subGroups = Array.from(entry.subGroupsByTitle.values());
        return {
            key: `${mainGroupTitle}::${catTitle}`, title: catTitle, mainGroup: mainGroupTitle,
            webMapId: "my-files", iconKey: entry.iconKey, layers: entry.layers,
            subGroups: subGroups.length > 0 ? subGroups : undefined,
            count: entry.layers.length + subGroups.reduce((acc, s) => acc + s.count, 0),
            activeCount: 0,
        };
    });
}

export function buildMyFilesGroups(
    records: MyFileRecord[],
    currentUser: string,
    sessionUploads: SessionUploadEntry[] = []
): MainGroupNode[] {
    const me = currentUser.trim().toLowerCase();
    const ownedRecords: MyFileRecord[] = [];
    const sharedRecords: MyFileRecord[] = [];
    for (const rec of records) {
        if (rec.owner.trim().toLowerCase() === me) ownedRecords.push(rec);
        else sharedRecords.push(rec);
    }

    const unsavedIds = new Set(sessionUploads.map(s => s.id));
    const sessionVirtual = sessionUploads.map(s => sessionEntryToVirtualRecord(s, currentUser));
    const ownedSubGroups = buildCategorySubGroups([...sessionVirtual, ...ownedRecords], "My Files", true, currentUser, unsavedIds);
    const sharedSubGroups = buildCategorySubGroups(sharedRecords, "Shared With Me", false, currentUser, new Set());
    const ownedTotal = ownedSubGroups.reduce((acc, sg) => acc + sg.count, 0);
    const sharedTotal = sharedSubGroups.reduce((acc, sg) => acc + sg.count, 0);

    const groups: MainGroupNode[] = [{
        key: "My Files::my-files", title: "My Files", webMapId: "my-files", iconKey: "personal",
        subGroups: ownedSubGroups, directLayers: [], count: ownedTotal, activeCount: 0,
    }];
    if (sharedTotal > 0) {
        groups.push({
            key: "Shared With Me::shared-files", title: "Shared With Me", webMapId: "my-files", iconKey: "shared",
            subGroups: sharedSubGroups, directLayers: [], count: sharedTotal, activeCount: 0,
        });
    }
    return groups;
}
