# Haruspex Workstation Toolkit

A fully declarative Linux developer workstation for AI/ML inference work,
provisioned in two phases:

- **Day 0 (cloud-init-ts)** — Ubuntu autoinstall: partitions, packages, drivers, services
- **Day 1 (home-manager)** — User environment: shell, configs, dotfiles, integrations

Machine: RTX 4070 Ti (Ada Lovelace), Ubuntu 26.04, 60 GB RAM, 3.6 TB NVMe.

---

## Day 0 — cloud-init-ts

TypeScript IaC that generates Ubuntu autoinstall YAML. Lives in
`src/typescript/cloud-init-ts/`.

### Generating the config

```bash
cd src/typescript/cloud-init-ts
npx tsx configs/haruspex.ts    # writes http/haruspex/user-data
```

### Modules

Each module is a composable function that contributes packages, late-commands,
and/or write_files to the autoinstall config.

| Module | Import | Purpose |
|---|---|---|
| `bootDisk` | `bootDisk({ id, match, efiSize, bootSize })` | EFI + boot partition layout |
| `zfsRootPool` | `zfsRootPool({ id, pool, vdevs, ... })` | ZFS-on-root with system datasets |
| `zfsUserHome` | `zfsUserHome({ poolId, pool, user })` | ZFS user home dataset |
| `docker` | `docker()` | Docker CE + containerd |
| `nvidia` | `nvidia({ driverVersion, cudaVersion, containerToolkit })` | NVIDIA drivers, CUDA toolkit, container runtime |
| `rust` | `rust({ user })` | Rustup + stable toolchain |
| `homebrew` | `homebrew({ user, packages })` | Linuxbrew + specified formulae |
| `yubikey` | `yubikey({ githubUsers })` | pam_ssh_agent_auth + GitHub public keys |
| `nix` | `nix({ user })` | Nix package manager + flake support |
| `cloudflare` | `cloudflare()` | cloudflared from Cloudflare's APT repo |
| `ufw` | `ufw({ allow, allowInterfaces? })` | UFW firewall with specified rules |
| `fail2ban` | `fail2ban({ jails, bantime?, findtime?, maxretry? })` | Fail2ban with configurable jails |
| `unattendedUpgrades` | `unattendedUpgrades({ autoReboot?, autoRebootTime?, ... })` | Automatic apt security + update upgrades |

### Example: haruspex config

```typescript
new AutoinstallBuilder()
  .storage([...boot.entries, ...rootPool, kubedollHome])
  .packages(["build-essential", "tmux", "git", ...])
  .addModule(homebrew({ user: "kubedoll", packages: ["ripgrep", "fd", ...] }))
  .addModule(nvidia({ driverVersion: "590", cudaVersion: "13-1", containerToolkit: true }))
  .addModule(ufw({ allow: ["ssh"] }))
  .addModule(fail2ban({ jails: [{ name: "sshd", maxretry: 3, bantime: "24h" }] }))
  .build();
```

### Adding a new module

Create `src/modules/your-module.ts` exporting a function that returns
`ModuleContribution`:

```typescript
import { ModuleContribution } from "../builders";

export interface YourModuleOptions { /* ... */ }

export function yourModule(options: YourModuleOptions): ModuleContribution {
  return {
    packages: [],        // apt packages
    lateCommands: [],    // curtin in-target commands
    writeFiles: [],      // files written to the target system
  };
}
```

Then export it from `src/modules/index.ts` and `src/index.ts`.

---

## Day 1 — Nix / home-manager

Declarative user environment. Lives in `nix/`.

### Applying changes

```bash
cd nix
home-manager switch --flake .#kubedoll@haruspex
```

### Structure

| File | Purpose |
|---|---|
| `common.nix` | Shared config: shell, git, tmux, CLI tools, environment |
| `hosts/haruspex.nix` | Machine-specific: CUDA env, brew PATH, GPU aliases |
| `flake.nix` | Flake entrypoint, defines home-manager configurations |

### Shell (bash)

Managed aliases:

| Alias | Expands to |
|---|---|
| `ll` | `eza -la --icons --git` |
| `ls` | `eza` |
| `lt` | `eza --tree --level=2` |
| `cat` | `bat --paging=never` |
| `du` | `dust` |
| `g` | `git` |
| `k` | `kubectl` |
| `dc` | `docker compose` |
| `gpu` | `nvidia-smi` |
| `gpuw` | `watch -n1 nvidia-smi` |
| `temps` | `sensors` |

Shell integrations loaded in order: bash-preexec, starship, zoxide, direnv,
atuin, mise, 1Password plugins.

### Git

- Committer: `cagyirey <8145742+cagyirey@users.noreply.github.com>`
- SSH commit signing via forwarded 1Password agent
- Delta as pager (side-by-side, line numbers, hyperlinks)
- Aliases: `co`, `br`, `ci`, `st`, `lg`, `unstage`, `last`, `amend`

### tmux

Prefix is `Ctrl-b` (default). Key bindings:

| Binding | Action |
|---|---|
| `\|` | Split horizontal (keeps cwd) |
| `-` | Split vertical (keeps cwd) |
| `c` | New window (keeps cwd) |
| `h/j/k/l` | Navigate panes (vim-style) |
| `H/J/K/L` | Resize panes |
| `Ctrl-h / Ctrl-l` | Previous / next window |
| `s` | Session tree picker |
| `v` (copy mode) | Begin selection |
| `y` (copy mode) | Yank selection |
| `r` | Reload config |
| `Ctrl-s` | Save session (resurrect) |
| `Ctrl-r` | Restore session (resurrect) |

Plugins (via TPM):
- **tmux-resurrect** — save/restore sessions across tmux server restarts
- **tmux-continuum** — auto-save every 15 min, auto-restore on start

### Rust toolchain

- Rustup stable toolchain, managed by the `rust` cloud-init module
- **mold** linker: configured globally in `~/.cargo/config.toml`
- **sccache**: available but not globally enabled (incompatible with incremental
  compilation). Use explicitly: `RUSTC_WRAPPER=sccache cargo build`
- **lspmux**: LSP multiplexer so multiple Claude Code sessions share one
  rust-analyzer instance per workspace. Runs as `systemd --user` service.
- **rust-analyzer config**: `~/.config/rust-analyzer/rust-analyzer.toml` — build
  scripts and proc-macros disabled by default for memory. Override per-project.

---

## Installed tools

### Via Homebrew (managed by cloud-init-ts homebrew module)

| Category | Tools |
|---|---|
| Core CLI | `ripgrep`, `fd`, `fzf`, `bat`, `jq`, `yq`, `eza`, `zoxide`, `direnv`, `btop`, `mtr` |
| Dev experience | `starship`, `atuin`, `git-delta`, `lazygit`, `yazi`, `lazydocker` |
| Node.js | `node`, `pnpm` |
| GitHub | `gh` |
| Secrets | `1password-cli` |
| IaC | `pulumi`, `pulumi/tap/esc` |
| Cloudflare | `flarectl` |
| Rust | `sccache`, `mold`, `lspmux` |
| Runtime mgmt | `mise` |
| Diagnostics | `bandwhich`, `dust`, `hyperfine`, `tokei` |
| ML | `huggingface-cli` |
| Cloud CLIs | `awscli`, `azure-cli`, `google-cloud-sdk` |
| Browser | `lynx` |

### Via APT (base packages + modules)

| Category | Packages |
|---|---|
| Build | `build-essential`, `cmake`, `pkg-config`, `libssl-dev`, `libclang-dev`, `openssl` |
| System | `tmux`, `git`, `curl`, `wget` |
| Monitoring | `nvtop`, `lm-sensors`, `smartmontools` |
| Browser | `firefox` (Mozilla APT, not snap) |
| Security | `ufw`, `fail2ban`, `unattended-upgrades` |
| NVIDIA | `nvidia-driver-590`, `cuda-toolkit-13-1`, `nvidia-container-toolkit` |
| Auth | `libpam-ssh-agent-auth`, `fido2-tools` |

### Via GitHub releases (late-commands)

| Tool | Version | Purpose |
|---|---|---|
| `browsh` | v1.8.2 | TUI browser with full JS support (uses headless Firefox) |
| `bandwhich` | v0.23.1 | Network bandwidth monitor (installed to `/usr/local/bin` for root access) |

---

## Security

### Firewall (UFW)

Default deny incoming, allow outgoing. SSH (port 22) allowed.
Docker bridge interfaces should be added if containers need inbound traffic.

### Fail2ban

SSH jail: 3 failed attempts = 24-hour ban. Watches systemd journal.

```bash
sudo fail2ban-client status sshd    # check ban status
```

### Automatic updates

Unattended-upgrades runs daily for security and regular updates. Auto-removes
unused kernels and dependencies. Auto-reboot is **disabled** (long-running agent
workloads).

### SSH access

- Cloudflare Zero Trust tunnel for remote access
- SSH keys imported from GitHub (`gh:cagyirey`)
- YubiKey PAM auth via `pam_ssh_agent_auth`

### Claude Code secret protection

PreToolUse hook (`~/.claude/hooks/block-secrets.sh`) blocks:
- 1Password / Pulumi ESC secret reads
- Environment variable dumps
- Reading credential files (`.env`, `.pem`, `.key`, private keys)
- Shell history access
- Command substitution exfiltration (`$(op ...)`, `` `esc ...` ``)

### 1Password integration

- SSH agent forwarding from macOS 1Password desktop app
- SSH commit signing (no `gpg.ssh.program` — uses forwarded agent directly)
- Shell plugins: `source ~/.config/op/plugins.sh` (set up per-tool with `op plugin init`)
- Cloud CLIs without plugins use `op run`: `HF_TOKEN="op://vault/item/field" op run -- command`

---

## Services

| Service | Type | Purpose |
|---|---|---|
| `lspmux` | systemd user | LSP multiplexer for rust-analyzer |
| `brew-upgrade` | systemd user timer | Weekly brew upgrade (Sun 3am) |
| `docker` | system | Container runtime (data root: `/home/docker`) |
| `cloudflared` | system | Cloudflare tunnel |
| `fail2ban` | system | Intrusion prevention |
| `unattended-upgrades` | system | Automatic apt updates |

---

## Quick reference

```bash
# Apply Day 1 config changes
cd ~/Workspace/haruspex/nix && home-manager switch --flake .#kubedoll@haruspex

# Regenerate Day 0 autoinstall YAML
cd ~/Workspace/haruspex/src/typescript/cloud-init-ts && npx tsx configs/haruspex.ts

# GPU status
nvidia-smi                    # or: gpu / gpuw

# Docker
lazydocker                    # TUI dashboard
sudo bandwhich                # network traffic by process

# Tmux session recovery
# (automatic on tmux start via continuum)
# Manual: prefix + Ctrl-s (save), prefix + Ctrl-r (restore)

# 1Password plugin setup (interactive, per-tool)
op plugin init aws
op plugin init gh

# Secrets in commands (without plugins)
HF_TOKEN="op://Private/.../token" op run -- some-command

# Check firewall / fail2ban
sudo ufw status
sudo fail2ban-client status sshd

# Rust build (clean, with sccache)
RUSTC_WRAPPER=sccache cargo build

# Brew maintenance
brew upgrade && brew cleanup
```
