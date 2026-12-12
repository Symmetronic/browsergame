# Node.js App Template

[![Continuous Integration](https://github.com/Symmetronic/nodejs-template/actions/workflows/continuous-integration.yml/badge.svg?branch=main)](https://github.com/Symmetronic/nodejs-template/actions/workflows/continuous-integration.yml) [![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-%23FE5196?logo=conventionalcommits&logoColor=white)](https://conventionalcommits.org)

A GitHub template for Node.js applications built with AI agents. It pursues three equal goals:

- **Security.** Agents work autonomously, so the environment, not the agent, limits what can go wrong.
- **Verifiable quality.** Every change, human or AI-generated, is checked by machines. Fast automated review enables fast development.
- **Shift-left.** Errors surface as early as possible: in the editor, on commit, before the agent stops, in CI. At build time rather than at runtime.

[CODING_STANDARDS.md](CODING_STANDARDS.md) covers the principles and rules that follow from these goals.

## Quick start

1. Install Docker, VS Code and the [Dev Containers](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-containers) extension.
2. Open the repository in VS Code and run **Dev Containers: Reopen in Container**.
3. Log in to Claude Code on first start. The login and `node_modules` live in Docker volumes and survive rebuilds.

Run everything inside the Dev Container. Outside it, `npm` fails on purpose.

| Command               | Purpose                                                |
| --------------------- | ------------------------------------------------------ |
| `npm run verify`      | Format, type, lint and license checks, tests and build |
| `npm run fix`         | Auto-fix lint and format issues                        |
| `npm test`            | Tests only                                             |
| `npm run audit:check` | Known vulnerabilities in dependencies                  |

## After creating a repository from this template

This template is a starting point. Adjust tools, rules and settings to your project's needs; the checklist covers only what every project must change.

- [ ] `package.json`: set `name`, `author` and `version`. `LICENSE` must match `license` and `author`; a test checks this.
- [ ] `README.md`: update title, description and the badge URL.
- [ ] `package.json`: replace the placeholder `build` script.
- [ ] `.devcontainer/devcontainer.json`: adjust the forwarded port `8080`.
- [ ] `.devcontainer/scripts/init-firewall.sh`: add hosts the app needs to `ALLOWLISTED_HOSTS`.
- [ ] `package.json`: extend the license allowlist in `license:check` only after legal review.

## GitHub settings

**General → Pull Requests:** allow only squash merging, allow auto-merge, automatically delete head branches.

**Rules → Rulesets:** one active ruleset targeting the default branch, without bypass:

- Restrict deletions, block force pushes, require linear history.
- Require a pull request, 0 approvals, squash only. Approvals would block Dependabot auto-merge.
- Require status check `continuous-integration`, branches up to date before merging.

**Security:** enable Dependabot security updates, secret scanning and push protection.

Dependabot PRs are merged automatically once CI passes, unless they add a known vulnerability. Every update waits 7 days after release.

## How the environment is protected

Claude Code runs with `bypassPermissions`, so it works without prompts. This is acceptable only because the Dev Container confines it:

| Protection                                                                              | Reason                                                      |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Firewall allows outbound traffic only to GitHub, Anthropic, npm and VS Code             | Agents cannot send data or download code from anywhere else |
| No general `sudo`, only for the firewall script                                         | Agents cannot disable the firewall                          |
| `.env` files blocked for Read and Bash                                                  | Secrets stay out of the model context                       |
| Browser (Chrome DevTools MCP) limited to `localhost`                                    | The browser stays inside the container                      |
| Telemetry off for Claude Code, VS Code, Chrome DevTools and `DO_NOT_TRACK` tools        | No usage data leaves the container                          |
| `.npmrc`: exact versions, 7-day release age, no install scripts, no git or tarball deps | Reduces supply-chain attacks                                |
| `npm` works only with the registry set by the container                                 | Dependencies are installed only inside the sandbox          |
| CI runs in the same container image with read-only token and no persisted credentials   | Same checks everywhere, minimal privileges                  |

Each protection is covered by a test in `tests/specs/repository/`, so a misconfiguration or a breaking tool update fails CI.
