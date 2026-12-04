/**
 * Node-aware active/hidden map layer matching & lookup helpers.
 * Prevents layers with identical titles across different groups/categories from colliding.
 */

import type Layer from "@arcgis/core/layers/Layer";
import type { MapModel } from "@vertigis/web/mapping";

import type { ActiveLayerMapState, LayerNode } from "../types/addLayer";

export const EMPTY_ACTIVE_MAP_STATE: ActiveLayerMapState = {
    activeIds: new Set<string>(),
    hiddenIds: new Set<string>(),
    activeGroupTitles: new Set<string>(),
    hiddenGroupTitles: new Set<string>(),
    taggedGroupTitles: new Set<string>(),
    activeTitles: new Set<string>(),
    hiddenTitles: new Set<string>(),
};

function norm(v?: string): string {
    return (v || "").trim().toLowerCase();
}

export function getNodeGroupTitleKeys(node: LayerNode): { fullKey: string; leafKey: string } {
    const title = norm(node.title);
    if (node.webMapId === "my-files" || node.webMapId === "local-upload") {
        const cat = norm((node.subGroup || "Uploaded Files").split(" / ")[0]);
        const key = `${cat}::${title}`;
        return { fullKey: key, leafKey: key };
    }
    const main = norm(node.mainGroup);
    const sub = norm(node.subGroup);
    return { fullKey: sub ? `${main}::${sub}::${title}` : `${main}::${title}`, leafKey: `${sub || main}::${title}` };
}

export function isNodeActiveOnMap(node: LayerNode, state: ActiveLayerMapState): boolean {
    if (state.activeIds.has(node.id)) return true;
    const { fullKey, leafKey } = getNodeGroupTitleKeys(node);
    if (state.taggedGroupTitles.has(fullKey) || state.taggedGroupTitles.has(leafKey)) return false;
    if (state.activeGroupTitles.has(fullKey) || state.activeGroupTitles.has(leafKey)) return true;
    return !node.subGroup && (norm(node.mainGroup) === "general" || !node.mainGroup) && state.activeTitles.has(node.title);
}

export function isNodeHiddenOnMap(node: LayerNode, state: ActiveLayerMapState): boolean {
    if (state.activeIds.has(node.id)) return state.hiddenIds.has(node.id);
    const { fullKey, leafKey } = getNodeGroupTitleKeys(node);
    if (state.taggedGroupTitles.has(fullKey) || state.taggedGroupTitles.has(leafKey)) return false;
    if (state.activeGroupTitles.has(fullKey)) return state.hiddenGroupTitles.has(fullKey);
    if (state.activeGroupTitles.has(leafKey)) return state.hiddenGroupTitles.has(leafKey);
    return !node.subGroup && (norm(node.mainGroup) === "general" || !node.mainGroup) && state.hiddenTitles.has(node.title);
}

function setsEqual(a: Set<string>, b: Set<string>): boolean {
    if (a === b) return true;
    if (a.size !== b.size) return false;
    for (const v of a) if (!b.has(v)) return false;
    return true;
}

export function activeMapStatesEqual(a: ActiveLayerMapState, b: ActiveLayerMapState): boolean {
    return (
        setsEqual(a.activeIds, b.activeIds) &&
        setsEqual(a.hiddenIds, b.hiddenIds) &&
        setsEqual(a.activeGroupTitles, b.activeGroupTitles) &&
        setsEqual(a.hiddenGroupTitles, b.hiddenGroupTitles) &&
        setsEqual(a.taggedGroupTitles, b.taggedGroupTitles) &&
        setsEqual(a.activeTitles, b.activeTitles) &&
        setsEqual(a.hiddenTitles, b.hiddenTitles)
    );
}

function isAddLayerManaged(item: any, inManagedGroup: boolean): boolean {
    return inManagedGroup || Boolean(item?.__addLayerManaged) || Boolean(item?.__addLayerNodeId);
}

export function findLayerOnEsriMap(map: any, target: LayerNode | string): Layer | null {
    if (!map?.layers) return null;
    if (typeof target === "string") {
        const targetTitle = norm(target);
        const byTitle = (col: any, inManaged: boolean): Layer | null => {
            for (const item of col.toArray ? col.toArray() : col) {
                const isComposite = Boolean((item as any).__isCompositeUpload);
                const managed = isAddLayerManaged(item, inManaged);
                if (managed && (item.type !== "group" || isComposite) && norm(item.title) === targetTitle) return item;
                if (!isComposite && item.layers?.length) { const f = byTitle(item.layers, managed); if (f) return f; }
            }
            return null;
        };
        return byTitle(map.layers, false);
    }

    const { fullKey, leafKey } = getNodeGroupTitleKeys(target);
    const normTitle = norm(target.title);
    let groupMatch: Layer | null = null;
    let rootFallback: Layer | null = null;

    const searchNode = (col: any, parents: string[], inManaged: boolean): Layer | null => {
        for (const item of col.toArray ? col.toArray() : col) {
            const isComposite = Boolean((item as any).__isCompositeUpload);
            const managed = isAddLayerManaged(item, inManaged);
            if (managed && (item.type !== "group" || isComposite)) {
                const taggedId = (item as any).__addLayerNodeId as string | undefined;
                if (taggedId && taggedId === target.id) return item;
                if (norm(item.title) === normTitle) {
                    const chain = parents.map(p => norm(p)).filter(Boolean);
                    const itemFull = chain.length ? `${chain.join("::")}::${normTitle}` : normTitle;
                    const itemLeaf = chain.length ? `${chain[chain.length - 1]}::${normTitle}` : normTitle;
                    if (itemFull === fullKey || itemLeaf === leafKey) groupMatch = groupMatch || item;
                    else if (chain.length === 0) rootFallback = rootFallback || item;
                }
            }
            if (!isComposite && item.layers?.length) {
                const exact = searchNode(item.layers, item.title ? [...parents, item.title] : parents, managed);
                if (exact) return exact;
            }
        }
        return null;
    };
    return searchNode(map.layers, [], false) || groupMatch || rootFallback;
}

export function collectActiveLayerState(mapModel: MapModel): ActiveLayerMapState {
    const activeIds = new Set<string>(), hiddenIds = new Set<string>();
    const activeGroupTitles = new Set<string>(), hiddenGroupTitles = new Set<string>(), taggedGroupTitles = new Set<string>();
    const activeTitles = new Set<string>(), hiddenTitles = new Set<string>();
    const map = (mapModel as any)?.map || mapModel?.view?.map;
    if (!map?.layers) return EMPTY_ACTIVE_MAP_STATE;

    const collect = (col: any, parents: string[], parentHidden: boolean, inManaged: boolean) => {
        for (const item of col.toArray ? col.toArray() : col) {
            const isComposite = Boolean((item as any).__isCompositeUpload);
            const managed = isAddLayerManaged(item, inManaged);
            const isHidden = parentHidden || !item.visible;
            if (managed && (item.type !== "group" || isComposite) && item.title) {
                const taggedId = (item as any).__addLayerNodeId as string | undefined;
                const normTitle = norm(item.title);
                const chain = parents.map(p => norm(p)).filter(Boolean);
                const fullKey = chain.length ? `${chain.join("::")}::${normTitle}` : "";
                const leafKey = chain.length ? `${chain[chain.length - 1]}::${normTitle}` : "";
                if (taggedId) {
                    activeIds.add(taggedId);
                    if (isHidden) hiddenIds.add(taggedId);
                    if (fullKey) taggedGroupTitles.add(fullKey);
                    if (leafKey) taggedGroupTitles.add(leafKey);
                }
                if (fullKey) { activeGroupTitles.add(fullKey); if (isHidden) hiddenGroupTitles.add(fullKey); }
                if (leafKey && leafKey !== fullKey) { activeGroupTitles.add(leafKey); if (isHidden) hiddenGroupTitles.add(leafKey); }
                if (chain.length === 0) { activeTitles.add(item.title); if (isHidden) hiddenTitles.add(item.title); }
            }
            if (!isComposite && item.layers) collect(item.layers, item.title ? [...parents, item.title] : parents, isHidden, managed);
        }
    };
    collect(map.layers, [], false, false);
    return { activeIds, hiddenIds, activeGroupTitles, hiddenGroupTitles, taggedGroupTitles, activeTitles, hiddenTitles };
}
