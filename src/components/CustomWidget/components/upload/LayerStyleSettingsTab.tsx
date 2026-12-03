import { Slider, SPACE_ROLE, ToggleGroup } from "@geosynk/vsw-ui";
import { ColorField } from "@geosynk/vsw-ui/color";
import { Stack } from "@mui/material";
import * as React from "react";

import type { LayerSymbology, UploadGeometryType } from "../../../../types/upload";
import { SYMBOLOGY_PRESET_COLORS } from "../../../../utils/symbologyUtils";

interface Props {
    geometryType: UploadGeometryType;
    symbology: LayerSymbology;
    onChange: (next: LayerSymbology) => void;
}

export function LayerStyleSettingsTab({
    geometryType,
    symbology,
    onChange,
}: Props): React.ReactElement {
    const [colorTarget, setColorTarget] = React.useState<"fill" | "outline">("fill");
    const isOpacityOnly = geometryType === "raster" || geometryType === "cad";
    const hasOutline = geometryType === "polygon" || geometryType === "point";
    const activeTarget = hasOutline ? colorTarget : "fill";

    if (isOpacityOnly) {
        return (
            <Stack spacing={SPACE_ROLE.fieldGap}>
                <Slider
                    label="Transparency"
                    value={symbology.transparency}
                    min={0}
                    max={100}
                    step={5}
                    format={n => `${n}%`}
                    onChange={transparency => onChange({ ...symbology, transparency })}
                />
            </Stack>
        );
    }

    return (
        <Stack spacing={SPACE_ROLE.fieldGap}>
            {hasOutline && (
                <ToggleGroup<"fill" | "outline">
                    label="Color target"
                    size="sm"
                    fullWidth
                    value={activeTarget}
                    options={[
                        { value: "fill", label: "Fill Color" },
                        { value: "outline", label: "Outline Color" },
                    ]}
                    onChange={setColorTarget}
                />
            )}

            <ColorField
                label={
                    geometryType === "polyline"
                        ? "Line Color"
                        : activeTarget === "fill"
                          ? "Fill Color"
                          : "Outline Color"
                }
                alpha={false}
                presets={SYMBOLOGY_PRESET_COLORS}
                value={activeTarget === "fill" ? symbology.color : symbology.outlineColor}
                onChange={hex =>
                    onChange(
                        activeTarget === "fill"
                            ? { ...symbology, color: hex }
                            : { ...symbology, outlineColor: hex }
                    )
                }
            />

            <Slider
                label={geometryType === "polygon" ? "Fill Transparency" : "Transparency"}
                value={symbology.transparency}
                min={0}
                max={geometryType === "polygon" ? 100 : 95}
                step={5}
                format={n => `${n}%`}
                onChange={transparency => onChange({ ...symbology, transparency })}
            />

            {geometryType === "polyline" && (
                <Slider
                    label="Line Width"
                    value={symbology.width}
                    min={0.5}
                    max={12}
                    step={0.5}
                    format={n => `${n} px`}
                    onChange={width => onChange({ ...symbology, width })}
                />
            )}

            {geometryType === "point" && (
                <Slider
                    label="Point Size"
                    value={symbology.width}
                    min={4}
                    max={22}
                    step={0.5}
                    format={n => `${n} px`}
                    onChange={width => onChange({ ...symbology, width })}
                />
            )}

            {hasOutline && (
                <Slider
                    label="Outline Width"
                    value={symbology.outlineWidth}
                    min={0}
                    max={geometryType === "polygon" ? 8 : 5}
                    step={0.5}
                    format={n => `${n} px`}
                    onChange={outlineWidth => onChange({ ...symbology, outlineWidth })}
                />
            )}
        </Stack>
    );
}
