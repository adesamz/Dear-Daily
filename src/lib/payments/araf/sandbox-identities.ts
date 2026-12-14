/**
 * Synthetic BVNs published in ARAF's sandbox guide. Never use these in production
 * or accept real BVNs through the demo checkout.
 */
const ARAF_SANDBOX_TEST_BVNS = new Set([
  "22200000001",
  "22200000002",
  "22200000003",
  "22200000004",
  "22200000005",
  "22200000006",
  "22200000011",
  "22200000012",
  "22200000013",
  "22200000014",
  "22200000015",
  "22200000016",
  "22200000017",
  "22200000018",
  "22200000019",
  "22200000020",
  "22200000028",
  "22200000097",
  "22200000098",
  "22200000099",
]);

export function isArafSandboxTestBvn(value: unknown): value is string {
  return typeof value === "string" && ARAF_SANDBOX_TEST_BVNS.has(value);
}
