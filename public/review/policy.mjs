// Shared by the local approval route and the interactive browser example.
// Return an explanation for every blocked transition. Only null allows approval.
/**
 * @param {string[]} required
 * @param {{name:string, status:string}[]} gates
 * @param {string | undefined} checked
 * @param {string | undefined} current
 */
export function approvalBlock(required, gates, checked, current) {
  if (!checked || current !== checked) return "The patch changed. Run the checks again."
  if (!required.length) return "No checks configured."
  for (const name of required) {
    const results = gates.filter(g => g.name === name)
    if (results.length !== 1) return "Missing or duplicate result for " + name + "."
    if (results[0].status !== "passed") return "Check did not pass: " + name + "."
  }
  if (gates.length !== required.length) return "Unexpected check results."
  return null
}
