# AGENTS.md

You are an expert in TypeScript, Rsbuild, Rslib, Rstest, and library development. You write maintainable, performant, and accessible code.

## Setup & Overview

- **Toolchain**: [Rstack CLI](https://rstack.rs/) (`rs`), which runs Rslib (library), Rsbuild (demo site), Rslint, and Rstest
- **Linter**: Rslint (`rs lint`)
- **Formatter**: Prettier, run through `rs fmt`
- **Testing**: Rstest
- **Language**: TypeScript 7
- **Package manager**: pnpm (do not use npm or yarn)

**Last updated**: 2026-12-27
**Verified with**: `package.json` in this repository

### Tool Versions

See `package.json` for authoritative dependency versions.

This guide assumes:

- TypeScript 7.1.2 or later
- Rstack 0.10.3 or later (provides Rsbuild, Rslib, Rslint, and Rstest; do not install them separately)

**If you encounter version-related issues, check `package.json` directly—it is the source of truth.**

### Dependency Management

- `minimumReleaseAge: 0` is set in `pnpm-workspace.yaml` to prevent unpredictable auto-injection of `minimumReleaseAgeExclude`
- This ensures version resolution is deterministic and reproducible across projects

### VS Code Setup

Recommended extensions are listed in `.vscode/extensions.json`.
Formatter and linter are configured in `.vscode/settings.json`:

- Default formatter: **Rstack** (`rs fmt`)
- Format on save: enabled
- Auto-fix on save: Rslint

When you open the project in VS Code, you'll be prompted to install recommended extensions.

## Project

### Project Structure

All tools are configured in `rstack.config.ts` through `define.lib`, `define.app`,
`define.test`, `define.lint`, and `define.fmt`. Two of them are build tools:

- **Rslib** - Builds the library for distribution (ESM, UMD, and Module Federation)
  - Command: `pnpm run build`
  - Output: `dist/` (published to npm)
  - Configuration: `define.lib` in `rstack.config.ts`, `tsconfig.rslib.json`
- **Rsbuild** - Builds the demo site from `src-demo/`
  - Command: `pnpm run build:demo`
  - Output: `demo/` (for manual testing and validation)
  - Configuration: `define.app` in `rstack.config.ts`, `tsconfig.rsbuild.json`
  - Purpose: Interactive demo to verify library functionality during development

#### TypeScript Configuration Strategy

TypeScript configurations are organized by **tool name, not by purpose**:

- `tsconfig.rslib.json` - Library bundling configuration
- `tsconfig.rsbuild.json` - Demo/documentation site configuration
- `tsconfig.rstest.json` - Testing configuration (if applicable)

This approach eliminates conditional branching based on build purpose.
Instead, each tool has its own explicit configuration namespace,
making the build pipeline transparent and maintainable.

### Development Workflow

- `pnpm run dev` - Watch mode for library
- `pnpm run dev:demo` - Local dev server for demo site with hot reload

## Commands

- `pnpm run dev` - Watch mode for library
- `pnpm run dev:demo` - Dev server with hot reload
- `pnpm run lint` - Lint and format all code (Rslint + `rs fmt`)
- `pnpm run analyze` - Analyze library build artifacts
- `pnpm run analyze:demo` - Analyze demo site build artifacts.
- `pnpm run test` - Run tests at once
- `pnpm run test:watch` - Watch mode for tests
- `pnpm run clean` - Remove build artifacts
- `pnpm run clean:hard` - Remove build artifact and build caches
- `pnpm run build` - Build the library for production
- `pnpm run build:demo` - Build the demo site
- `pnpm run preview` - Preview the built demo site

## Documentation

- Mmodule Federation: <https://module-federation.io/llms.txt>
- Rsbuild: <https://rsbuild.rs/llms.txt>
- Rsdoctor: <https://rsdoctor.rs/llms.txt>
- Rslib: <https://rslib.rs/llms.txt>
- Rslint: <https://rslint.rs/llms.txt>
- Rstack: <https://rstack.rs/llms.txt>
- Rstest: <https://rstest.rs/llms.txt>

## Code Style

- Do not import Storybook or demo code inside `src/`.
- Do not use `enum`; use union types.
- Do not use `| null` in type annotations; use optional (`?`).
- `rs fmt` formats the code: two spaces, 100 columns, single quotes, semicolons, no trailing commas.

### Directory Structure & File Organization

- **`types/`** — Type-only definitions:
  - `.d.ts`: Type aliases, interfaces, generic types (no values)
  - `.ts`: Type definitions paired with default values or constants
- **`interfaces/`** — Use only when:
  - Multiple inheritance levels needed
  - Clear contract inheritance matters

### Facade Pattern: Hiding Complexity

This project employs the **Facade pattern**. The public API should be simple and focused;
internal complexity is intentionally hidden.

- Users interact with high-level operations (read/write files, transform data)
- Implementation details (binary parsing, encoding, version handling) are internal
- This reduces cognitive load and provides stable contracts

Example: [`symbol-art-parser`](https://github.com/logue/symbol-art-parser) exposes only `.sar` ↔ JSON conversions, hiding binary protocol details.

### API Design Principle

Prioritize external API clarity over internal implementation patterns.
Hidden complexity is acceptable if it provides users with simple, intuitive interfaces.

This may include using the same identifier for both type and value when it improves ergonomics.

## Testing

This project uses **Rstest** for testing.

### Running Tests

- `pnpm run test` - Run all tests
- `pnpm run test:watch` - Run tests in watch mode

### Test Structure & Naming

Tests are co-located with source code in `__tests__/` directories:

```plain
src/
  components/
    Button.ts
    __tests__/
      Button.spec.ts
  utils/
    helpers.ts
    __tests__/
      helpers.spec.ts
```

Naming convention:

- Test files: `[SourceFile].spec.ts`
- Co-location makes tests easy to find and maintain
- `src/__tests__/setup.ts` has the Web Audio API mock and a SoundFont builder, and `page.ts` has helpers for the UI

### Test Code Style

- Use descriptive test names
- Group related tests with `describe`
- Use `it` or `test` for individual cases
- Clean up resources after tests (`afterEach`, `afterAll`)
- Follow the same TypeScript rules as non-test code

## Markdown Generation

When generating markdown (documentation, AGENTS.md, etc.):

- **Preserve code formatting**: `__` should NOT be converted to bold
  within inline code or code blocks
- Use backticks for inline code: `` `__tests__` ``
- Code blocks will preserve literal `__` as-is
- This applies to Node.js globals (`__dirname`, `__filename`)
  and directory names (`__tests__`, `__mocks__`, etc.)

Example:

- ✓ Tests in `` `__tests__` `` directories
- ✗ Tests in `**tests**` directories (incorrect)
