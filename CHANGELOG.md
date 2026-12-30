## [1.5.0](https://github.com/Lotso-trading/dashboard/compare/v1.4.2...v1.5.0) (2026-12-30)

### ✨ Features

* **dashboard:** release develop into main (telemetry card, period stats & risk/target forms) ([#9](https://github.com/Lotso-trading/dashboard/issues/9)) ([448f351](https://github.com/Lotso-trading/dashboard/commit/448f3514dbdf4925777f464968f1eaad21c9334c))

## [1.4.2](https://github.com/Lotso-trading/dashboard/compare/v1.4.1...v1.4.2) (2026-12-28)

### 🐛 Bug Fixes

* **security:** upgrade Alpine OS packages in runtime image ([da0f872](https://github.com/Lotso-trading/dashboard/commit/da0f8728164e74c92689dac907a534d6fdf329e9))

## [1.4.1](https://github.com/Lotso-trading/dashboard/compare/v1.4.0...v1.4.1) (2026-12-28)

### 🐛 Bug Fixes

* **security:** switch to nginx-unprivileged on port 8080 and prepare central deploy ([c487c07](https://github.com/Lotso-trading/dashboard/commit/c487c07763aa248a76bccdbd244eb6148b887345))

## [1.4.0](https://github.com/Lotso-trading/dashboard/compare/v1.3.0...v1.4.0) (2026-12-20)

### ✨ Features

* **styles:** add Tailwind CSS parser configuration for directives ([673903a](https://github.com/Lotso-trading/dashboard/commit/673903a6ae080a9982ac8d5e37825b62633bb564))
* **styles:** integrate Tailwind CSS and add custom styles for dark mode ([8c69077](https://github.com/Lotso-trading/dashboard/commit/8c69077f835e1b122037d753be15337e4d6e9483))

## [1.3.0](https://github.com/Lotso-trading/dashboard/compare/v1.2.0...v1.3.0) (2026-12-20)

### ✨ Features

* **dashboard:** enhance login handling and redirect feedback for protected routes ([5d51d25](https://github.com/Lotso-trading/dashboard/commit/5d51d25d43ef94c9702446f3b1823c323db01953))
* **metrics:** add official whale PnL chart and enhance performance cockpit ([dae35f7](https://github.com/Lotso-trading/dashboard/commit/dae35f7c96b7b3e701e6943c02d6e7a143cd8072))

### ♻️ Code Refactoring

* **api:** improve request header handling in HttpClient ([73247ee](https://github.com/Lotso-trading/dashboard/commit/73247eeb239efd001d7a3d4f9eebf13707d5e824))
* **websocket:** update unauthorizedHandler type to allow undefined ([74a2b28](https://github.com/Lotso-trading/dashboard/commit/74a2b28f4f00320b16346e68ff87e19febb72164))

### 📦 Dependencies

* **deps:** update biome schema version to 2.6.11 ([2f5887b](https://github.com/Lotso-trading/dashboard/commit/2f5887bfafc931a5f12ca26aff8f30c7530b4a05))
* **deps:** update version and build number in deno.json ([7c3969d](https://github.com/Lotso-trading/dashboard/commit/7c3969dbef26add316b76f458a01e6a774adc42b))
* **deps:** update vue and pinia versions in deno.json ([a9d3555](https://github.com/Lotso-trading/dashboard/commit/a9d3555b5e7e8f1107cf57a176db977f888cd9a3))

## [1.2.0](https://github.com/Lotso-trading/dashboard/compare/v1.1.0...v1.2.0) (2026-12-11)

### ✨ Features

* **dashboard:** add Account/2FA settings, Users RBAC admin and DB System Config views ([fcda8df](https://github.com/Lotso-trading/dashboard/commit/fcda8df21e15a92e7a6196733349194dc1459863))
* **dashboard:** add per-whale full controls, native web notifications, logs console and UI polish ([b2e445b](https://github.com/Lotso-trading/dashboard/commit/b2e445b04f1931af9e80fe7405bc82a919a143d2))
* **dashboard:** add V2 auth with 2FA, RBAC permissions, global toasts and error handling ([6c9a5de](https://github.com/Lotso-trading/dashboard/commit/6c9a5de97e1e8d7f3339029a826a6e2b3d99667a))
* **dashboard:** enable public read-only views, RBAC action locks, toasts and login/setup modal ([21befd6](https://github.com/Lotso-trading/dashboard/commit/21befd64e5306bfe0d52c7500ae9aab41229e777))
* **simulator:** enhance risk simulation with numeric input validation ([01c7aa4](https://github.com/Lotso-trading/dashboard/commit/01c7aa4b044628ab5ddb7665c8b40fdc2cdfba5c))
* **tests:** add readOptionalMonorepoFile function for safer file reads ([ce9ac08](https://github.com/Lotso-trading/dashboard/commit/ce9ac08bf8f78b0398396478c94f8c6d371ef09a))

### 🐛 Bug Fixes

* **dashboard:** add form novalidate and polish notification store/chime ([d536e87](https://github.com/Lotso-trading/dashboard/commit/d536e8768aa363a3f3f70be7b389acced58ac827))
* **dashboard:** address final whole-branch review findings ([c0a5725](https://github.com/Lotso-trading/dashboard/commit/c0a57257f1cdda6b17cc57adbd09ed76e67ed05a))
* **dashboard:** handle password-change full session revocation and polish Task 3 views ([ce8d066](https://github.com/Lotso-trading/dashboard/commit/ce8d066eed924df45421543c315bfc474b83cc15))

### ♻️ Code Refactoring

* **compilerOptions:** simplify lib array formatting ([e5847fd](https://github.com/Lotso-trading/dashboard/commit/e5847fdb697727ca17b3b934462bea7e305ade81))
* **release:** update prepareCmd to handle version and build fields ([d12a3d5](https://github.com/Lotso-trading/dashboard/commit/d12a3d5016fa88bbbfcdd28d6d75c70e70885369))
* **ui:** remove unnecessary overflow-x-auto class from chart container ([d2363c3](https://github.com/Lotso-trading/dashboard/commit/d2363c3ccae0232d7d8c7f6889e846872d53933a))

### 📦 Dependencies

* **deps:** update @lotso-trading/shared and related dependencies ([3f9619a](https://github.com/Lotso-trading/dashboard/commit/3f9619acc1a6c8b0e9fbfb801b5e517ebfd1ef53))
* **deps:** update @lotso-trading/shared to version 1.2.1 ([830fd49](https://github.com/Lotso-trading/dashboard/commit/830fd496334272853c5208149751ce6412b60bbd))

## [1.1.0](https://github.com/Lotso-trading/dashboard/compare/v1.0.0...v1.1.0) (2026-12-06)

### ✨ Features

* **auth:** implement authentication flow with session management ([b2ade49](https://github.com/Lotso-trading/dashboard/commit/b2ade492efe83a0785a7ff96304ed868cf513986))
* **dashboard:** add dashboard versioning from deno.json and implement pagination tests ([ab21f51](https://github.com/Lotso-trading/dashboard/commit/ab21f51537d5fff9882dea9a5e668c59643b32ac))
* **dashboard:** add support for cancelled positions in closed journal and summary ([cbe618d](https://github.com/Lotso-trading/dashboard/commit/cbe618da01987f168f3826d0de62033c3d4385ac))
* **dashboard:** enhance UI responsiveness and improve layout for mobile and desktop ([56adfc2](https://github.com/Lotso-trading/dashboard/commit/56adfc2e0f2f1c35749697fcc21daca4a4219a66))
* **dashboard:** enhance version display and caching headers in nginx config ([f97f3c7](https://github.com/Lotso-trading/dashboard/commit/f97f3c7fe282623bb6126289c7d1265d20403f42))
* **docker:** implement multi-stage build for optimized Docker image ([e9ab17b](https://github.com/Lotso-trading/dashboard/commit/e9ab17bbda04e7acdaad00d0f4794789451bf7cb))
* **performance:** add rejection categories and impact summary calculations ([e62e24a](https://github.com/Lotso-trading/dashboard/commit/e62e24ad9802842bf3fe81f65b44e69f701bafb9))
* **trades:** implement persistent filters and pagination for trades store ([fa67039](https://github.com/Lotso-trading/dashboard/commit/fa67039ac1cb1936623940ef3b0803ef96c9a720))
* **ui:** add MarketChoiceBadge component for displaying market choices ([61b77b9](https://github.com/Lotso-trading/dashboard/commit/61b77b95dfb09bd664820d16dac5bf11adef9f3a))
* **ui:** add ParamHelpTip component for detailed parameter explanations ([0fc4216](https://github.com/Lotso-trading/dashboard/commit/0fc42164cba4520c345f39c28d3c831a29c4c4ec))
* **ui:** expose peakRealizedPnlUsdc and enhance position closure handling ([8b597b9](https://github.com/Lotso-trading/dashboard/commit/8b597b9964b2ea16e44730bde83bd2dfd66e903c))
* **websocket:** implement WebSocket RPC for request handling and responses ([18d35fb](https://github.com/Lotso-trading/dashboard/commit/18d35fb4e97a686220d86f3fb1e1d0d2a636cd07))
* **websocket:** implement WebSocket URL builder and update Nginx config ([232ff8e](https://github.com/Lotso-trading/dashboard/commit/232ff8ed770f37da6666582cd36c46cedc982f04))

### 🐛 Bug Fixes

* **metrics:** handle initial capital return for dry run configuration ([cf50c64](https://github.com/Lotso-trading/dashboard/commit/cf50c642e75a8f3a0394ac1070adccfd21ba1f42))

### ♻️ Code Refactoring

* **ci:** simplify GitHub token handling in CI workflow ([b73e69d](https://github.com/Lotso-trading/dashboard/commit/b73e69d79b3fb64006a45013173bd6fc0a9ac807))
* **dashboard:** remove unused alias and clean up imports in Vite config ([0fb41ed](https://github.com/Lotso-trading/dashboard/commit/0fb41ed4290449cade15f770811c0f11c1b47f87))
* **dashboard:** simplify compilerOptions lib array formatting ([ac42778](https://github.com/Lotso-trading/dashboard/commit/ac4277810310b713e6d82d03346c30ee59d6171c))

### 📦 Dependencies

* **deps:** update @lotso-trading/shared import to npm package ([865c9f9](https://github.com/Lotso-trading/dashboard/commit/865c9f92c8fb2cf9f15d493b6a47301551c0b13d))
* **deps:** update biome schema version to 2.6.10 and dependencies ([21ecdc5](https://github.com/Lotso-trading/dashboard/commit/21ecdc565ad06eb0eb056ea244d42d9db50d855f))
