import { ModuleContribution } from "../builders";

export interface Fail2banJail {
  name: string;
  enabled?: boolean;
  port?: string;
  backend?: string;
  maxretry?: number;
  bantime?: string;
  findtime?: string;
}

export interface Fail2banModuleOptions {
  /** Default ban time (e.g. "1h"). */
  bantime?: string;
  /** Default find time window (e.g. "10m"). */
  findtime?: string;
  /** Default max retries before ban. */
  maxretry?: number;
  /** Jail definitions. */
  jails: Fail2banJail[];
}

/**
 * Fail2ban module.
 *
 * Writes a jail.local with the provided defaults and jail definitions.
 */
export function fail2ban(options: Fail2banModuleOptions): ModuleContribution {
  const {
    bantime = "1h",
    findtime = "10m",
    maxretry = 5,
    jails,
  } = options;

  const lines: string[] = [
    "[DEFAULT]",
    `bantime = ${bantime}`,
    `findtime = ${findtime}`,
    `maxretry = ${maxretry}`,
  ];

  for (const jail of jails) {
    lines.push("", `[${jail.name}]`);
    lines.push(`enabled = ${jail.enabled !== false ? "true" : "false"}`);
    if (jail.port) lines.push(`port = ${jail.port}`);
    if (jail.backend) lines.push(`backend = ${jail.backend}`);
    if (jail.maxretry !== undefined) lines.push(`maxretry = ${jail.maxretry}`);
    if (jail.bantime) lines.push(`bantime = ${jail.bantime}`);
    if (jail.findtime) lines.push(`findtime = ${jail.findtime}`);
  }

  return {
    packages: ["fail2ban"],
    lateCommands: [],
    writeFiles: [
      {
        path: "/etc/fail2ban/jail.local",
        content: lines.join("\n"),
        permissions: "0644",
        owner: "root:root",
      },
    ],
  };
}
