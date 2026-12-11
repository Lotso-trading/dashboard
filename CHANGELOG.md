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
