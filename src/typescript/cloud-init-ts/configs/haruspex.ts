import * as fs from "fs";
import * as path from "path";

import {
  AutoinstallBuilder,
  docker,
  nvidia,
  rust,
  homebrew,
  yubikey,
  nix,
  cloudflare,
  ufw,
  fail2ban,
  unattendedUpgrades,
  bootDisk,
  zfsRootPool,
  zfsUserHome,
  toYaml,
} from "../src";

/**
 * Haruspex machine configuration.
 *
 * RTX 4070 Ti workstation — the "brain" of the Haruspex AI lab cluster.
 * NVMe boot with ZFS root, optimized for inference workloads.
 *
 * Run with: npx tsx configs/haruspex.ts
 */

// ---------------------------------------------------------------------------
// Storage layout: ZFS-on-root with NVMe
// ---------------------------------------------------------------------------

const boot = bootDisk({
  id: "nvme0",
  match: { ssd: true },
  efiSize: "512M",
  bootSize: "2G",
});

const rootPool = zfsRootPool({
  id: "nvme0",
  pool: "rpool",
  vdevs: [boot.rootPartitionId],
  systemDatasets: ["/var/lib", "/var/log", "/var/spool"],
  persistentDatasets: ["/srv"],
});

const kubedollHome = zfsUserHome({
  poolId: "nvme0-rpool",
  pool: "rpool",
  user: "kubedoll",
});

// ---------------------------------------------------------------------------
// Build config
// ---------------------------------------------------------------------------

const config = new AutoinstallBuilder()
  // Installer settings
  .refreshInstaller(true)
  .locale("en_US.UTF-8")
  .keyboard({ layout: "us" })
  .ssh({ "install-server": true, "allow-pw": false })
  .codecs(true)
  .drivers(true)
  .oem("auto")
  .kernel({ flavor: "hwe" })
  .timezone("geoip")
  .updates("all")

  // Storage
  .swap(0)
  .storage([...boot.entries, ...rootPool, kubedollHome])

  // Base packages
  .packages([
    "build-essential",
    "tmux",
    "git",
    "curl",
    "wget",
    "pkg-config",
    "cmake",
    "openssl",
    "libssl-dev",
    "libclang-dev",
    // System observability
    "nvtop",
    "lm-sensors",
    "smartmontools",
    // TUI browsing (browsh requires Firefox)
    "firefox",
    // Security hardening (packages managed by their respective modules)
    // Optional: desktop environment (Plasma idles at ~100-150MB VRAM)
    // "kde-plasma-desktop",
  ])

  // User account
  .addUser({
    name: "kubedoll",
    groups: ["users", "docker", "plugdev"],
    sudo: "ALL=(ALL) NOPASSWD:ALL",
    lock_passwd: false,
    shell: "/bin/bash",
    ssh_import_id: ["gh:cagyirey"],
  })

  // Modules (order matters for late-commands execution)
  .addModule(homebrew({
    user: "kubedoll",
    packages: [
      // Core CLI tools
      "ripgrep", "fd", "fzf", "bat", "jq", "yq",
      "eza", "zoxide", "direnv", "btop", "mtr",
      // Dev experience
      "starship", "atuin", "git-delta", "lazygit",
      "yazi", "lazydocker",
      // Node.js toolchain (for monorepo)
      "node", "pnpm",
      // GitHub CLI
      "gh",
      // Secrets management
      "1password-cli",
      // IaC
      "pulumi", "pulumi/tap/esc",
      // Cloudflare
      "flarectl",
      // Rust build acceleration
      "sccache", "mold",
      // LSP multiplexer (share one rust-analyzer across sessions)
      "lspmux",
      // Runtime management
      "mise",
      // System diagnostics
      "bandwhich", "dust", "hyperfine", "tokei",
      // ML tooling
      "huggingface-cli",
      // Cloud CLIs
      "awscli", "azure-cli", "google-cloud-sdk",
      // TUI browser
      "lynx",
    ],
  }))
  .addModule(rust({ user: "kubedoll" }))
  .addModule(docker())
  .addModule(nvidia({
    driverVersion: "590",
    cudaVersion: "13-1",
    containerToolkit: true,
  }))
  .addModule(yubikey({ githubUsers: ["cagyirey"] }))
  .addModule(nix({ user: "kubedoll" }))
  .addModule(cloudflare())
  .addModule(ufw({ allow: ["ssh"] }))
  .addModule(fail2ban({
    jails: [{
      name: "sshd",
      port: "ssh",
      backend: "systemd",
      maxretry: 3,
      bantime: "24h",
    }],
  }))
  .addModule(unattendedUpgrades())

  // Firefox: replace snap with Mozilla APT repo (required for browsh)
  .lateCommands([
    "curtin in-target -- bash -c 'install -d -m 0755 /etc/apt/keyrings && wget -qO- https://packages.mozilla.org/apt/repo-signing-key.gpg > /etc/apt/keyrings/packages.mozilla.org.asc'",
    "curtin in-target -- bash -c 'echo \"deb [signed-by=/etc/apt/keyrings/packages.mozilla.org.asc] https://packages.mozilla.org/apt mozilla main\" > /etc/apt/sources.list.d/mozilla.list'",
    "curtin in-target -- bash -c 'printf \"Package: *\\nPin: origin packages.mozilla.org\\nPin-Priority: 1000\\n\" > /etc/apt/preferences.d/mozilla'",
    "curtin in-target -- bash -c 'snap remove firefox; apt-get update && apt-get install -y --allow-downgrades firefox'",
    // browsh TUI browser (GitHub release binary, not in apt)
    "curtin in-target -- bash -c 'wget -qO /tmp/browsh.deb https://github.com/browsh-org/browsh/releases/download/v1.8.2/browsh_1.8.2_linux_amd64.deb && dpkg -i /tmp/browsh.deb && rm /tmp/browsh.deb'",
    // bandwhich system-wide (for sudo bandwhich)
    "curtin in-target -- bash -c 'wget -qO- https://github.com/imsnif/bandwhich/releases/download/v0.23.1/bandwhich-v0.23.1-x86_64-unknown-linux-musl.tar.gz | tar xz -C /usr/local/bin bandwhich'",
  ])

  .build();

// Serialize to YAML
const yamlOutput = toYaml(config);

// Write to http/haruspex/user-data relative to the package root
const outputDir = path.resolve(__dirname, "..", "http", "haruspex");
const outputPath = path.join(outputDir, "user-data");

fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(outputPath, yamlOutput, "utf-8");

console.log(`Written: ${outputPath}`);
console.log(`Size: ${Buffer.byteLength(yamlOutput)} bytes`);
