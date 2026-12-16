"use strict";

const deviceNames = {
  guest: "Guest Wi-Fi devices",
  staff: "Staff Wi-Fi and workstations",
  it: "Dedicated IT workstation",
  printServer: "Public print server",
  printers: "Public printers",
  management: "Switch and AP management interfaces",
  circulation: "Circulation system",
};
const vlanNames = {
  original: "Original VLAN",
  vlan10: "VLAN 10", vlan20: "VLAN 20", vlan30: "VLAN 30", vlan40: "VLAN 40",
  vlan50: "VLAN 50", vlan60: "VLAN 60", vlan70: "VLAN 70",
};
const originalLocations = Object.fromEntries(Object.keys(deviceNames).map(id => [id, "original"]));
const storageKey = "cedar-branch-network-design-v1";
const board = document.querySelector("#vlan-board");
const zoneTemplate = document.querySelector("#vlan-template");
const firewall = document.querySelector("#filter-location");
const status = document.querySelector("#network-move-status");
const feedback = document.querySelector("#network-feedback");
const zones = new Map();
const cards = new Map();

let locations = { ...originalLocations };
let selectedDevice = null;
let drag = null;
let suppressPointerClick = false;

try {
  const saved = JSON.parse(sessionStorage.getItem(storageKey));
  if (saved) {
    for (const id of Object.keys(deviceNames)) {
      if (Object.hasOwn(vlanNames, saved.locations?.[id])) locations[id] = saved.locations[id];
    }
    firewall.value = saved.firewall === "zones" ? "zones" : "edge";
  }
} catch {
  // Continue with the original layout if session storage is unavailable.
}

function saveDesign() {
  try {
    sessionStorage.setItem(storageKey, JSON.stringify({ locations, firewall: firewall.value }));
  } catch {
    // The activity remains usable for the current page.
  }
}

function updateBoard() {
  for (const [id, card] of cards) {
    const destination = zones.get(locations[id]).devices;
    if (card.parentElement !== destination) destination.append(card);
    card.setAttribute("aria-pressed", String(id === selectedDevice));
  }
  for (const [id, zone] of zones) {
    const isEmpty = zone.devices.childElementCount === 0;
    zone.heading.textContent = id === "original" && zone.devices.childElementCount > 1
      ? "Original shared VLAN" : vlanNames[id];
    zone.empty.hidden = !isEmpty || selectedDevice !== null;
    zone.place.hidden = selectedDevice === null || locations[selectedDevice] === id;
  }
}

function moveDevice(device, vlan, returnFocus = false) {
  if (locations[device] === vlan) return;
  locations[device] = vlan;
  selectedDevice = null;
  feedback.hidden = true;
  updateBoard();
  saveDesign();
  status.textContent = `${deviceNames[device]} moved to ${vlanNames[vlan]}.`;
  if (returnFocus) cards.get(device).focus();
}

function checkDesign(assignment, filter) {
  const issues = [];
  const hasOtherDevice = id => Object.keys(assignment).some(other => other !== id && assignment[other] === assignment[id]);
  if (hasOtherDevice("guest")) issues.push("Give Guest Wi-Fi its own VLAN, separate from the library's internal devices.");

  const sharedServices = ["printServer", "printers", "management", "circulation"]
    .filter(hasOtherDevice).map(id => deviceNames[id]);
  if (sharedServices.length) {
    issues.push(`Give each of these services or interfaces its own VLAN: ${sharedServices.join(", ")}.`);
  }
  if (filter !== "zones") issues.push("Have the firewall filter traffic between VLANs as well as at the internet boundary.");
  return issues;
}

function updateDrag(event) {
  if (!drag || drag.pointerId !== event.pointerId) return;
  if (!drag.preview) {
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 7) return;
    drag.preview = document.createElement("div");
    drag.preview.className = "device-preview";
    drag.preview.textContent = deviceNames[drag.device];
    drag.preview.setAttribute("aria-hidden", "true");
    document.body.append(drag.preview);
    drag.card.classList.add("is-dragging");
  }
  if (event.clientY < 96) window.scrollBy(0, -18);
  else if (event.clientY > window.innerHeight - 42) window.scrollBy(0, 18);
  drag.preview.style.left = `${Math.min(event.clientX + 12, window.innerWidth - drag.preview.offsetWidth - 8)}px`;
  drag.preview.style.top = `${Math.min(event.clientY + 12, window.innerHeight - drag.preview.offsetHeight - 8)}px`;
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-vlan]");
  drag.target?.classList.remove("is-drop-target");
  drag.target = target?.dataset.vlan !== locations[drag.device] ? target : null;
  drag.target?.classList.add("is-drop-target");
}

function finishDrag(event) {
  if (!drag || drag.pointerId !== event.pointerId) return;
  const { card, device, preview, target } = drag;
  drag = null;
  if (!preview) return;
  suppressPointerClick = true;
  preview.remove();
  card.classList.remove("is-dragging");
  target?.classList.remove("is-drop-target");
  if (event.type === "pointerup" && target) moveDevice(device, target.dataset.vlan);
}

for (const [id, name] of Object.entries(vlanNames)) {
  const panel = zoneTemplate.content.firstElementChild.cloneNode(true);
  const heading = panel.querySelector("h3");
  const devices = panel.querySelector(".vlan-devices");
  const empty = panel.querySelector(".vlan-empty");
  const place = panel.querySelector(".place-device");
  heading.id = `design-${id}`;
  panel.setAttribute("aria-labelledby", heading.id);
  panel.dataset.vlan = id;
  if (id === "original") panel.classList.add("vlan-original");
  place.setAttribute("aria-label", `Place selected device in ${name}`);
  place.addEventListener("click", () => {
    if (selectedDevice) moveDevice(selectedDevice, id, true);
  });
  zones.set(id, { heading, devices, empty, place });
  board.append(panel);
}

for (const [id, name] of Object.entries(deviceNames)) {
  const card = document.createElement("button");
  card.type = "button";
  card.className = "device-card";
  card.textContent = name;
  card.addEventListener("click", event => {
    if (suppressPointerClick && event.detail > 0) return;
    selectedDevice = selectedDevice === id ? null : id;
    status.textContent = selectedDevice ? `${name} selected. Choose a VLAN.` : "Selection cleared.";
    updateBoard();
  });
  card.addEventListener("pointerdown", event => {
    suppressPointerClick = false;
    if (event.button !== 0 || event.pointerType === "touch" || drag) return;
    drag = { device: id, card, pointerId: event.pointerId, x: event.clientX, y: event.clientY };
    card.setPointerCapture(event.pointerId);
  });
  card.addEventListener("pointermove", updateDrag);
  card.addEventListener("pointerup", finishDrag);
  card.addEventListener("pointercancel", finishDrag);
  card.addEventListener("lostpointercapture", finishDrag);
  cards.set(id, card);
}

firewall.addEventListener("change", () => {
  feedback.hidden = true;
  saveDesign();
});
document.querySelector("#reset-network").addEventListener("click", () => {
  locations = { ...originalLocations };
  selectedDevice = null;
  firewall.value = "edge";
  feedback.hidden = true;
  status.textContent = "The original shared network has been restored.";
  updateBoard();
  saveDesign();
});
document.querySelector("#check-network").addEventListener("click", () => {
  const issues = checkDesign(locations, firewall.value);
  const heading = document.createElement("strong");
  feedback.replaceChildren(heading);
  feedback.dataset.result = issues.length ? "revise" : "pass";
  if (issues.length) {
    heading.textContent = "Revise the layout";
    const list = document.createElement("ul");
    for (const issue of issues) {
      const item = document.createElement("li");
      item.textContent = issue;
      list.append(item);
    }
    feedback.append(list);
  } else {
    heading.textContent = "Your layout meets the segmentation requirements.";
    const next = document.createElement("p");
    const link = document.createElement("a");
    link.href = "rules.html";
    link.textContent = "Test the firewall rules";
    next.append("Copy your layout to the project reference. ", link, " to allow the required connections.");
    feedback.append(next);
  }
  feedback.hidden = false;
});

updateBoard();
document.querySelector("#network-builder").hidden = false;
