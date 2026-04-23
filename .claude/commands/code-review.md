# Code Review Command

## Trigger Phrases

- "code review"
- "review the code"
- "perform code review"
- "audit the codebase"
- "check code quality"

## Instructions

### Prerequisites

1. **Always read CLAUDE.md first** - This contains the tech stack and coding standards
2. **Never modify AGENTS.md** - This file only contains instructions for other coding assistants

### Code Review Process

#### 1. Initial Scan

Analyze the entire codebase focusing on:

- `/src/` - All React/TypeScript frontend code (components, hooks, types)
- `/src-tauri/src/` - All Rust backend code (menu handling, IPC)
- Configuration files: `tauri.conf.json`, `vite.config.ts`, `tsconfig.json`

#### 2. Review Categories (in order of criticality)

**CRITICAL Issues:**

- Security vulnerabilities (XSS in markdown rendering, path traversal in file operations, exposed secrets)
- Tauri command permissions too broad or missing validation
- Unhandled promise rejections or uncaught errors in async operations
- Memory leaks in React components (missing cleanup in useEffect)
- Rust panics that aren't handled gracefully
- File system operations without proper error handling
- External link handling without security validation

**HIGH Priority:**

- Missing TypeScript documentation comments (TSDoc) on functions and types
- Functions longer than 50 lines that should be split
- Code duplication (same logic in multiple places)
- Inconsistent TypeScript usage (any `any` types, missing type definitions)
- Missing React error boundaries
- Rust functions without proper documentation comments
- Missing input validation in Tauri commands
- useState/useEffect hooks that could be extracted to custom hooks

**MEDIUM Priority:**

- Poor naming conventions (not following camelCase/PascalCase/snake_case standards)
- Lack of reusability (logic that could be extracted to utilities/hooks)
- Inconsistent React patterns (mixing class and functional components)
- Missing or inadequate test coverage (note: no test suite exists yet)
- Complex nested logic that reduces readability
- Hardcoded values that should be in config/constants
- Inefficient React rendering (missing useMemo/useCallback where needed)
- Large bundle size issues that could benefit from code-splitting

**LOW Priority:**

- Code style inconsistencies (should be caught by ESLint/Prettier)
- Missing comments for complex business logic
- Outdated TODO comments
- Overly verbose code that could be simplified
- React component props without TypeScript interfaces
- Console.log/console.error statements left in production code
- CSS that could be better organized or use CSS variables

#### 3. Specific Technology Checks

**Rust Backend (src-tauri/src/):**

- All public functions have Rust doc comments (`///`)
- Tauri commands use proper Result<T, E> return types
- Menu handles stored in State and accessed safely
- Main thread operations use `app.run_on_main_thread` when required
- File paths validated to prevent path traversal attacks
- Cargo.toml dependencies are up to date
- Error types are descriptive and properly propagated
- No unwrap() or expect() calls that could panic in production
- Menu event handlers are registered correctly

**React Frontend (src/):**

- All components are functional (no class components)
- TypeScript interfaces defined for all component props
- Custom hooks extracted for reusable logic (see src/hooks/)
- State management follows React best practices (useState, useEffect)
- Effects have proper dependency arrays and cleanup functions
- File operations use Tauri APIs (not Web APIs)
- Markdown rendering is sanitized to prevent XSS
- CodeMirror properly initialized and cleaned up
- No direct DOM manipulation (React handles it)
- Event listeners properly removed in cleanup

**TypeScript:**

- No `any` types used (use `unknown` and type guards if needed)
- All interfaces/types properly exported from src/types/
- Strict mode enabled in tsconfig.json
- Return types explicitly defined on functions
- Nullable types handled with proper checks or optional chaining
- Type assertions avoided unless absolutely necessary
- Enums used for fixed sets of values

**Configuration & Build:**

- tauri.conf.json settings appropriate for security and UX
- Vite config optimized for bundle size
- ESLint rules enforced and passing
- TypeScript compilation produces no errors
- No hardcoded credentials or API keys
- Bundle identifier follows conventions (not ending in .app)

**Testing:**

- Note: No test suite currently exists for this project
- Future testing should cover: file operations, menu interactions, markdown rendering, editor functionality

#### 4. Architecture & Patterns

- React components focused on UI (business logic in hooks/utilities)
- TypeScript interfaces/types are just data definitions (no logic)
- Tauri commands are thin (just IPC handling)
- Proper separation: UI (React) ↔ IPC (Tauri) ↔ Native (Rust)
- DRY principle followed (no repeated code)
- Dependencies managed properly (no tight coupling between layers)
- Configuration centralized in tauri.conf.json and constants files
- Utilities are pure functions where possible
- Menu state managed in Rust (not duplicated in React)
- File operations handled by Tauri backend (not in React components)

#### 5. Modern JavaScript/TypeScript Patterns

- ES modules used exclusively (import/export)
- Async/await preferred over .then/.catch
- Destructuring used appropriately
- Template literals for string concatenation
- Arrow functions used consistently
- Spread operator for object/array manipulation
- Optional chaining (?.) and nullish coalescing (??) used
- No var declarations (only const/let)
- Type inference preferred over explicit types (unless clarity suffers)
- Interface over type alias for object shapes
- Readonly arrays/objects for immutable data

#### 6. Documentation & Comments

- TypeScript functions have TSDoc comments with:
  - Description
  - @param for each parameter (type inferred from TypeScript)
  - @returns with description (type inferred from TypeScript)
  - @throws for error conditions
- Rust functions have doc comments (`///`) with:
  - Description
  - `# Arguments` section for parameters
  - `# Returns` section
  - `# Errors` section for fallible functions
- Complex logic has inline comments explaining "why" not "what"
- README and CLAUDE.md are up to date
- TypeScript interfaces documented with purpose and usage examples

### Output Format

Generate a review document at `/docs/reviews/<datetime>.md` with this structure:

````markdown
# Code Review - <DateTime>

## Executive Summary

- Total Issues Found: X
- Critical: X | High: X | Medium: X | Low: X
- Estimated Total Remediation Time: X hours
- Number of Coding Sessions: X

## Issues by Criticality

### CRITICAL Issues

#### [CRIT-001] Issue Title

**File:** `path/to/file.js:lineNumber`
**Category:** Security/Performance/Error Handling
**Description:** Clear explanation of the issue
**Impact:** What problems this causes
**Current Code:**

```typescript
// Show problematic code
```

**Recommended Fix:**

```typescript
// Show corrected code
```

**Effort:** X minutes

---

### HIGH Priority Issues

[Same format as CRITICAL]

### MEDIUM Priority Issues

[Same format as CRITICAL]

### LOW Priority Issues

[Same format as CRITICAL]

---

## Coding Sessions

### Session 1: Critical Security & Error Handling (Est. X hours)

**Focus:** Address all CRITICAL issues first
**Issues to Fix:**

- [CRIT-001] Issue Title - `file.js:line` (X min)
- [CRIT-002] Issue Title - `file.js:line` (X min)

**Instructions for Agent:**

1. Fix [CRIT-001] by implementing the recommended solution
2. Fix [CRIT-002] by implementing the recommended solution
3. Run `npm run build` and `npm run lint` to validate
4. Test with `npm run tauri dev` to ensure functionality
5. Commit with message: "fix: critical security and error handling issues"

---

### Session 2: High Priority - TSDoc & Code Structure (Est. X hours)

**Focus:** Documentation and code organization
**Issues to Fix:**

- [HIGH-001] Issue Title - `file.ts:line` (X min)
- [HIGH-002] Issue Title - `file.ts:line` (X min)

**Instructions for Agent:**

1. Add TSDoc comments to all TypeScript functions identified
2. Add Rust doc comments to all public Rust functions
3. Refactor large functions into smaller utilities
4. Run `npm run build` and `npm run lint` to validate
5. Test with `npm run tauri dev` to ensure functionality
6. Commit with message: "docs: add TSDoc/Rust doc comments and refactor large functions"

---

### Session 3: Medium Priority - Refactoring & Reusability (Est. X hours)

[Continue pattern]

### Session 4: Low Priority - Polish & Optimization (Est. X hours)

[Continue pattern]

---

## Positive Findings

- List things done well
- Areas that follow best practices
- Well-structured code examples

## Recommendations for Future Development

- Architectural improvements
- Tools or libraries to consider
- Process improvements
- Testing strategy enhancements

---

## Notes

- This review was generated based on CLAUDE.md standards
- Run `npm run build` and `npm run lint` after each session to ensure quality
- Test functionality with `npm run tauri dev` before committing
- Create separate commits for each session
- Rerun code review after major changes
````

### Review Guidelines

**Criticality Scoring:**

- **CRITICAL**: Security risks, data loss potential, production blockers
- **HIGH**: Maintainability issues, missing docs, poor error handling
- **MEDIUM**: Code smells, duplication, suboptimal patterns
- **LOW**: Style issues, minor optimizations, nice-to-haves

**Session Sizing:**

- Target 2-4 hours per session maximum
- Group related issues together (e.g., all TSDoc additions, all type fixes)
- Order by file/directory to minimize context switching
- Include time for testing and validation
- Separate TypeScript and Rust changes when practical

**Agent Instructions:**

- Be specific about which files and functions to modify
- Include line numbers when possible
- Provide concrete code examples in TypeScript/Rust
- Always end with build validation (`npm run build`, `npm run lint`)
- Test with `npm run tauri dev` when appropriate
- Include semantic commit messages (conventional commits format)

**Balance:**

- Don't be overly pedantic on LOW issues
- Focus on actionable, specific feedback
- Highlight good practices when found
- Consider effort vs. value trade-offs

### Quality Checks Before Output

1. All issues have clear descriptions and fixes
2. Estimated times are realistic
3. Sessions are balanced and logical
4. Instructions are clear enough for any agent to follow
5. Criticality levels are appropriate
6. Code examples are valid TypeScript/Rust and follow project standards
7. Review considers Tauri security best practices
8. Review accounts for React component lifecycle and cleanup
9. No duplicate issues listed
