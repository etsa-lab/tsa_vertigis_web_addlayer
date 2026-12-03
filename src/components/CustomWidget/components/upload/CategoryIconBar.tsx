import { Field, IconButton, SPACE } from "@geosynk/vsw-ui";
import { Stack } from "@mui/material";
import * as React from "react";

import { CATEGORY_ICON_OPTIONS } from "../AddLayerGroupIcon";

interface Props {
    selectedIcon: string;
    onSelectIcon: (iconKey: string) => void;
}

export function CategoryIconBar({ selectedIcon, onSelectIcon }: Props): React.ReactElement {
    return (
        <Field label="Category Icon">
            <Stack direction="row" spacing={SPACE.xs} flexWrap="wrap" useFlexGap>
                {CATEGORY_ICON_OPTIONS.map(opt => (
                    <IconButton
                        key={opt.key}
                        icon={opt.render()}
                        label={opt.label}
                        tooltip={false}
                        size="sm"
                        variant={selectedIcon === opt.key ? "outlined" : "ghost"}
                        selected={selectedIcon === opt.key}
                        onClick={() => onSelectIcon(opt.key)}
                    />
                ))}
            </Stack>
        </Field>
    );
}
