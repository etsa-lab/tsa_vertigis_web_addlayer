# TSA VertiGIS Studio Web — Add Layer Component

Enterprise custom extension library for **VertiGIS Studio Web (VSW)** built with the `@vertigis/web-sdk`, `@arcgis/core`, and `@geosynk/vsw-ui`.

Provides a categorized WebMap layer catalog, multi-format local GIS/CAD file upload, cloud-persisted **My Files** storage with group/user sharing, unified mixed-child layer Z-order reordering, and direct integration with the **Layer Style (Symbology)** component.

---

## Key Capabilities

- **Categorized WebMap Catalog**: Reads an ArcGIS Enterprise / Online WebMap's group hierarchy into a searchable, filterable tree supporting `FeatureLayer`, `ImageryLayer`, `ImageryTileLayer`, `TileLayer`, `MapImageLayer`, and `VectorTileLayer`.
- **Multi-Format Local File Upload**:
  - **CAD (`.dwg`, `.dgn`, `.dxf`)**: Converted server-side via ArcGIS Geoprocessing (`CADToMarkup`), preserving CAD layer names, RGB colors, annotations, and dominant-cluster zoom extents.
  - **Vector & GIS**: Shapefile (`.shp` / `.zip`), File Geodatabase (`.gdb.zip`), GeoJSON (`.geojson` / `.json`), KML / KMZ.
  - **Tabular**: CSV, TXT, XLS, XLSX with automatic X/Y/Z column detection and CRS selection (`EPSG:28355` GDA94 MGA55, `EPSG:7855` GDA2020 MGA55, `EPSG:4326` WGS84, `EPSG:3857` Web Mercator).
  - **GeoPDF (`.pdf`)**: Georeferenced PDF rasterization into an ArcGIS `MediaLayer`.
- **My Files Cloud Persistence & Sharing**: Save uploaded layers to an ArcGIS Enterprise Hosted Feature Service, share privately / with specific portal group users / with the entire group, rename or delete individual records or entire categories, and detect duplicate layers before uploading.
- **Map & Tree Synchronization**:
  - Batch add, show/hide (with inline active layer counts), zoom-to-extent (with EPSG:3857 extent normalization across mixed CRSs), and remove-from-map controls.
  - Unified sibling Z-order reordering across main groups, subgroups, and direct layers.
  - Persists expanded tree branches and unsaved session uploads across VertiGIS tab switches.
- **Layer Style (Symbology) Integration**: Host-first command dispatch (`layer-styler.open` + optional `ui.activate(symbologyLayoutId)`), with automatic dev fallback to the external Symbology bundle when no host Symbology component is present.

---

## Component Registration & Layout XML

- **Component Name**: `add-layer`
- **Model Item Type**: `add-layer-model`
- **XML Namespace**: `custom.dc89f4b7`
- **Designer Category**: `ETSA`

### Example `layout.xml` Entry

```xml
<add-layer
    xmlns="custom.dc89f4b7"
    id="addlayer-panel"
    title="Add Layer"
    config="addlayer-config"
    models="#map-primary"
    web-map-id="46d8231a0c3a45f2887917676c73c690"
    my-files-item-id="e0f903ca702247eb818c3da7d2948be9"
    my-files-service-url="https://gis-prod.cimic.com.au/server/rest/services/Hosted/ETSA_FILE_2026112110_AddLayer/FeatureServer/0"
    primary-group-id="cd2c406157604a15b8f21310521c0cd4"
    symbology-layout-id="layer-styler-panel"
    portal-url="https://gis-prod.cimic.com.au/portal"
    active="true"
    stretch="true"
    grow="1"
/>
```

---

## Web Designer Settings Reference

All settings are exposed in VertiGIS Studio Web Designer via `getLayoutDesignerSettingsSchema`, `getLayoutDesignerSettings`, and `applyLayoutDesignerSettings` (trimmed on save; cleared values delete the XML attribute cleanly).

| Designer Setting | XML Attribute (`kebab-case`) | Model Property (`camelCase`) | Required | Description |
| :--- | :--- | :--- | :---: | :--- |
| **Catalog WebMap ID or URL** | `web-map-id` | `webMapId` | Yes | ArcGIS WebMap item ID or MapViewer URL defining the categorized layer tree. |
| **My Files Item ID** | `my-files-item-id` | `myFilesItemId` | Yes | ArcGIS Portal item ID of the My Files storage item. |
| **My Files Feature Service URL** | `my-files-service-url` | `myFilesServiceUrl` | Recommended | Hosted FeatureServer layer URL for persisting My Files records. |
| **Primary Portal Group ID** | `primary-group-id` | `primaryGroupId` | Yes (for Sharing) | ArcGIS Portal group ID whose members appear in the My Files share picker. |
| **Symbology Component / Panel Layout ID** | `symbology-layout-id` | `symbologyLayoutId` | Published apps | Layout ID of the published Symbology component (or its wrapping `<panel>`). Leave blank in dev to use the fallback bundle. |
| **Portal Base URL** | `portal-url` | `portalUrl` | Optional | ArcGIS Enterprise Portal base URL (also derives `serverUrl`). |

---

## Symbology Integration Modes

1. **Published VertiGIS App (Recommended)**:
   - Add the published `tsa_vertigis_web_symbology` component to the same VertiGIS Studio Web app and set Add Layer's **Symbology Component / Panel Layout ID** (`symbology-layout-id`) in Designer.
   - Add Layer executes `layer-styler.open` (`{ layerId, layers: [layer] }`) and activates `symbology-layout-id` via `ui.activate`. The fallback bundle is never loaded.
2. **Local Development / Standalone Preview**:
   - Leave `symbology-layout-id` empty. When `layer-styler.open` is not registered by the host app, Add Layer automatically loads the external Symbology bundle inside `EmbeddedSymbologyPanel`.

---

## Architecture & Directory Structure

Follows the VertiGIS Studio Web SDK modular blueprint (strict ≤ 250-line file limit, Model/View separation, `@geosynk/vsw-ui` UI controls only, zero cosmetic `sx`/CSS):

```text
src/
├── index.ts                              # Component & Model registration + Web Designer settings protocol
├── auth/                                 # Dev-only Portal OAuth bootstrap (guarded by NODE_ENV !== "production")
├── config/
│   └── addLayerConfig.json               # Default Portal, WebMap, My Files, and token endpoint config
├── components/CustomWidget/
│   ├── CustomWidgetModel.ts              # MobX ComponentModelBase (@serializable, @importModel("map-extension"))
│   ├── CustomWidget.tsx                  # Root <VsuiThemeProvider> + <ErrorBoundary> + <LayoutElement>
│   └── components/
│       ├── AddLayerSearchToolbar.tsx     # Search, filter chips, My Files/reorder/refresh, active map controls
│       ├── AddLayerCatalogTree.tsx       # <GroupTree> wrapper with mixed-child ordering & persisted expansion
│       ├── AddLayerGroupActions.tsx      # Group-level visibility, remove, select, save, share, delete, reorder
│       ├── AddLayerLeafActions.tsx       # Layer-level symbology, zoom, visibility, remove, save, share, delete
│       ├── AddLayerFooter.tsx            # Exit and Add primary action bar
│       ├── AddLayerOverlays.tsx          # Filter drawer, Upload modal, and top-center status notifications
│       ├── EmbeddedSymbologyPanel.tsx    # Fallback dynamic Symbology host
│       ├── myFiles/                      # Save, Share, and Delete confirmation controls
│       └── upload/                       # Upload modal, drop zone, CRS/options form, preview, progress
├── hooks/                                # State & lifecycle hooks (catalog, My Files, upload, tree persistence)
├── services/                             # ArcGIS Map, Portal, CAD GP, GeoPDF, FileGDB, Vector, My Files providers
├── types/                                # TypeScript contracts (addLayer, myFiles, upload)
└── utils/                                # Pure helpers (active state, catalog filtering, reordering, extents, cache)
```

---

## Local Development

### Prerequisites
- Node.js 20+ and `pnpm` (v10/v12+)
- Python 3.10+ (for style and SDK rule validators)

### Install & Run
```bash
pnpm install

# Optional: generate self-signed HTTPS certs for localtest.me:3001
pnpm run cert:gen

# Start local dev server (https://localtest.me:3001)
pnpm start
```

> **Dev OAuth Isolation**: `initPortalAuth()` in `src/index.ts` is strictly guarded by `if (process.env.NODE_ENV !== "production")`. Production bundles never contain `localtest.me` or `oauth_callback`.

---

## Production Build & Deployment

```bash
# Build production bundle to build/main.js
pnpm run build
```

Or use the cross-platform / Docker build helpers:
- Windows: `build.bat`
- Linux / macOS: `./build.sh`
- Docker: `docker build -f Dockerfile.build .`

Host `build/main.js` on your CDN / Cloud Storage / web server with CORS enabled, then register the library URL in **VertiGIS Studio Web Designer → Libraries**.

---

## Verification Protocol (6-Tier Gate)

Run all verification gates before committing or publishing:

```bash
# 1. Typecheck
pnpm exec tsc --noEmit

# 2. Lint (zero errors; enforces @geosynk/vsw-ui/eslint preset)
pnpm run lint

# 3. Zero-Cosmetic-SX Audit
python scripts/verify_zero_cosmetic_sx.py

# 4. Production Build
pnpm run build

# 5. VertiGIS Web SDK Rule Validator (profile: vsw-ui)
python .agents/skills/vertigis-web-sdk-skill/scripts/validate_web_sdk.py --path .
```

---

## Authentication & Security Notes

- **Standard Enterprise Auth**: In published VertiGIS apps, `getPortalToken()` reads the logged-in user's credential from ArcGIS `IdentityManager`.
- **Viewer Write Support (Power Automate Token)**: When `getTokenURL` is configured in `src/config/addLayerConfig.json`, **My Files** operations use `getPowerAutomateToken()` so ArcGIS Enterprise **Viewer** users can save, share, and delete My Files without Editor licenses. For multi-company reuse or stricter security, replace `addLayerConfig.json` defaults with environment-specific values and consider moving token minting behind an authenticated server-side proxy.
