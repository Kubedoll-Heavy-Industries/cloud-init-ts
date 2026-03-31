import { ModuleContribution } from "../builders";

export interface UnattendedUpgradesModuleOptions {
  /** Allow regular (non-security) updates. Default: true. */
  allowUpdates?: boolean;
  /** Auto-remove unused kernels and dependencies. Default: true. */
  autoRemove?: boolean;
  /** Auto-reboot when required (e.g. kernel upgrade). Default: false. */
  autoReboot?: boolean;
  /** Time to auto-reboot (24h format, e.g. "04:00"). Only applies if autoReboot is true. */
  autoRebootTime?: string;
  /** Reboot even if users are logged in. Default: false. */
  autoRebootWithUsers?: boolean;
}

/**
 * Unattended-upgrades configuration module.
 *
 * Writes a drop-in apt config for automatic security and (optionally)
 * regular package updates.
 */
export function unattendedUpgrades(
  options: UnattendedUpgradesModuleOptions = {},
): ModuleContribution {
  const {
    allowUpdates = true,
    autoRemove = true,
    autoReboot = false,
    autoRebootTime = "04:00",
    autoRebootWithUsers = false,
  } = options;

  const lines: string[] = [];

  if (autoRemove) {
    lines.push(
      'Unattended-Upgrade::Remove-Unused-Kernel-Packages "true";',
      'Unattended-Upgrade::Remove-New-Unused-Dependencies "true";',
      'Unattended-Upgrade::Remove-Unused-Dependencies "true";',
      "",
    );
  }

  if (autoReboot) {
    lines.push(
      'Unattended-Upgrade::Automatic-Reboot "true";',
      `Unattended-Upgrade::Automatic-Reboot-Time "${autoRebootTime}";`,
      `Unattended-Upgrade::Automatic-Reboot-WithUsers "${autoRebootWithUsers}";`,
      "",
    );
  }

  const origins = [
    '"${distro_id}:${distro_codename}";',
    '"${distro_id}:${distro_codename}-security";',
  ];
  if (allowUpdates) {
    origins.splice(1, 0, '"${distro_id}:${distro_codename}-updates";');
  }

  lines.push(
    "Unattended-Upgrade::Allowed-Origins {",
    ...origins.map((o) => `    ${o}`),
    "};",
  );

  return {
    packages: ["unattended-upgrades"],
    lateCommands: [],
    writeFiles: [
      {
        path: "/etc/apt/apt.conf.d/52-unattended-upgrades",
        content: lines.join("\n"),
        permissions: "0644",
        owner: "root:root",
      },
    ],
  };
}
