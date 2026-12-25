/**
 * Where providers step in. Amazon reviews accounts from 5% bounced or 0.1% marked as spam, and
 * Resend marks 4% and 0.08% as risk. Warnings start at half of the stricter line.
 */
export const LIMITS = {
  bounced: { watch: 0.02, risk: 0.04 },
  complained: { watch: 0.0004, risk: 0.0008 },
};
