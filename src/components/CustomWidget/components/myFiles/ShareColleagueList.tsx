import { Checkbox, EmptyState, initialsOf, ListRow, LoadingState, ScrollArea, SPACE } from "@geosynk/vsw-ui";
import { Box, Paper, Stack } from "@mui/material";
import * as React from "react";

import { formatUserFullName, type PortalGroupUser } from "../../../../services/myFilesGroupUsersService";

const INITIALS_TONES = ["info", "success", "warning", "neutral"] as const;

function pickInitialsTone(name: string): (typeof INITIALS_TONES)[number] {
    let hash = 0;
    for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
    return INITIALS_TONES[hash % INITIALS_TONES.length];
}

interface Props {
    users: PortalGroupUser[];
    selectedSet: Set<string>;
    loading: boolean;
    compact: boolean;
    onToggleUser: (username: string) => void;
}

export function ShareColleagueList({ users, selectedSet, loading, compact, onToggleUser }: Props): React.ReactElement {
    return (
        <Paper variant="outlined">
            {loading ? (
                <Box sx={{ py: SPACE.md }}>
                    <LoadingState variant="spinner" label="Loading project colleagues..." />
                </Box>
            ) : users.length === 0 ? (
                <Box sx={{ py: SPACE.sm }}>
                    <EmptyState icon="search" title="No matching colleagues" description="Try a different name." />
                </Box>
            ) : (
                <ScrollArea label="Project colleagues" maxHeight={compact ? 196 : 230}>
                    <Stack spacing={SPACE.none} sx={{ p: SPACE.xs }}>
                        {users.map(user => {
                            const isSelected = selectedSet.has(user.username.toLowerCase());
                            const fullName = user.fullName?.trim() || formatUserFullName(user.username);
                            return (
                                <ListRow
                                    key={user.username}
                                    size="sm"
                                    selected={isSelected}
                                    title={fullName}
                                    onClick={() => onToggleUser(user.username)}
                                    icon={
                                        <Box
                                            component="span"
                                            onClick={e => e.stopPropagation()}
                                            sx={{
                                                display: "inline-flex",
                                                "& .MuiFormControlLabel-root": { m: 0, gap: 0 },
                                                "& .MuiFormControlLabel-label": { display: "none" },
                                                "& .MuiCheckbox-root": { p: SPACE.none },
                                            }}
                                        >
                                            <Checkbox label="" checked={isSelected} onChange={() => onToggleUser(user.username)} />
                                        </Box>
                                    }
                                    trailing={
                                        <Box
                                            component="span"
                                            className={`vsui-status-badge vsui-tone-${pickInitialsTone(fullName)}`}
                                            // vertigis-rule-disable NO_COSMETIC_SX -- circular initials badge matching user mockup
                                            sx={{ width: 26, height: 26, p: 0, justifyContent: "center", borderRadius: "50%" }}
                                        >
                                            {initialsOf(fullName)}
                                        </Box>
                                    }
                                />
                            );
                        })}
                    </Stack>
                </ScrollArea>
            )}
        </Paper>
    );
}
