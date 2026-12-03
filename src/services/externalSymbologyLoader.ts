import type * as React from "react";
import type { MapModel } from "@vertigis/web/mapping";

export const EXTERNAL_SYMBOLOGY_BUNDLE_URL =
    "https://storage.googleapis.com/etsa/vsweb%20component/tsa_vertigis_web_symbology.js";

export interface ExternalLayerStylerModel {
    map?: MapModel;
    defaultLayerId?: string;
    popover?: unknown;
    styleView?: string;
    catalogService?: {
        ensureLoaded?: () => Promise<void>;
    };
    initialize?: () => Promise<void>;
    destroy?: () => Promise<void> | void;
    refreshAvailableLayers?: () => Promise<void>;
    selectLayer?: (layerId: string) => void;
    closePanel?: () => Promise<void> | void;
}

export interface ExternalLayerStylerProps {
    id?: string;
    active?: boolean;
    model: ExternalLayerStylerModel;
    defaultLayerId?: string;
}

export interface ExternalSymbologyBundle {
    Component: React.ComponentType<ExternalLayerStylerProps>;
    createModel: (config: Record<string, unknown>) => ExternalLayerStylerModel;
}

type AmdRequireFn = (
    deps: string[],
    onLoad: (...mods: unknown[]) => void,
    onError?: (err: unknown) => void
) => void;

interface MockRegistry {
    registerIcon: (entry: unknown) => void;
    registerComponent: (entry: { name?: string; getComponentType?: () => React.ComponentType<ExternalLayerStylerProps> }) => void;
    registerModel: (entry: { itemType?: string; getModel?: (config: Record<string, unknown>) => ExternalLayerStylerModel }) => void;
    registerCommand: (entry: unknown) => void;
    registerOperation: (entry: unknown) => void;
    registerService: (entry: unknown) => void;
}

let cachedBundlePromise: Promise<ExternalSymbologyBundle> | null = null;

function resolveAmdRequire(): AmdRequireFn | null {
    const win = window as unknown as { require?: AmdRequireFn; requirejs?: AmdRequireFn };
    if (typeof win.require === "function") return win.require;
    if (typeof win.requirejs === "function") return win.requirejs;
    return null;
}

function extractBundleFromModule(mod: unknown): ExternalSymbologyBundle {
    const initFn =
        typeof mod === "function"
            ? (mod as (registry: MockRegistry) => void)
            : typeof (mod as { default?: unknown })?.default === "function"
              ? ((mod as { default: (registry: MockRegistry) => void }).default)
              : null;

    if (!initFn) {
        throw new Error("Symbology bundle did not export a VertiGIS library registration function.");
    }

    let Component: React.ComponentType<ExternalLayerStylerProps> | null = null;
    let createModel: ((config: Record<string, unknown>) => ExternalLayerStylerModel) | null = null;

    const mockRegistry: MockRegistry = {
        registerIcon: () => undefined,
        registerComponent: entry => {
            if (entry.getComponentType && (!Component || entry.name === "layer-styler")) {
                Component = entry.getComponentType();
            }
        },
        registerModel: entry => {
            if (entry.getModel && (!createModel || entry.itemType === "layer-styler-model")) {
                createModel = entry.getModel;
            }
        },
        registerCommand: () => undefined,
        registerOperation: () => undefined,
        registerService: () => undefined,
    };

    initFn(mockRegistry);

    if (!Component || !createModel) {
        throw new Error("Symbology bundle did not register a layer-styler component and model.");
    }

    return { Component, createModel };
}

/**
 * Dynamically loads the external VertiGIS Studio Web symbology library bundle via the host AMD loader
 * and extracts its React component and ComponentModel factory.
 */
export function loadExternalSymbologyBundle(
    url: string = EXTERNAL_SYMBOLOGY_BUNDLE_URL
): Promise<ExternalSymbologyBundle> {
    if (cachedBundlePromise) return cachedBundlePromise;

    cachedBundlePromise = new Promise<ExternalSymbologyBundle>((resolve, reject) => {
        const amdRequire = resolveAmdRequire();
        if (!amdRequire) {
            cachedBundlePromise = null;
            reject(new Error("VertiGIS AMD loader (window.require) is unavailable in this environment."));
            return;
        }

        const cacheBustedUrl = `${url}${url.includes("?") ? "&" : "?"}v=${Date.now()}`;
        amdRequire(
            [cacheBustedUrl],
            (loadedMod: unknown) => {
                try {
                    resolve(extractBundleFromModule(loadedMod));
                } catch (err) {
                    cachedBundlePromise = null;
                    reject(err instanceof Error ? err : new Error(String(err)));
                }
            },
            (err: unknown) => {
                cachedBundlePromise = null;
                reject(
                    err instanceof Error
                        ? err
                        : new Error(`Failed to load symbology bundle from ${url}.`)
                );
            }
        );
    });

    return cachedBundlePromise;
}
