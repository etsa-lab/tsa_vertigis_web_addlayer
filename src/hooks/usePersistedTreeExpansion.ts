import * as React from "react";

import type { MainGroupNode } from "../types/addLayer";

/**
 * Module-scoped memory of expanded GroupTree title paths so switching VertiGIS tabs
 * (e.g. to Legend or Result Details) and returning restores the exact tree expansion state.
 */
let persistedExpandedPaths: string[][] = [];

function getGroupTitle(li: HTMLElement): string | null {
    const label = li.querySelector<HTMLElement>(":scope > .vsui-tree-header .vsui-tree-label");
    return label?.getAttribute("title") || label?.textContent || null;
}

function findMatchingGroupNode(root: ParentNode, depth: number, title: string): HTMLElement | null {
    const selector = `li.vsui-tree-group[data-depth="${Math.min(depth, 4)}"]`;
    const candidates = root.querySelectorAll<HTMLElement>(selector);
    for (const li of Array.from(candidates)) {
        if (getGroupTitle(li) === title) return li;
    }
    return null;
}

function readExpandedPathsFromDom(container: HTMLElement): string[][] {
    const paths: string[][] = [];
    const expandedHits = container.querySelectorAll<HTMLElement>('li.vsui-tree-group > .vsui-tree-header > .vsui-tree-hit[aria-expanded="true"]');

    for (const hit of Array.from(expandedHits)) {
        const chain: string[] = [];
        let cursor = hit.closest<HTMLElement>("li.vsui-tree-group");
        while (cursor && container.contains(cursor)) {
            const title = getGroupTitle(cursor);
            if (title) chain.unshift(title);
            cursor = cursor.parentElement?.closest<HTMLElement>("li.vsui-tree-group") ?? null;
        }
        if (chain.length > 0) paths.push(chain);
    }

    paths.sort((a, b) => a.length - b.length);
    return paths;
}

/**
 * Tracks user-expanded branches of vsw-ui's uncontrolled GroupTree and restores them
 * when the component remounts after switching VertiGIS tabs or clearing search filters.
 */
export function usePersistedTreeExpansion(
    containerRef: React.RefObject<HTMLElement | null>,
    catalog: MainGroupNode[],
    autoExpandAll: boolean
): void {
    const hasRestoredRef = React.useRef(false);
    const isRestoringRef = React.useRef(false);

    React.useEffect(() => {
        if (autoExpandAll) {
            hasRestoredRef.current = false;
            return;
        }
        if (hasRestoredRef.current || catalog.length === 0) return;
        const container = containerRef.current;
        if (!container) return;

        hasRestoredRef.current = true;
        const pathsToRestore = persistedExpandedPaths.slice();
        if (pathsToRestore.length === 0) return;

        let cancelled = false;
        let pending = pathsToRestore.length;
        const frameIds: number[] = [];
        isRestoringRef.current = true;

        const finishOne = () => {
            pending -= 1;
            if (pending <= 0) {
                frameIds.push(window.requestAnimationFrame(() => { isRestoringRef.current = false; }));
            }
        };

        const expandStep = (path: string[], depth: number, parentEl: ParentNode, attempt = 0) => {
            if (cancelled || depth >= path.length) {
                finishOne();
                return;
            }
            const groupEl = findMatchingGroupNode(parentEl, depth, path[depth]);
            if (!groupEl) {
                if (attempt < 2) {
                    frameIds.push(window.requestAnimationFrame(() => expandStep(path, depth, parentEl, attempt + 1)));
                } else {
                    finishOne();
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
                finishOne();
            }
        };

        frameIds.push(
            window.requestAnimationFrame(() => {
                for (const path of pathsToRestore) expandStep(path, 0, container, 0);
            })
        );

        return () => {
            cancelled = true;
            isRestoringRef.current = false;
            for (const id of frameIds) window.cancelAnimationFrame(id);
        };
    }, [autoExpandAll, catalog, containerRef]);

    React.useEffect(() => {
        if (autoExpandAll) return;
        const container = containerRef.current;
        if (!container || typeof MutationObserver === "undefined") return;

        const observer = new MutationObserver(() => {
            if (isRestoringRef.current) return;
            persistedExpandedPaths = readExpandedPathsFromDom(container);
        });
        observer.observe(container, { attributes: true, attributeFilter: ["aria-expanded"], subtree: true });

        return () => observer.disconnect();
    }, [autoExpandAll, containerRef]);
}
