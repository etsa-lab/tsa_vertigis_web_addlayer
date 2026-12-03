import { Select, Slider, SPACE, SPACE_ROLE, Switch } from "@geosynk/vsw-ui";
import { ColorSwatchBar, DEFAULT_COLOR_PRESETS } from "@geosynk/vsw-ui/color";
import { Box, Stack } from "@mui/material";
import * as React from "react";

import type { LayerLabelConfig } from "../../../../types/upload";

interface Props {
    availableFields: string[];
    labelConfig: LayerLabelConfig;
    onChange: (next: LayerLabelConfig) => void;
}

export function LayerLabelSettingsTab({
    availableFields,
    labelConfig,
    onChange,
}: Props): React.ReactElement {
    const fields = React.useMemo(
        () => Array.from(new Set([...availableFields, "OBJECTID"])),
        [availableFields]
    );

    return (
        <Stack spacing={SPACE_ROLE.fieldGap}>
            <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={SPACE.sm}>
                <Switch
                    label="Show Labels on Map"
                    checked={labelConfig.enabled}
                    onChange={enabled => onChange({ ...labelConfig, enabled })}
                />
                <Switch
                    label="Bold"
                    checked={labelConfig.bold}
                    disabled={!labelConfig.enabled}
                    onChange={bold => onChange({ ...labelConfig, bold })}
                />
            </Stack>

            <Select
                size="sm"
                label="Label Attribute Field"
                disabled={!labelConfig.enabled}
                value={fields.includes(labelConfig.field) ? labelConfig.field : fields[0] || "OBJECTID"}
                options={fields.map(f => ({ value: f, label: f }))}
                onChange={field => onChange({ ...labelConfig, field })}
            />

            {labelConfig.enabled && (
                <Box>
                    <Stack spacing={SPACE_ROLE.fieldGap}>
                        <Slider
                            label="Label Font Size"
                            value={labelConfig.fontSize}
                            min={8}
                            max={24}
                            step={1}
                            format={n => `${n} px`}
                            onChange={fontSize => onChange({ ...labelConfig, fontSize })}
                        />

                        <ColorSwatchBar
                            label="Label Color"
                            size="sm"
                            alpha={false}
                            colors={DEFAULT_COLOR_PRESETS}
                            value={labelConfig.color}
                            onChange={color => onChange({ ...labelConfig, color })}
                        />

                        <ColorSwatchBar
                            label="Halo Color"
                            size="sm"
                            alpha={false}
                            colors={DEFAULT_COLOR_PRESETS}
                            value={labelConfig.haloColor}
                            onChange={haloColor => onChange({ ...labelConfig, haloColor })}
                        />

                        <Slider
                            label="Halo Width"
                            value={labelConfig.haloSize}
                            min={0}
                            max={3}
                            step={0.5}
                            format={n => `${n} px`}
                            onChange={haloSize => onChange({ ...labelConfig, haloSize })}
                        />
                    </Stack>
                </Box>
            )}
        </Stack>
    );
}
