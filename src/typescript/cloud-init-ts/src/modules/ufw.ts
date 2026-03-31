import { ModuleContribution } from "../builders";

export interface UfwModuleOptions {
  /** Ports/services to allow inbound (e.g. "ssh", "80/tcp", "443"). */
  allow: string[];
  /** Network interfaces to allow all inbound traffic on (e.g. "docker0"). */
  allowInterfaces?: string[];
}

/**
 * UFW firewall module.
 *
 * Defaults to deny incoming / allow outgoing, then opens the specified
 * ports and interfaces.
 */
export function ufw(options: UfwModuleOptions): ModuleContribution {
  const { allow, allowInterfaces = [] } = options;

  const rules = [
    ...allow.map((port) => `ufw allow ${port}`),
    ...allowInterfaces.map((iface) => `ufw allow in on ${iface}`),
  ];

  return {
    packages: ["ufw"],
    lateCommands: [
      `curtin in-target -- bash -c 'ufw default deny incoming && ufw default allow outgoing && ${rules.join(" && ")} && ufw --force enable'`,
    ],
  };
}
