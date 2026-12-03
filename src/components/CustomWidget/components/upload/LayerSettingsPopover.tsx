import { Button, ButtonBar, PopoverPanel, SPACE_ROLE, Tabs } from "@geosynk/vsw-ui";
import { Stack } from "@mui/material";
import * as React from "react";

import type {
    LayerLabelConfig,
    LayerSettingsPatch,
    LayerSymbology,
    UploadGeometryType,
} from "../../../../types/upload";
import { getDefaultLabelConfig, getDefaultSymbology } from "../../../../utils/symbologyUtils";
import { LayerLabelSettingsTab } from "./LayerLabelSettingsTab";
import { LayerStyleSettingsTab } from "./LayerStyleSettingsTab";

interface Props {
    anchorEl: HTMLElement | null;
    geometryType: UploadGeometryType;
    layerName: string;
    availableFields: string[];
    displayField?: string;
    identifyTitle?: string;
    symbology: LayerSymbology;
    labelConfig?: LayerLabelConfig;
    defaultColorIndex?: number;
    allowRename?: boolean;
    onChange: (patch: LayerSettingsPatch) => void;
    onClose: () => void;
}

type SettingsTabId = "style" | "labels";

export function LayerSettingsPopover({
    anchorEl,
    geometryType,
    layerName,
    availableFields,
    symbology,
    labelConfig,
    defaultColorIndex = 0,
    onChange,
    onClose,
}: Props): React.ReactElement {
    const isRaster = geometryType === "raster";
    const isCompositeCad = geometryType === "cad";
    const hideLabels = isRaster || (isCompositeCad && availableFields.length === 0);
    const [tabId, setTabId] = React.useState<SettingsTabId>("style");
    const activeLabel = labelConfig || getDefaultLabelConfig(availableFields);

    React.useEffect(() => {
        if (hideLabels && tabId === "labels") setTabId("style");
    }, [hideLabels, tabId]);

    const tabs = React.useMemo(() => {
        const items: { value: SettingsTabId; label: string }[] = [{ value: "style", label: "Style" }];
        if (!hideLabels) items.push({ value: "labels", label: "Labels" });
        return items;
    }, [hideLabels]);

    return (
        <PopoverPanel
            open={Boolean(anchorEl)}
            anchorEl={anchorEl}
            onClose={onClose}
            title="Layer Settings"
            subtitle={layerName}
            width={340}
            anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
            transformOrigin={{ vertical: "top", horizontal: "right" }}
            footer={
                <ButtonBar
                    start={
                        <Button
                            variant="ghost"
                            size="sm"
                            icon="reset"
                            onClick={() =>
                                onChange({
                                    symbology: getDefaultSymbology(geometryType, defaultColorIndex),
                                    labelConfig: getDefaultLabelConfig(availableFields),
                                })
                            }
                        >
                            Reset
                        </Button>
                    }
                >
                    <Button variant="primary" size="sm" onClick={onClose}>
                        Done
                    </Button>
                </ButtonBar>
            }
        >
            <Stack spacing={SPACE_ROLE.fieldGap}>
                {tabs.length > 1 && (
                    <Tabs<SettingsTabId>
                        label="Layer settings tabs"
                        fullWidth
                        tabs={tabs}
                        value={tabId}
                        onChange={setTabId}
                    />
                )}

                {tabId === "style" && (
                    <LayerStyleSettingsTab
                        geometryType={geometryType}
                        symbology={symbology}
                        onChange={nextSym => onChange({ symbology: nextSym })}
                    />
                )}

                {tabId === "labels" && !hideLabels && (
                    <LayerLabelSettingsTab
                        availableFields={availableFields}
                        labelConfig={activeLabel}
                        onChange={nextLabel => onChange({ labelConfig: nextLabel })}
                    />
                )}
            </Stack>
        </PopoverPanel>
    );
}
