/* vertigis-rule-disable-file HARDCODED_COLOR -- user-requested multi-color GIS Add Layer icon for the PanelBanner */
import * as React from "react";

export function AddLayerBannerIcon(): React.ReactElement {
    return (
        <svg
            width={24}
            height={24}
            viewBox="0 0 28 28"
            fill="none"
            aria-hidden="true"
        >
            {/* Bottom layer (deep royal blue) */}
            <path
                d="M13.8 15.4L2.8 19.8C2.3 20 2.3 20.6 2.8 20.8L13.2 25C13.6 25.15 14 25.15 14.4 25L24.8 20.8C25.3 20.6 25.3 20 24.8 19.8L13.8 15.4Z"
                fill="#1D4ED8"
                stroke="#1E3A8A"
                strokeWidth="0.9"
                strokeLinejoin="round"
            />
            {/* Middle layer (teal) */}
            <path
                d="M13.8 10.3L2.8 14.7C2.3 14.9 2.3 15.5 2.8 15.7L13.2 19.9C13.6 20.05 14 20.05 14.4 19.9L24.8 15.7C25.3 15.5 25.3 14.9 24.8 14.7L13.8 10.3Z"
                fill="#0D9488"
                stroke="#115E59"
                strokeWidth="0.9"
                strokeLinejoin="round"
            />
            {/* Top map layer (sky blue) */}
            <path
                d="M13.8 4.4L2.8 9.2C2.3 9.4 2.3 10.1 2.8 10.3L13.2 14.8C13.6 15 14 15 14.4 14.8L24.8 10.3C25.3 10.1 25.3 9.4 24.8 9.2L13.8 4.4Z"
                fill="#38BDF8"
                stroke="#0369A1"
                strokeWidth="1"
                strokeLinejoin="round"
            />
            {/* Subtle highlight sheen on top layer */}
            <path
                d="M13.8 6.1L6.4 9.4L13.8 12.6L21.2 9.4L13.8 6.1Z"
                fill="#BAE6FD"
                fillOpacity="0.55"
            />
            {/* Emerald green Add (+) badge */}
            <circle
                cx="21.2"
                cy="21.2"
                r="5.6"
                fill="#16A34A"
                stroke="#FFFFFF"
                strokeWidth="1.6"
            />
            <path
                d="M21.2 18.6V23.8M18.6 21.2H23.8"
                stroke="#FFFFFF"
                strokeWidth="1.9"
                strokeLinecap="round"
            />
        </svg>
    );
}
