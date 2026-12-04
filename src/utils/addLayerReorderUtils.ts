/**
 * Pure tree reordering utilities and ArcGIS Map Z-order overlay synchronization
 * for Main Groups, SubGroups (including nested Geodatabase subgroups), and Layers.
 */

import type Layer from "@arcgis/core/layers/Layer";
import type { MapModel } from "@vertigis/web/mapping";

import { getEsriMap } from "../services/addLayerMapService";
import type { LayerNode, MainGroupNode, SubGroupNode } from "../types/addLayer";

export interface CatalogOrderState {
    mainGroupKeys: string[];
    subGroupKeysByParent: Record<string, string[]>;
    layerIdsByParent: Record<string, string[]>;
    childOrderByParent: Record<string, string[]>;
}

export const INITIAL_CATALOG_ORDER: CatalogOrderState = {
    mainGroupKeys: [],
    subGroupKeysByParent: {},
    layerIdsByParent: {},
    childOrderByParent: {},
};

function resolveMixedChildOrder(subGroups: SubGroupNode[], layers: LayerNode[], saved?: string[]): string[] {
    const base = [...subGroups.map(s => s.key), ...layers.map(l => l.id)];
    if (!saved || saved.length === 0 || base.length <= 1) return base;
    return sortByOrderList(base, k => k, saved);
}

function sortByOrderList<T>(items: T[], getKey: (item: T) => string, orderedKeys?: string[]): T[] {
    if (!orderedKeys || orderedKeys.length === 0 || items.length <= 1) return items;
    const indexMap = new Map<string, number>();
    orderedKeys.forEach((k, idx) => indexMap.set(k, idx));
    return [...items].sort((a, b) => {
        const idxA = indexMap.get(getKey(a));
        const idxB = indexMap.get(getKey(b));
        if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
        if (idxA !== undefined) return -1;
        if (idxB !== undefined) return 1;
        return 0;
    });
}

function swapInKeyArray(currentKeys: string[], targetKey: string, direction: "up" | "down"): string[] {
    const idx = currentKeys.indexOf(targetKey);
    if (idx < 0) return currentKeys;
    const swapIdx = direction === "up" ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= currentKeys.length) return currentKeys;
    const next = [...currentKeys];
    [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
    return next;
}

function orderSubGroup(sg: SubGroupNode, order: CatalogOrderState): SubGroupNode {
    const orderedLayers = sortByOrderList(sg.layers, l => l.id, order.layerIdsByParent[sg.key]);
    const orderedNested = sg.subGroups
        ? sortByOrderList(sg.subGroups, n => n.key, order.subGroupKeysByParent[sg.key]).map(n => orderSubGroup(n, order))
        : undefined;
    const childOrder = resolveMixedChildOrder(orderedNested || [], orderedLayers, order.childOrderByParent[sg.key]);
    return {
        ...sg,
        layers: orderedLayers,
        ...(orderedNested ? { subGroups: orderedNested } : {}),
        childOrder,
    };
}

export function applyCatalogOrder(catalog: MainGroupNode[], order: CatalogOrderState): MainGroupNode[] {
    const orderedMain = sortByOrderList(catalog, mg => mg.key, order.mainGroupKeys);
    return orderedMain.map(mg => {
        const directLayers = sortByOrderList(mg.directLayers, l => l.id, order.layerIdsByParent[mg.key]);
        const subGroups = sortByOrderList(mg.subGroups, sg => sg.key, order.subGroupKeysByParent[mg.key]).map(sg => orderSubGroup(sg, order));
        return {
            ...mg,
            directLayers,
            subGroups,
            childOrder: resolveMixedChildOrder(subGroups, directLayers, order.childOrderByParent[mg.key]),
        };
    });
}

export function moveMainGroupInOrder(
    currentCatalog: MainGroupNode[],
    prev: CatalogOrderState,
    groupKey: string,
    direction: "up" | "down"
): CatalogOrderState {
    const currentKeys = currentCatalog.map(g => g.key);
    return { ...prev, mainGroupKeys: swapInKeyArray(currentKeys, groupKey, direction) };
}

function findParentChildren(catalog: MainGroupNode[], parentKey: string): { subGroups: SubGroupNode[]; layers: LayerNode[]; childOrder?: string[] } {
    for (const mg of catalog) {
        if (mg.key === parentKey) return { subGroups: mg.subGroups, layers: mg.directLayers, childOrder: mg.childOrder };
        for (const sg of mg.subGroups) {
            if (sg.key === parentKey) return { subGroups: sg.subGroups || [], layers: sg.layers, childOrder: sg.childOrder };
            for (const nsg of sg.subGroups || []) {
                if (nsg.key === parentKey) return { subGroups: [], layers: nsg.layers, childOrder: nsg.childOrder };
            }
        }
    }
    return { subGroups: [], layers: [] };
}

function moveChildInParent(
    currentCatalog: MainGroupNode[],
    prev: CatalogOrderState,
    parentKey: string,
    targetKey: string,
    direction: "up" | "down"
): CatalogOrderState {
    const { subGroups, layers, childOrder } = findParentChildren(currentCatalog, parentKey);
    const currentMixed = resolveMixedChildOrder(subGroups, layers, childOrder || prev.childOrderByParent[parentKey]);
    const nextMixed = swapInKeyArray(currentMixed, targetKey, direction);
    const subKeySet = new Set(subGroups.map(s => s.key));
    const layerIdSet = new Set(layers.map(l => l.id));
    return {
        ...prev,
        childOrderByParent: { ...prev.childOrderByParent, [parentKey]: nextMixed },
        subGroupKeysByParent: { ...prev.subGroupKeysByParent, [parentKey]: nextMixed.filter(k => subKeySet.has(k)) },
        layerIdsByParent: { ...prev.layerIdsByParent, [parentKey]: nextMixed.filter(k => layerIdSet.has(k)) },
    };
}

export function moveSubGroupInOrder(
    currentCatalog: MainGroupNode[],
    prev: CatalogOrderState,
    parentKey: string,
    subGroupKey: string,
    direction: "up" | "down"
): CatalogOrderState {
    return moveChildInParent(currentCatalog, prev, parentKey, subGroupKey, direction);
}

export function moveLayerInOrder(
    currentCatalog: MainGroupNode[],
    prev: CatalogOrderState,
    parentKey: string,
    layerId: string,
    direction: "up" | "down"
): CatalogOrderState {
    return moveChildInParent(currentCatalog, prev, parentKey, layerId, direction);
}

function moveCollectionItemToTop(parent: any, item: Layer): void {
    const col = parent?.layers || parent;
    const len = col?.length ?? 0;
    if (len <= 1) return;
    const targetIdx = len - 1;
    const currentIdx = typeof col?.indexOf === "function" ? col.indexOf(item) : -1;
    if (currentIdx === targetIdx) return;
    if (typeof parent?.reorder === "function") parent.reorder(item, targetIdx);
    else if (typeof col?.reorder === "function") col.reorder(item, targetIdx);
}

function findChildByTitle(parent: any, title: string): any {
    const col = parent?.layers || parent;
    if (!col?.find) return null;
    const target = title.trim().toLowerCase();
    return (
        col.find(
            (l: Layer) =>
                Boolean((l as any).__addLayerManaged || (l as any).__addLayerNodeId) &&
                l.title?.trim().toLowerCase() === target
        ) || null
    );
}

function syncGroupInternalOrder(
    groupLayer: any,
    subGroups: SubGroupNode[],
    directLayers: LayerNode[],
    childOrder?: string[]
): void {
    if (!groupLayer?.layers) return;
    const subByKey = new Map(subGroups.map(s => [s.key, s] as const));
    const layerById = new Map(directLayers.map(l => [l.id, l] as const));
    const orderedKeys = resolveMixedChildOrder(subGroups, directLayers, childOrder);

    for (let i = orderedKeys.length - 1; i >= 0; i--) {
        const key = orderedKeys[i];
        const sg = subByKey.get(key);
        if (sg) {
            const subLayerOnMap = findChildByTitle(groupLayer, sg.title);
            if (subLayerOnMap && subLayerOnMap.type === "group" && !subLayerOnMap.__isCompositeUpload) {
                syncGroupInternalOrder(subLayerOnMap, sg.subGroups || [], sg.layers, sg.childOrder);
                moveCollectionItemToTop(groupLayer, subLayerOnMap);
            } else {
                const flatLayers = [...(sg.subGroups?.flatMap(n => n.layers) || []), ...sg.layers];
                for (let j = flatLayers.length - 1; j >= 0; j--) {
                    const leaf = findChildByTitle(groupLayer, flatLayers[j].title);
                    if (leaf) moveCollectionItemToTop(groupLayer, leaf);
                }
            }
            continue;
        }
        const direct = layerById.get(key);
        if (direct) {
            const child = findChildByTitle(groupLayer, direct.title);
            if (child) moveCollectionItemToTop(groupLayer, child);
        }
    }
}

export function syncMapLayerOrder(mapModel: MapModel | undefined, orderedCatalog: MainGroupNode[]): void {
    const map = mapModel ? getEsriMap(mapModel) : null;
    if (!map?.layers) return;

    for (let i = orderedCatalog.length - 1; i >= 0; i--) {
        const mg = orderedCatalog[i];
        if (mg.webMapId === "my-files") {
            for (let j = mg.subGroups.length - 1; j >= 0; j--) {
                const catSg = mg.subGroups[j];
                const catGroupOnMap = findChildByTitle(map, catSg.title);
                if (catGroupOnMap) {
                    syncGroupInternalOrder(catGroupOnMap, catSg.subGroups || [], catSg.layers, catSg.childOrder);
                    moveCollectionItemToTop(map, catGroupOnMap);
                }
            }
        } else {
            const mgOnMap = findChildByTitle(map, mg.title);
            if (mgOnMap) {
                syncGroupInternalOrder(mgOnMap, mg.subGroups, mg.directLayers, mg.childOrder);
                moveCollectionItemToTop(map, mgOnMap);
            }
        }
    }
}
