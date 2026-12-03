# Repository Agent Directives

<!-- vertigis-web-sdk:start -->
# VertiGIS Studio Web SDK Development Directives

> **Mandatory Agent Directive**: Whenever you make any change to or create any web component in this repository, ALWAYS check and verify it against VertiGIS Web SDK standards (LayoutElement wrapper, MobX observer, UI only from @geosynk/vsw-ui inside VsuiThemeProvider, zero @vertigis/web/ui UI controls, strict 150–250 line component modularity, and ErrorBoundary wrapper).

## 1. UI Comes Only From `@geosynk/vsw-ui`
- **Read before writing UI**: `node_modules/@geosynk/vsw-ui/COMPONENTS.md` ("for X use Y" and the hard rules). It matches the installed version, so trust it over memory or older notes.
- **Import every control from vsw-ui**: `Button`, `IconButton`, `TextField`, `Select`, `Dialog`, `Tabs`, `DataGrid` (`@geosynk/vsw-ui/data-grid`), charts (`@geosynk/vsw-ui/charts`), icons (`<Icon name>`). From `@mui/material` import only layout and text (`Box`, `Stack`, `Grid`, `Typography`, `Tooltip`, `Divider`, `Paper`, `Card`).
- **Wrap the app once in `VsuiThemeProvider`**. Never create your own MUI theme or mount `<CssBaseline />`.
- **No look in app code**: no colours, borders, radii, shadows or font settings in `sx`, `style` or app CSS; app CSS lays things out only. Layout uses `Stack` / `Box` with the 8px grid (`SPACE`, `SPACE_ROLE`).
- **Missing component or variant**: do not build it from MUI in the app. Stop and ask, or add it to vsw-ui (`src/lib/`, a `*.theme.ts`, and the showcase).
- **Enforced by**: the `@geosynk/vsw-ui/eslint` preset (last in `eslint.config.js`) and the Rule Validator with `"profile": "vsw-ui"` in `.vertigis-rules.json` (`UI_IMPORT`, `APP_COSMETIC_CSS`). Token, theme and component-styling rules are checked once in vsw-ui itself, not in this app.

## 2. Strict Component Modularity & Anti-God-Component Architecture
- **Strict File Size Thresholds**: Max 150–250 lines per file. Any file exceeding 250 lines MUST be refactored and decomposed.
- **JSX Only in `.tsx`**: Any file containing JSX MUST use the `.tsx` extension; never put JSX in a `.ts` file.
- **Standard Directory Blueprint**: Decompose complex components into:
  - `components/`: Presentational, stateless sub-components.
  - `hooks/`: Custom React hooks for state, lifecycle subscriptions, and business logic.
  - `services/`: Component-level services and integrations.
  - `utils/` / `helpers/`: Pure functions, calculations, and zero-dependency helpers.
  - `tokens/`: Design tokens and theme mappings.
  - `types/`: Type contracts, interfaces, and serialization models.
- **Model vs View Separation**:
  - MobX Component Models (`*Model.ts`): State, observables, service injection, and lifecycle hooks (`_onInitialize()`, `_onDestroy()`).
  - React Views (`*.tsx`): Visual rendering, layout slotting wrapped in `<LayoutElement {...props}>`, `observer()`, and `<ErrorBoundary>`.
- **Extraction Heuristics**:
  - Extract sub-views when JSX nesting exceeds 3 levels or individual visual sections emerge.
  - Extract event listeners, timers, and data operations into custom hooks.
  - Extract data formatting and business logic into pure, testable utility functions.

## 3. Component Architecture & Container Shell Contracts
- **`<LayoutElement {...props}>` Root**: Every React component view MUST wrap all JSX within `<LayoutElement {...props}>` from `@vertigis/web/components` for layout slotting and Designer support.
- **MobX `observer()`**: Wrap all React views that read model observables with `observer()` from `mobx-react-lite`.
- **`<ErrorBoundary>` Wrapping**: Wrap custom widget contents in an `<ErrorBoundary>` component to isolate runtime faults and protect host application stability.
- **Symmetric Lifecycle Sequencing**: In `_onInitialize()`, ALWAYS call `await super._onInitialize()` FIRST before setting up component resources. In `_onDestroy()`, ALWAYS clean up child subscriptions, intervals, and map layers FIRST, and invoke `await super._onDestroy()` LAST.
- **Strict Ban on Custom `_handles` Property**: NEVER declare a property named `_handles` (e.g., `private _handles = []`). Base `InitializableBase` / `HandlesMixin` initializes `this._handles` as an `@arcgis/core/core/Handles` instance. Declaring `_handles` in derived classes clobbers the base instance under ES2022 class field semantics, causing `TypeError: this._handles.destroy is not a function` during Designer unmount or deployment packaging. Use domain-specific names (e.g., `_eventHandles`, `_sketchHandles`, `_disposables`) or use inherited `this._handles.add(...)`.
- **Dev OAuth Isolation (Production Builds)**: Call `initPortalAuth()` only inside `if (process.env.NODE_ENV !== "production") { ... }` in `src/index.ts`, and start `initPortalAuth()` with `if (process.env.NODE_ENV === "production") return;`. Use `window.location.origin` for the OAuth callback URL, never a hardcoded `localtest.me:3001`. After the build, `build/main.js` MUST NOT contain `localtest.me` or `oauth_callback` (`build.sh`, `build.bat` and `Dockerfile.build` check this). The validator rule `UNGUARDED_DEV_AUTH` reports a missing guard.
- **Host Container Shell Contracts**:
  - **Tabs (`<tab-container>` / `<tabs>`)**: NEVER return `<LayoutElement style={{ display: "none" }} />` or an empty placeholder when `props.active === false`. Inactive tabs receive `active="false"`; the host tab container handles hiding and tab switching. Hiding the component internally leaves the tab blank white on click!
  - **Panels vs Bare Split Components**: In a `<panel>`, manage visibility via `ui.activate`/`ui.deactivate` on the **panel layout ID**. Bare in a `<split>`, manage visibility internally and invoke `ui.activate`/`ui.deactivate` on the **component ID**.
  - **Dialogs & Full-Height Stretches**: Custom dialog views MUST use `<LayoutElement {...props} stretch style={{ height: "100%", width: "100%", display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>`. STRICT BAN on injecting `<GlobalStyles !important>` targeting host dialog chrome.

## 4. Web Designer Settings Schema Protocol & XML Attribute Lifecycle
When exposing customizable component properties to the VertiGIS Studio Web Designer inspector panel:
- **Schema Declaration (`getLayoutDesignerSettingsSchema`)**: Return a `SettingsSchema` declaring setting fields (`id`, `type` such as `text`, `number`, `checkbox`, `select`, `displayName`, `description`).
- **Current Value Extraction (`getLayoutDesignerSettings`)**: Read XML attributes from layout node (`args.node.attributes.get(...)`) and map them to the Designer settings form state. Support both kebab-case (`telemetry-layout-id`) and camelCase (`telemetryLayoutId`).
- **Persisting Changes (`applyLayoutDesignerSettings`)**:
  - **Safe Trimming & Explicit Attribute Deletion**: NEVER write empty strings (`node.attributes.set(key, "")`). Writing empty strings creates sticky XML attributes that resurrect default values on reload. Always trim string inputs (`safeTrim`); if a value is present, call `node.attributes.set(kebabKey, val)`; if empty or cleared, call `node.attributes.delete(kebabKey)`.
  - **Live Model Synchronization**: Propagate configuration changes into the active model instance via `model.updateConfig(...)`.
- **Lifecycle Initialization from XML Node**: In `_onInitialize()`, component models must read `(this as any).node?.attributes` to guarantee that attributes declared in `layout.xml` are loaded immediately on startup even before the designer inspector is opened.

## 5. Feature Actions, Commands, & Arcade Scripting Protocol
- **Layer Filtering via `arcade.run`**: When configuring feature actions in Web Designer to trigger custom commands, always wrap the execution filter in `arcade.run` with a robust `canExecuteScript` using `HasKey($feature, 'Field')`:
  ```json
  [
    {
      "name": "arcade.run",
      "arguments": {
        "canExecuteScript": "(HasKey($feature, 'GFID') || HasKey($feature, 'gfid'))"
      }
    },
    "your-command.display"
  ]
  ```
- **Command Execution Contract**: Custom commands registered via `registerCommandHandler` must gracefully accept either an ArcGIS Graphic/Feature object (`target.attributes`) or a plain parameter map (`target.id`).
- **Host Command Interception**: When a model hooks a built-in command with `@command("<host.command>", ...)` (for example `layer-comparison.set-mode`), ALWAYS pass `{ targetInactive: true }`, because a component inside a collapsed `<expand>` or a closed panel is inactive and its handler does not run. ALWAYS forward the same arguments with `await context?.next?.(args)` before you change your own state: `context.next()` without `args` sends `undefined` to the host handler and crashes VertiGIS. Accept both payload shapes (`true`/`false` and `{ active }`).

## 6. Gradual Verification Protocol & Mandatory Micro-Gates
Never treat verification as a single end-of-task formality. Enforce the **6-Tier Gradual Verification Gate** after every code edit. Run every tier, including the Rule Validator; a passing build and lint is NOT a passing gate. Report the exit code of each tier. Skip a tier only when its script does not exist in `package.json`, and say so:
1. **Fast Typecheck**: `tsc --noEmit` (clean types).
2. **Lint**: `npm run lint` (zero errors).
3. **Zero-Cosmetic-SX Check**: `npm run verify:styles` (= `python3 scripts/verify_zero_cosmetic_sx.py`) MUST exit 0.
4. **Unit & Contract Tests**: Test component logic AND Designer attribute persistence (asserting that empty strings delete XML attributes and kebab-case attributes map to camelCase).
5. **Production Build**: `npm run build` or `pnpm run build` (clean compilation).
6. **Rule Validator**: `python3 <skill-dir>/scripts/validate_web_sdk.py --path .` MUST exit 0, where `<skill-dir>` is the installed `vertigis-web-sdk-skill` folder (e.g. `~/.agents/skills/vertigis-web-sdk-skill`). Suppress a rule only with a written reason: `// vertigis-rule-disable RULE_ID -- <reason>`. For whole areas (a dev harness, a token source) use `overrides` in `.vertigis-rules.json` at the project root, each with a `reason`; the report lists every override and how many findings it hid. A project that wraps MUI controls lists its UI package in `wrapperLibraries`, so its `IconButton label` counts as the accessible name. Known debt goes in `.vertigis-baseline.json` (`--update-baseline`): baselined findings do not fail, new ones do, and fixed ones are reported for removal.
- **2-Strike Halt Gate**: If a fix fails verification twice on the same step, STOP. Report what was tried, what failed, and ask for guidance.

## 7. Ponytail Code Minimization & Zero-Garbage Invariant
- **Native Platform & MUI First**: Use native MUI controls (`IconButton`, `Typography`, `Box`, `Alert`) with VertiGIS theme tokens. NEVER write 30+ lines of custom CSS with `!important` to replicate native MUI buttons or toggles.
- **Deletion-First Refactoring**: When replacing an implementation or abandoning an API, delete the old implementation and all unused helper files FIRST. Verify with `knip` before authoring new code.
- **Zero Untracked Garbage**: Never leave experimental scrapers, orphan test fixtures, or dead wrappers in the codebase.
<!-- vertigis-web-sdk:end -->
