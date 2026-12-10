"use strict";

const fields = [
  { key: "source", label: "Source", choices: ["Any", "Guest", "Staff", "Print Server", "IT Workstation"] },
  { key: "destination", label: "Destination", choices: ["Any", "Print Server", "Printers", "Device Management", "Circulation System"] },
  { key: "service", label: "Service", choices: ["Any", "HTTPS", "IPP"] },
  { key: "action", label: "Action", choices: ["Allow", "Deny"] },
];
const trafficExamples = [
  ["Guest", "Print Server", "HTTPS"],
  ["Print Server", "Printers", "IPP"],
  ["Guest", "Printers", "IPP"],
  ["IT Workstation", "Device Management", "HTTPS"],
  ["Staff", "Device Management", "HTTPS"],
  ["Staff", "Circulation System", "HTTPS"],
  ["Guest", "Circulation System", "HTTPS"],
];

function traceTraffic(rules, [source, destination, service]) {
  const matches = (ruleValue, trafficValue) => ruleValue === "Any" || ruleValue === trafficValue;
  const index = rules.findIndex(rule => matches(rule.source, source)
    && matches(rule.destination, destination) && matches(rule.service, service));
  return index === -1 ? { index, action: "Deny" } : { index, action: rules[index].action };
}

const storageKey = "cedar-branch-policy-v1";
const rules = readRules();
const list = document.querySelector("#rule-list");
const add = document.querySelector("#add-rule");
const result = document.querySelector("#trace-result");
const traffic = document.querySelector("#traffic");

function readRules() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey));
    if (Array.isArray(saved)) {
      return saved.filter(rule => rule && fields.every(field => field.choices.includes(rule[field.key])));
    }
  } catch {
    // The checker still works in memory when storage is unavailable.
  }
  return [];
}

function saveRules() {
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(rules));
  } catch {
    // Keep the current page usable when storage is unavailable.
  }
}

function labelTraffic([source, destination, service]) {
  return `${source} → ${destination} · ${service}`;
}

trafficExamples.forEach((example, index) => traffic.add(new Option(labelTraffic(example), index)));

function clearTrace() {
  delete result.dataset.action;
  result.textContent = "Select a traffic example and run a trace.";
}

function renderRules() {
  document.querySelector("#empty").hidden = rules.length > 0;
  const rows = rules.map((rule, index) => {
    const row = document.createElement("li");
    row.className = "rule";
    row.innerHTML = '<span class="position"></span><div class="fields"></div><div class="rule-buttons"></div>';
    row.querySelector(".position").textContent = String(index + 1).padStart(2, "0");

    for (const { key, label, choices } of fields) {
      const control = document.createElement("label");
      control.textContent = label;
      const select = document.createElement("select");
      select.setAttribute("aria-label", `Rule ${index + 1} ${label.toLowerCase()}`);
      for (const value of choices) select.add(new Option(value, value, false, rule[key] === value));
      select.addEventListener("change", () => {
        rule[key] = select.value;
        saveRules();
        clearTrace();
      });
      control.append(select);
      row.querySelector(".fields").append(control);
    }

    for (const [label, step] of [["Up", -1], ["Down", 1], ["Remove", 0]]) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.setAttribute("aria-label", `${label} rule ${index + 1}`);
      button.disabled = index + step < 0 || index + step >= rules.length;
      button.addEventListener("click", () => {
        rules.splice(index, 1);
        if (step) rules.splice(index + step, 0, rule);
        saveRules();
        renderRules();
        clearTrace();
        const next = Math.min(index + step, rules.length - 1);
        const movedButton = list.children[next]?.querySelectorAll("button")[[ -1, 1, 0 ].indexOf(step)];
        (movedButton && !movedButton.disabled
          ? movedButton : list.children[next]?.querySelector("select") ?? add).focus();
      });
      row.querySelector(".rule-buttons").append(button);
    }
    return row;
  });
  list.replaceChildren(...rows);
}

add.addEventListener("click", () => {
  rules.push({ source: "Guest", destination: "Print Server", service: "HTTPS", action: "Deny" });
  saveRules();
  renderRules();
  clearTrace();
  list.lastElementChild.querySelector("select").focus();
});

traffic.addEventListener("change", clearTrace);
document.querySelector("#trace-form").addEventListener("submit", event => {
  event.preventDefault();
  const example = trafficExamples[Number(traffic.value)];
  const { index, action } = traceTraffic(rules, example);
  result.dataset.action = action;
  const match = index === -1 ? "No rule matched. The default deny applied."
    : `Rule ${index + 1} matched first. Later rules were skipped.`;
  result.textContent = `${action === "Allow" ? "Allowed" : "Denied"} · ${labelTraffic(example)}. ${match}`;
});

renderRules();
