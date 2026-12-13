# Coding Standards

These standards apply to everyone who changes this repository — humans and LLM agents alike.

The concrete rules live in the tool configuration files and scripts in this repository. This document does not repeat them; it only covers what tooling cannot express or what needs judgment.

## Principles

**Conventional tools, uncompromising configuration.** Mainstream tools, every strictness knob at maximum. Warnings are errors, type-safety bypasses forbidden, broken builds don't emit, escape hatches closed.

**Enforced by tooling, not discipline.** Every rule without exceptions checked by a machine — in the editor, on save, on commit, in the build. Unenforced rules are hopes; only directions that need judgment live in this document.

**Shift-left.** Catch every error as early as possible: in the editor, on commit, before the agent stops, then in CI. Prefer checks at build time over failures at runtime: let types, lint rules and tests reject a mistake before it runs.

**One environment, end to end.** A pinned, self-provisioning environment is the source of truth: toolchain locked, editor settings versioned, outbound network limited to an allowlist.

## Code design

- **Deep modules.** Split code into modules, one per domain. Each hides a lot of logic behind a small, easy-to-understand interface that covers every caller's needs. Everything behind it is private. Where the ecosystem allows, expose that interface under one name matching the module, e.g. `Cart.total`, `Cart.Item`; follow a framework's conventions where it expects others.
- **Adapters for tool libraries.** Wrap a production dependency that provides a self-contained, replaceable capability — date formatting, an HTTP client, a vendor SDK — in a module of its own. Its interface uses only the project's own types and offers only what the app uses today; extend it when the app needs more. A breaking change in the library then touches only the adapter. Frameworks that shape the code's structure or syntax, such as React, stay unwrapped. Tests for the adapter's interface that run against the real library let CI catch breaking changes before Dependabot merges them.
- **Test the interface.** Tests use only a module's public interface, treat the implementation as a black box and assert observable effects — return values, outputs, state changes visible to callers — never how they come about.
- **Ubiquitous language.** One concept, one term, used everywhere: code, tests, docs. No synonyms.

## Working rules

- Work inside the Dev Container.
- A change is done only when `npm run verify` passes.
- Fix the code, not the checks. Never weaken, disable or work around a check, hook or CI step to get a green result.
- New conventions belong in tooling. Enforce a rule with a tool when it holds without exceptions; state it here as a direction when it needs judgment, e.g. where frameworks differ.

## Commits and pull requests

- Use [Conventional Commits](https://www.conventionalcommits.org/) with a capitalized summary, e.g. `chore: Add license check`. A `commit-msg` hook checks every message with commitlint.
- Keep each commit focused on one change.
- Changes reach `main` through pull requests.
