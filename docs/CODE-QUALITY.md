# Code-quality release audit

The comparison baseline is commit `ab1f3b1a397e1ec4ac3f84fa58c21526b5df00e3`. The official Code Quality result of 86 set the priority for this local refactor.

| Priority | Finding                                                                                                                                                                        | Resolution                                                                                                                                                                                                                  |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1       | The workspace entry point combined session state, navigation, and nearly all page rendering in one 1,606-line module.                                                          | Moved page rendering into focused components and put optional Firebase initialization in a hook with cleanup. Report and case filters remain in workspace state so navigation retains them.                                 |
| P1       | One API module mixed app setup, authorization, report persistence and feature routing. One agent module mixed provider calls, the processing lifecycle and recovery decisions. | Introduced feature routers, centralized auth and HTTP error handling, separated report submission and policies, and isolated the provider, agents and orchestration. The existing routes and Firestore layout are retained. |
| P2       | Job eligibility, retry limits and job status were calculated in different layers.                                                                                              | Centralized the server rules and used the projected failure state in the report list. Added coverage for an interrupted job and a concurrent sweep.                                                                         |
| P2       | An unknown case identifier inherited from the object prototype could reach report lookup and produce an internal error.                                                        | Lookup now requires an own property. The API regression expects a sanitized 404 for missing cases.                                                                                                                          |
| P2       | Matching interleaved single-photo evidence, color normalization, distance, timing and coverage math in one function.                                                           | Extracted photo comparison and color normalization, named the scoring thresholds and preserved the scoring formula.                                                                                                         |

## Static comparison

| Measure                                                             |    Baseline |     Local |
| ------------------------------------------------------------------- | ----------: | --------: |
| Largest TypeScript/React source module                              | 1,606 lines | 499 lines |
| Source modules over 400 lines                                       |           3 |         1 |
| Highest ESLint cyclomatic complexity                                |          77 |        29 |
| Functions with cyclomatic complexity above 15                       |           5 |         5 |
| Repeated normalized six-line windows                                |           2 |         2 |
| Type assertions and non-null assertions, excluding const assertions |          12 |        11 |
| Static application import-cycle back edges                          |           0 |         0 |
| Application ESLint findings under the configured rules              |           0 |         0 |
| Unit and API tests passing                                          |          17 |        19 |
| V8 line coverage across application source                          |      43.85% |    47.76% |
| V8 branch coverage across application source                        |      32.55% |    34.01% |
| Server line coverage                                                |      71.16% |    76.95% |
| Server branch coverage                                              |      60.87% |    64.54% |
| Vite entry JavaScript, gzip                                         |    83.69 kB |  84.47 kB |

`npm run metrics` measures TypeScript and TSX in `server` and `web`. Duplicate windows overlap and measure exact normalized text. Both remaining windows come from the category list shared in content by the report form and its server validator. The cycle count covers statically resolved relative imports and re-exports between application modules. Strict TypeScript remains enabled and now also checks unused locals and parameters.

## Run the local release checks

```sh
npm run lint -- --max-warnings=0
npm run check
npm run format:check
npm run coverage
npm run build
npm run e2e
```

The coverage report includes application-owned server and browser source and is written to `.data/coverage`. Playwright validates the built app with isolated local data and reports separately from V8 coverage. Live Firebase account flows, Firestore and Gemini provider behavior require an integration environment. Current tests use local state and provider fixtures to avoid consuming production quota.

Remaining maintainability hotspots include the workspace coordinator, authentication dialog logic and recovery confirmation. Environment and hosting configuration follow the existing deployment setup.
