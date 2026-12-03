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

/**
 * Expands only the specific GroupTree branch(es) containing `targetIds` (e.g. newly uploaded
 * layers under My Files) without remounting or expanding unrelated catalog categories.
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
