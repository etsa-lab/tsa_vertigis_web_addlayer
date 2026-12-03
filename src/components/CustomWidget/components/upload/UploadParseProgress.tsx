import { Icon, ProgressBar, SPACE, SPACE_ROLE } from "@geosynk/vsw-ui";
import { Paper, Stack, Typography } from "@mui/material";
import * as React from "react";

interface Props {
    fileName?: string;
}

function getParseStageLabel(progress: number): string {
    if (progress < 35) return "Reading file contents...";
    if (progress < 70) return "Extracting layers...";
    return "Inspecting features & CRS...";
}

export function UploadParseProgress({ fileName }: Props): React.ReactElement {
    const [progress, setProgress] = React.useState(12);

    React.useEffect(() => {
        setProgress(12);
        const timer = window.setInterval(() => {
            setProgress(prev => {
                if (prev >= 94) return 94;
                const step = Math.max(1, (94 - prev) * 0.14);
                return Math.min(94, prev + step);
            });
        }, 140);
        return () => window.clearInterval(timer);
    }, [fileName]);

    return (
        <Paper variant="outlined">
            <Stack spacing={SPACE.xs} sx={{ p: SPACE_ROLE.cardPadding }}>
                {fileName && (
                    <Stack direction="row" spacing={SPACE.xs} alignItems="center" sx={{ minWidth: 0 }}>
                        <Icon name="layers" />
                        <Typography variant="caption" color="text.secondary" noWrap>
                            {fileName}
                        </Typography>
                    </Stack>
                )}
                <ProgressBar
                    value={progress}
                    label={getParseStageLabel(progress)}
                    detail={`${Math.round(progress)}%`}
                    tone="accent"
                />
            </Stack>
        </Paper>
    );
}
