import * as React from "react";

import type { MainGroupNode, SubGroupNode } from "../types/addLayer";

function findGroupTitlePaths(catalog: MainGroupNode[], targetIds: Set<string>): string[][] {
    const paths: string[][] = [];
    const walkSub = (sub: SubGroupNode, prefix: string[]) => {
        const nextPrefix = [...prefix, sub.title];
        if (sub.layers.some(l => targetIds.has(l.id))) {
            paths.push(nextPrefix);
        }
        sub.subGroups?.forEach(child => walkSub(child, nextPrefix));
    };
    for (const group of catalog) {
        if (group.directLayers.some(l => targetIds.has(l.id))) {
            paths.push([group.title]);
        }
        group.subGroups.forEach(sub => walkSub(sub, [group.title]));
    }
    return paths;
}

function findMatchingGroupNode(root: ParentNode, depth: number, title: string): HTMLElement | null {
    const selector = `li.vsui-tree-group[data-depth="${Math.min(depth, 4)}"]`;
    const candidates = root.querySelectorAll<HTMLElement>(selector);
    for (const li of Array.from(candidates)) {
        const label = li.querySelector<HTMLElement>(":scope > .vsui-tree-header .vsui-tree-label");
        if (label?.getAttribute("title") === title || label?.textContent === title) {
            return li;
        }
    }
    return null;
}

function getGroupTitle(li: HTMLElement): string | null {
    const label = li.querySelector<HTMLElement>(":scope > .vsui-tree-header .vsui-tree-label");
    return label?.getAttribute("title") || label?.textContent || null;
}

function getGroupChainKey(container: HTMLElement, li: HTMLElement): string {
    const chain: string[] = [];
    let cursor: HTMLElement | null = li;
    while (cursor && container.contains(cursor)) {
        const title = getGroupTitle(cursor);
        if (title) chain.unshift(title);
        cursor = cursor.parentElement?.closest<HTMLElement>("li.vsui-tree-group") ?? null;
    }
    return chain.join("::");
}

function collapseUnrelatedGroups(container: HTMLElement, targetPaths: string[][]): void {
    const allowedKeys = new Set<string>();
    for (const path of targetPaths) {
        for (let i = 0; i < path.length; i += 1) {
            allowedKeys.add(path.slice(0, i + 1).join("::"));
        }
    }
    const expandedHits = Array.from(
        container.querySelectorAll<HTMLButtonElement>(
            'li.vsui-tree-group > .vsui-tree-header > .vsui-tree-hit[aria-expanded="true"]'
        )
    );
    // Collapse deepest branches first so nested Collapse transitions stay clean
    for (let i = expandedHits.length - 1; i >= 0; i -= 1) {
        const hit = expandedHits[i];
        const li = hit.closest<HTMLElement>("li.vsui-tree-group");
        if (!li) continue;
        if (!allowedKeys.has(getGroupChainKey(container, li))) {
            hit.click();
        }
    }
}

/**
 * Collapses all unrelated GroupTree branches and expands only the specific branch(es)
 * containing `targetIds` (e.g. newly uploaded layers under My Files).
 */
export function useAutoExpandTreePaths(
    containerRef: React.RefObject<HTMLElement | null>,
    catalog: MainGroupNode[],
    targetIds?: Set<string>
): void {
    React.useEffect(() => {
        if (!targetIds || targetIds.size === 0) return;
        const container = containerRef.current;
        if (!container) return;

        const paths = findGroupTitlePaths(catalog, targetIds);
        if (paths.length === 0) return;

        let cancelled = false;
        const frameIds: number[] = [];

        const expandStep = (path: string[], depth: number, parentEl: ParentNode, attempt = 0) => {
            if (cancelled || depth >= path.length) return;
            const groupEl = findMatchingGroupNode(parentEl, depth, path[depth]);
            if (!groupEl) {
                if (attempt < 2) {
                    frameIds.push(window.requestAnimationFrame(() => expandStep(path, depth, parentEl, attempt + 1)));
                }
                return;
            }

            const hitBtn = groupEl.querySelector<HTMLButtonElement>(":scope > .vsui-tree-header > .vsui-tree-hit");
            if (hitBtn && hitBtn.getAttribute("aria-expanded") === "false") {
                hitBtn.click();
            }

            if (depth + 1 < path.length) {
                frameIds.push(window.requestAnimationFrame(() => expandStep(path, depth + 1, groupEl, 0)));
            } else {
                frameIds.push(
                    window.requestAnimationFrame(() => {
                        if (!cancelled) groupEl.scrollIntoView({ block: "nearest", behavior: "smooth" });
                    })
                );
            }
        };

        frameIds.push(
            window.requestAnimationFrame(() => {
                collapseUnrelatedGroups(container, paths);
                for (const path of paths) {
                    expandStep(path, 0, container, 0);
                }
            })
        );

        return () => {
            cancelled = true;
            for (const id of frameIds) window.cancelAnimationFrame(id);
        };
    }, [catalog, containerRef, targetIds]);
}
