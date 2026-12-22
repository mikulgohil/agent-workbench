import { cases, check, evaluate } from "./cases.mjs"
import { approvalBlock } from "./policy.mjs"

const get = id => document.getElementById(id)
const money = value => (value / 100).toFixed(2)
let task, revision, phase, checked, history
const fn = () => revision === 1 ? task.mutants[0][1] : task.fixed
const version = () => task.id + "-r" + revision
const required = ["basic", "boundary"]
const result = (name, rows) => ({ name, status: rows.every(row => row.status === "passed") ? "passed" : "failed" })
function reset(index) {
  task = cases[index]
  revision = 1
  phase = "initial"
  checked = null
  history = []
  get("amount").value = 0
  render()
}
function test() {
  const basic = check(fn(), task.smoke)
  const boundary = check(fn(), task.edge)
  const gates = [result("basic", basic), result("boundary", boundary)]
  checked = { version: version(), source: String(fn()), gates, rows: basic.concat(boundary) }
  history.push(checked)
  phase = blocked() ? "failed" : "ready"
}
function blocked() {
  return approvalBlock(required, checked?.gates ?? [], checked?.version, version())
}
function probe() {
  const amount = task.threshold + Number(get("amount").value)
  const observed = fn()(amount), expected = task.expected(amount)
  get("amountLabel").textContent = "AED " + money(amount)
  get("amount").setAttribute("aria-valuetext", get("amountLabel").textContent)
  get("probeResult").innerHTML = `<span>Expected <b>${money(expected)}</b></span><span class="${observed === expected ? "ok" : "bad"}">Actual <b>${money(observed)}</b></span>`
}
function render() {
  const done = phase === "approved" || phase === "rejected"
  const fresh = checked?.version === version()
  const rows = fresh ? checked.rows : check(fn(), task.smoke)
  const failures = rows.filter(t => t.status === "failed")
  const failed = failures[0]
  const count = rows.length - failures.length
  for (const [i, el] of [...get("rules").children].entries()) el.setAttribute("aria-pressed", cases[i] === task)
  get("revision").textContent = "Patch 0" + revision + (revision === 1 ? " / Proposed" : " / Corrected")
  get("issue").textContent = task.title
  get("file").textContent = "checkout/" + task.id + ".js"
  get("rule").textContent = task.rule
  get("diff").replaceChildren()
  for (const [sign, text] of [["−", task.before], ["+", String(fn())]]) {
    const line = document.createElement("span")
    line.textContent = sign + " " + text
    get("diff").append(line)
  }
  get("field").textContent = "Try a different " + task.field.toLowerCase()
  get("inputName").textContent = task.field
  get("scale").innerHTML = [-100,0,100].map(n => `<span>${money(task.threshold+n)}</span>`).join("")
  probe()
  get("count").textContent = count + "/" + rows.length + " passed"
  get("results").innerHTML = rows.map(row => {
    const good = row.status === "passed"
    return `<tr class="${good ? "" : "error"}"><td>${money(row.input)}</td><td>${money(row.expected)}</td><td>${money(row.actual)}</td><td class="${good ? "ok" : "bad"}"><span class="sr">${row.status}</span><span aria-hidden="true">${good ? "✓" : "✕"}</span></td></tr>`
  }).join("")
  const amount = failed && money(failed.input)
  const steps = {
    initial: ["Boundary untested", "The two basic tests skip the exact limit. Check the amounts around it.", "Run boundary checks"],
    failed: ["Approval blocked", failed && `At AED ${amount}, the ${task.result.toLowerCase()} is AED ${money(failed.actual)}. It should be AED ${money(failed.expected)}.`, "Try corrected patch"],
    changed: ["New patch, new checks", "The code changed. The previous test results can’t authorize this version.", "Rerun checks"],
    ready: ["Ready for your review", "Every required test passed. Review the diff and decide whether to accept it.", "Approve patch"],
    approved: ["Patch approved", "You accepted the checked revision. Save the evidence or try another rule.", "Save review · JSON"],
    rejected: ["Patch rejected", "You declined this revision. The review record includes your decision.", "Save review · JSON"],
  }
  const [title, text, label] = steps[phase]
  get("decision").className = phase
  get("decision").innerHTML = `<strong>${title}</strong><p>${text}</p>`
  get("mainAction").textContent = label
  get("otherAction").textContent = done ? "Start over" : "Reject"
  get("links").textContent = "All amounts in AED · " + task.result + " shown"
}
function save() {
  const data = { type: "Agent Workbench · browser exercise", rule: task.rule, currencyUnit: "fils",
    revision: version(), source: String(fn()), basic: check(fn(), task.smoke), history, decision: phase, gitCommit: null }
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {type:"application/json"}))
  const link = document.createElement("a")
  link.href = url
  link.download = "review-" + version() + ".json"
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
get("mainAction").onclick = () => {
  if (phase === "initial" || phase === "changed") test()
  else if (phase === "failed") { revision++; phase = "changed" }
  else if (phase === "ready" && !blocked()) phase = "approved"
  else if (phase === "approved" || phase === "rejected") return save()
  render()
  if (matchMedia("(max-width: 760px)").matches) {
    const target = phase === "changed" ? get("revision") : get("checks")
    target.scrollIntoView({ block: "start" })
  }
}
get("otherAction").onclick = () => {
  if (phase === "approved" || phase === "rejected") {
    reset(cases.indexOf(task))
    get("rules").scrollIntoView({block:"nearest"})
  } else { phase = "rejected"; render() }
}
get("amount").oninput = probe
cases.forEach((c, i) => {
  const el = document.createElement("button")
  el.textContent = c.label
  el.onclick = () => reset(i)
  get("rules").append(el)
})
reset(0)

const ev = evaluate()
get("stats").innerHTML = [[ev.basicCaught,ev.seeded,"Basic tests caught"],[ev.fullCaught,ev.seeded,"Expanded tests caught"],[ev.falseAlarms,ev.controls,"False alarms"]].map(([n,total,label]) => `<div><div>${n}<small> / ${total}</small></div>${label}</div>`).join("")
const cell = (row, key) => row[key].length ? "Caught" : row.label === "Control" ? "Passed" : "Missed"
get("matrix").innerHTML = `<table><thead><tr><th>Sample</th><th>Basic</th><th>Expanded</th></tr></thead><tbody>${ev.rows.map(row => `<tr><td>${row.rule} · ${row.label}</td><td>${cell(row,"basicFailures")}</td><td>${cell(row,"fullFailures")}</td></tr>`).join("")}</tbody></table>`
get("limit").textContent = "The expanded tests still missed one bug. A request above AED 300 can reset the refund cap. This exercise measures test coverage on these examples only. AI model accuracy remains unmeasured."
