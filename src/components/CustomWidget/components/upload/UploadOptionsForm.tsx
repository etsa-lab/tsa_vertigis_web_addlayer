import { Button, InlineMessage, Select, SPACE, SPACE_ROLE, TextField } from "@geosynk/vsw-ui";
import { Box, Paper, Stack, Typography } from "@mui/material";
import * as React from "react";

import type { ExistingFileSummary } from "../../../../types/myFiles";
import type { LayerSettingsPatch, ParsedUploadData, SupportedCrs, UploadOptions } from "../../../../types/upload";
import { SUPPORTED_CRS_OPTIONS } from "../../../../types/upload";
import { extractAttributeFields, getDefaultSymbology } from "../../../../utils/symbologyUtils";
import { CategoryIconBar } from "./CategoryIconBar";
import { LayerSettingsPopover } from "./LayerSettingsPopover";
import { TabularFieldMapping } from "./TabularFieldMapping";
import { UploadLayerList } from "./UploadLayerList";

interface Props {
    parsedData: ParsedUploadData;
    options: UploadOptions;
    onOptionsChange: (opts: UploadOptions) => void;
    availableCategories: string[];
    existingLayerMatches?: Map<string, ExistingFileSummary>;
    onToggleShapeSubItem?: (index: number) => void;
    onSelectAllShapeSubItems?: () => void;
    onDeselectAllShapeSubItems?: () => void;
    onChangeShapeItemCrs?: (index: number, crs: SupportedCrs) => void;
    onUpdateShapeItemSettings?: (index: number, patch: LayerSettingsPatch) => void;
}

const CUSTOM_CATEGORY_VALUE = "__custom__";
const CRS_OPTIONS = SUPPORTED_CRS_OPTIONS.map(c => ({ value: c.code, label: c.label }));

export function UploadOptionsForm({
    parsedData,
    options,
    onOptionsChange,
    availableCategories,
    existingLayerMatches,
    onToggleShapeSubItem,
    onSelectAllShapeSubItems,
    onDeselectAllShapeSubItems,
    onChangeShapeItemCrs,
    onUpdateShapeItemSettings,
}: Props): React.ReactElement {
    const [tabSettingsAnchor, setTabSettingsAnchor] = React.useState<HTMLElement | null>(null);
    const [useCustomCategory, setUseCustomCategory] = React.useState(false);

    const tabularSym = options.symbology || getDefaultSymbology("point", 0);
    const isTabular = parsedData.type === "tabular";
    const isCad = parsedData.type === "cad";
    const tabularData = isTabular ? parsedData.data : null;
    const shapeData = parsedData.type === "shapefile" ? parsedData.data : null;
    const tabularFields = React.useMemo(() => extractAttributeFields(tabularData?.headers), [tabularData]);

    const vectorItems = shapeData?.items || [];
    const showLayerName = isTabular || isCad || vectorItems.length === 1;
    const missingCrsCount = React.useMemo(
        () => vectorItems.filter(i => !i.detectedCrs && !i.detectedPrjName).length,
        [vectorItems]
    );

    const categoryOptions = React.useMemo(() => {
        const unique = Array.from(new Set(["Uploaded Files", ...availableCategories]));
        return [
            ...unique.map(c => ({ value: c, label: c })),
            { value: CUSTOM_CATEGORY_VALUE, label: "New category..." },
        ];
    }, [availableCategories]);

    const selectedCategoryValue = React.useMemo(() => {
        if (useCustomCategory) return CUSTOM_CATEGORY_VALUE;
        const exists = categoryOptions.some(o => o.value === options.targetCategory);
        return exists ? options.targetCategory : CUSTOM_CATEGORY_VALUE;
    }, [categoryOptions, options.targetCategory, useCustomCategory]);

    return (
        <Stack spacing={SPACE_ROLE.fieldGap}>
            <Stack direction="row" spacing={SPACE.sm} flexWrap="wrap" useFlexGap>
                {showLayerName && (
                    <Box sx={{ flex: 1, minWidth: 200 }}>
                        <TextField
                            label="Layer Name"
                            value={options.layerName}
                            onChange={layerName => onOptionsChange({ ...options, layerName })}
                        />
                    </Box>
                )}

                <Box sx={{ flex: 1, minWidth: 200 }}>
                    <Select<string>
                        label="Category / Group"
                        options={categoryOptions}
                        value={selectedCategoryValue}
                        onChange={val => {
                            if (val === CUSTOM_CATEGORY_VALUE) {
                                setUseCustomCategory(true);
                                onOptionsChange({ ...options, targetCategory: "" });
                            } else {
                                setUseCustomCategory(false);
                                onOptionsChange({ ...options, targetCategory: val });
                            }
                        }}
                    />
                </Box>
            </Stack>

            {selectedCategoryValue === CUSTOM_CATEGORY_VALUE && (
                <TextField
                    label="New Category Name"
                    placeholder="Enter new category name"
                    value={options.targetCategory}
                    onChange={targetCategory => onOptionsChange({ ...options, targetCategory })}
                />
            )}

            <CategoryIconBar
                selectedIcon={options.categoryIcon || "upload"}
                onSelectIcon={categoryIcon => onOptionsChange({ ...options, categoryIcon })}
            />

            {isTabular && (
                <Paper variant="outlined">
                    <Stack
                        direction="row"
                        alignItems="center"
                        justifyContent="space-between"
                        spacing={SPACE.sm}
                        sx={{ p: SPACE_ROLE.cardPadding }}
                    >
                        <Typography variant="caption">
                            Layer Settings (Style, Identify &amp; Labels)
                        </Typography>
                        <Button
                            size="sm"
                            icon="settings"
                            onClick={e => setTabSettingsAnchor(e.currentTarget)}
                        >
                            Configure
                        </Button>
                        <LayerSettingsPopover
                            anchorEl={tabSettingsAnchor}
                            geometryType="point"
                            layerName={options.layerName}
                            availableFields={tabularFields}
                            displayField={options.displayField}
                            identifyTitle={options.identifyTitle}
                            symbology={tabularSym}
                            labelConfig={options.labelConfig}
                            onChange={patch =>
                                onOptionsChange({
                                    ...options,
                                    ...(patch.name !== undefined ? { layerName: patch.name } : {}),
                                    ...(patch.displayField !== undefined ? { displayField: patch.displayField } : {}),
                                    ...(patch.identifyTitle !== undefined ? { identifyTitle: patch.identifyTitle } : {}),
                                    ...(patch.symbology ? { symbology: patch.symbology } : {}),
                                    ...(patch.labelConfig ? { labelConfig: patch.labelConfig } : {}),
                                })
                            }
                            onClose={() => setTabSettingsAnchor(null)}
                        />
                    </Stack>
                </Paper>
            )}

            {isCad && parsedData.type === "cad" && (
                <InlineMessage tone="warning">
                    <Typography variant="caption">
                        <strong>CAD ({parsedData.data.fileType.toUpperCase()}):</strong> Select the coordinate system below.
                    </Typography>
                </InlineMessage>
            )}

            {(isTabular || isCad) && (
                <Select<SupportedCrs>
                    label="Coordinate System (CRS)"
                    options={CRS_OPTIONS}
                    value={options.crs}
                    onChange={crs => onOptionsChange({ ...options, crs })}
                />
            )}

            {!isTabular && shapeData && vectorItems.length > 0 && missingCrsCount > 0 && (
                <InlineMessage tone="warning">
                    <Typography variant="caption">
                        <strong>CRS required for {missingCrsCount} layer(s):</strong> Select the coordinate system on each unmarked layer below.
                    </Typography>
                </InlineMessage>
            )}

            {isTabular && tabularData && (
                <TabularFieldMapping
                    tabularData={tabularData}
                    options={options}
                    onOptionsChange={onOptionsChange}
                />
            )}

            {!isTabular && shapeData && (shapeData.items?.length ?? 0) > 0 && onToggleShapeSubItem && (
                <UploadLayerList
                    items={shapeData.items || []}
                    existingLayerMatches={existingLayerMatches}
                    onToggleItem={onToggleShapeSubItem}
                    onSelectAll={onSelectAllShapeSubItems || (() => undefined)}
                    onDeselectAll={onDeselectAllShapeSubItems || (() => undefined)}
                    onChangeItemCrs={onChangeShapeItemCrs}
                    onUpdateItemSettings={onUpdateShapeItemSettings}
                />
            )}
        </Stack>
    );
}
