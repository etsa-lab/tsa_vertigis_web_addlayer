/**
 * Catalog builders and tree structure merging helpers for AddLayer component.
 */

import type { ActiveLayerMapState, LayerNode, MainGroupNode, ResolvedLayerSpec, SubGroupNode } from "../types/addLayer";
import { isNodeActiveOnMap } from "./addLayerActiveState";

function toResolvedSpec(item: any, parentItem?: any): ResolvedLayerSpec | undefined {
    if (!item?.url) return undefined;
    return {
        url: item.url,
        title: item.title || item.name || "Untitled Layer",
        itemId: item.itemId || parentItem?.itemId,
        layerType: item.layerType || parentItem?.layerType,
        showLabels: item.showLabels ?? parentItem?.showLabels,
        layerDefinition: item.layerDefinition,
        popupInfo: item.popupInfo,
    };
}

function collectLeafLayers(
    items: any[],
    mainTitle: string,
    subTitle: string | undefined,
    webMapId: string,
    parentItem?: any,
    prefix = ""
): LayerNode[] {
    const out: LayerNode[] = [];
    items.forEach((entry, idx) => {
        if (!entry) return;
        const entryTitle = entry.title || entry.name || `Layer ${idx + 1}`;
        if (Array.isArray(entry.layers) && entry.layers.length > 0) {
            const nextPrefix = prefix ? `${prefix} / ${entryTitle}` : entryTitle;
            out.push(...collectLeafLayers(entry.layers, mainTitle, subTitle, webMapId, entry, nextPrefix));
        } else if (entry.url) {
            const displayTitle = prefix ? `${prefix} — ${entryTitle}` : entryTitle;
            const id = `${webMapId}::${mainTitle}::${subTitle || ""}::${idx}::${displayTitle}`;
            out.push({
                id,
                title: displayTitle,
                mainGroup: mainTitle,
                subGroup: subTitle,
                webMapId,
                layerType: entry.layerType || parentItem?.layerType,
                spec: toResolvedSpec({ ...entry, title: entryTitle }, parentItem),
            });
        }
    });
    return out;
}

export function buildCatalogFromWebMapData(webMapId: string, mapData: any): MainGroupNode[] {
    const operational: any[] = Array.isArray(mapData?.operationalLayers) ? mapData.operationalLayers : [];
    const groups: MainGroupNode[] = [];
    const rootDirect: LayerNode[] = [];

    operational.forEach((op, opIdx) => {
        if (!op) return;
        const opTitle = op.title || op.name || `Group ${opIdx + 1}`;

        if (Array.isArray(op.layers) && op.layers.length > 0) {
            const subGroups: SubGroupNode[] = [];
            const directLayers: LayerNode[] = [];

            op.layers.forEach((child: any, cIdx: number) => {
                if (!child) return;
                const childTitle = child.title || child.name || `Layer ${cIdx + 1}`;
                if (Array.isArray(child.layers) && child.layers.length > 0) {
                    const subLayers = collectLeafLayers(child.layers, opTitle, childTitle, webMapId, child);
                    if (subLayers.length > 0) {
                        subGroups.push({
                            key: `${webMapId}::${opTitle}::${childTitle}::${cIdx}`,
                            title: childTitle,
                            mainGroup: opTitle,
                            webMapId,
                            layers: subLayers,
                            count: subLayers.length,
                            activeCount: 0,
                        });
                    }
                } else if (child.url) {
                    directLayers.push({
                        id: `${webMapId}::${opTitle}::${cIdx}::${childTitle}`,
                        title: childTitle,
                        mainGroup: opTitle,
                        webMapId,
                        layerType: child.layerType || op.layerType,
                        spec: toResolvedSpec({ ...child, title: childTitle }, op),
                    });
                }
            });

            const count = directLayers.length + subGroups.reduce((acc, s) => acc + s.count, 0);
            if (count > 0) {
                groups.push({
                    key: `${webMapId}::${opTitle}::${opIdx}`,
                    title: opTitle,
                    webMapId,
                    subGroups,
                    directLayers,
                    count,
                    activeCount: 0,
                });
            }
        } else if (op.url) {
            rootDirect.push({
                id: `${webMapId}::General::${opIdx}::${opTitle}`,
                title: opTitle,
                mainGroup: "General",
                webMapId,
                layerType: op.layerType,
                spec: toResolvedSpec({ ...op, title: opTitle }),
            });
        }
    });

    if (rootDirect.length > 0) {
        const gen = groups.find(g => g.title.toLowerCase() === "general");
        if (gen) {
            gen.directLayers.push(...rootDirect);
            gen.count += rootDirect.length;
        } else {
            groups.push({
                key: `${webMapId}::General::root`,
                title: "General",
                webMapId,
                subGroups: [],
                directLayers: rootDirect,
                count: rootDirect.length,
                activeCount: 0,
            });
        }
    }

    return groups;
}

export interface FilterCatalogOptions {
    searchQuery: string;
    selectedCategory: string;
    selectedSubGroup: string;
    statusFilter: "all" | "active" | "inactive";
    selectionFilter: "all" | "selected" | "unselected";
    activeState: ActiveLayerMapState;
    selectedNodes: Map<string, LayerNode>;
    formatOwnerName?: (username?: string) => string;
}

function matchesLayerQuery(layer: LayerNode, query: string, formatOwnerName?: (username?: string) => string): boolean {
    if (layer.title.toLowerCase().includes(query)) return true;
    if (layer.owner) {
        if (layer.owner.toLowerCase().includes(query)) return true;
        if (formatOwnerName && formatOwnerName(layer.owner).toLowerCase().includes(query)) return true;
    }
    if (layer.sharedWith?.some(u => u.toLowerCase().includes(query) || Boolean(formatOwnerName && formatOwnerName(u).toLowerCase().includes(query)))) {
        return true;
    }
    return false;
}

export function filterCatalog(baseCatalog: MainGroupNode[], opts: FilterCatalogOptions): MainGroupNode[] {
    const query = opts.searchQuery.trim().toLowerCase();
    const matchesFilters = (l: LayerNode) => {
        const isActive = isNodeActiveOnMap(l, opts.activeState);
        if ((opts.statusFilter === "active" && !isActive) || (opts.statusFilter === "inactive" && isActive)) return false;
        const isSel = opts.selectedNodes.has(l.id);
        return !((opts.selectionFilter === "selected" && !isSel) || (opts.selectionFilter === "unselected" && isSel));
    };

    return baseCatalog
        .map((mainGroup): MainGroupNode | null => {
            if (opts.selectedCategory && mainGroup.title !== opts.selectedCategory) return null;
            const matchMain = query ? mainGroup.title.toLowerCase().includes(query) : false;
            const matchingDirect = opts.selectedSubGroup
                ? []
                : mainGroup.directLayers.filter(
                      l => matchesFilters(l) && (!query || matchMain || matchesLayerQuery(l, query, opts.formatOwnerName))
                  );
            const matchingSubGroups = mainGroup.subGroups
                .filter(sub => !opts.selectedSubGroup || sub.title === opts.selectedSubGroup)
                .map((sub): SubGroupNode | null => {
                    const matchSub = query ? sub.title.toLowerCase().includes(query) : false;
                    const matchingLayers = sub.layers.filter(
                        l => matchesFilters(l) && (!query || matchMain || matchSub || matchesLayerQuery(l, query, opts.formatOwnerName))
                    );
                    const matchingNested = (sub.subGroups || [])
                        .map((nested): SubGroupNode | null => {
                            const matchNested = query ? nested.title.toLowerCase().includes(query) : false;
                            const nLayers = nested.layers.filter(
                                l => matchesFilters(l) && (!query || matchMain || matchSub || matchNested || matchesLayerQuery(l, query, opts.formatOwnerName))
                            );
                            if (nLayers.length === 0) return null;
                            return {
                                ...nested,
                                layers: nLayers,
                                count: nLayers.length,
                                activeCount: nLayers.filter(l => isNodeActiveOnMap(l, opts.activeState)).length,
                            };
                        })
                        .filter((n): n is SubGroupNode => Boolean(n));
                    if (matchingLayers.length === 0 && matchingNested.length === 0) return null;
                    const subActive =
                        matchingLayers.filter(l => isNodeActiveOnMap(l, opts.activeState)).length +
                        matchingNested.reduce((acc, n) => acc + n.activeCount, 0);
                    return {
                        ...sub,
                        layers: matchingLayers,
                        subGroups: matchingNested.length > 0 ? matchingNested : undefined,
                        count: matchingLayers.length + matchingNested.reduce((acc, n) => acc + n.count, 0),
                        activeCount: subActive,
                    };
                })
                .filter((s): s is SubGroupNode => Boolean(s));

            const isEmptyButAlwaysVisible = mainGroup.webMapId === "my-files" && !query && !opts.selectedCategory && !opts.selectedSubGroup && opts.statusFilter === "all" && opts.selectionFilter === "all";
            if (matchingDirect.length === 0 && matchingSubGroups.length === 0 && !isEmptyButAlwaysVisible) return null;
            const totalCount = matchingDirect.length + matchingSubGroups.reduce((acc, s) => acc + s.count, 0);
            const totalActive =
                matchingDirect.filter(l => isNodeActiveOnMap(l, opts.activeState)).length +
                matchingSubGroups.reduce((acc, s) => acc + s.activeCount, 0);
            return {
                ...mainGroup,
                directLayers: matchingDirect,
                subGroups: matchingSubGroups,
                count: totalCount,
                activeCount: totalActive,
            };
        })
        .filter((m): m is MainGroupNode => Boolean(m));
}
