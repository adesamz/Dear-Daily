/** Public, allowlisted profile fields shown by the Pay with ARAF management demo. */
export interface ArafDemoProfile {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  created_at: string | null;
  source: "dear-daily";
}
