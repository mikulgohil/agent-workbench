// Amounts are integer fils (100 per AED). Expected examples are explicit,
// independent of both the code under review and the interactive probe.
export const cases = [
  {
    id: "delivery", label: "Delivery", title: "Free delivery from AED 200",
    rule: "Delivery costs AED 15 below AED 200. At AED 200 or more, it’s free.",
    field: "Basket", result: "Delivery fee", threshold: 20000,
    before: "n => n >= 25000 ? 0 : 1500",
    smoke: [[10000,1500],[30000,0]],
    edge: [[19999,1500],[20000,0],[20001,0],[0,1500]],
    expected: n => n < 20000 ? 1500 : 0,
    fixed: n => n >= 20000 ? 0 : 1500,
    mutants: [
      ["Strict threshold", n => n > 20000 ? 0 : 1500],
      ["One fil early", n => n >= 19999 ? 0 : 1500],
      ["Old threshold", n => n >= 25000 ? 0 : 1500],
      ["Fee in dirhams", n => n >= 20000 ? 0 : 15],
    ],
  },
  {
    id: "discount", label: "Discount", title: "Cap the discount at AED 75",
    rule: "Take 20% off, up to AED 75. Round down to the nearest fil.",
    field: "Basket", result: "Discount", threshold: 37500,
    before: "n => Math.floor(n / 5)",
    smoke: [[10000,2000],[30000,6000]],
    edge: [[37499,7499],[37500,7500],[37501,7500],[37505,7500],[4,0]],
    expected: n => n >= 37500 ? 7500 : (n - n % 5) / 5,
    fixed: n => Math.min(7500, Math.floor(n / 5)),
    mutants: [
      ["Cap one fil low", n => Math.min(7499, Math.floor(n / 5))],
      ["No cap", n => Math.floor(n / 5)],
      ["Rounds up", n => Math.min(7500, Math.ceil(n / 5))],
      ["Wrong rate", n => Math.min(7500, Math.floor(n / 4))],
    ],
  },
  {
    id: "refund", label: "Refund", title: "Respect the remaining balance",
    rule: "A customer paid AED 300 and already received AED 80 back. Refund up to the AED 220 left.",
    field: "Request", result: "Refund", threshold: 22000,
    before: "n => Math.min(n, 30000)",
    smoke: [[1000,1000],[15000,15000]],
    edge: [[21999,21999],[22000,22000],[22001,22000],[30000,22000],[0,0]],
    expected: n => n > 22000 ? 22000 : n,
    fixed: n => Math.min(n, 30000 - 8000),
    mutants: [
      ["Subtract twice", n => Math.min(n, 30000 - 16000)],
      ["Ignore prior refund", n => Math.min(n, 30000)],
      ["One fil short", n => Math.min(n, 21999)],
      ["Oversized request resets cap", n => n > 30000 ? 30000 : Math.min(n, 22000)],
    ],
  },
]

export function check(fn, rows) {
  return rows.map(([input, expected]) => {
    const actual = fn(input)
    return { input, expected, actual, status: actual === expected ? "passed" : "failed" }
  })
}

export function evaluate() {
  const rows = cases.flatMap(c => [...c.mutants, ["Control", c.fixed]].map(([label, fn]) => {
    const misses = tests => check(fn, tests).filter(t => t.status === "failed").map(t => t.input)
    return { rule: c.id, label, basicFailures: misses(c.smoke), fullFailures: misses([...c.smoke, ...c.edge]) }
  }))
  const seeded = rows.filter(x => x.label !== "Control")
  const controls = rows.filter(x => x.label === "Control")
  return { seeded: seeded.length, basicCaught: seeded.filter(x => x.basicFailures.length).length,
    fullCaught: seeded.filter(x => x.fullFailures.length).length,
    controls: controls.length, falseAlarms: controls.filter(x => x.fullFailures.length).length, rows }
}
