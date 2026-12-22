/* ===========================================================
   The Tiramisu Lab — shared scripts
   =========================================================== */

/* ---- Config ---- */
const WHATSAPP_NUMBER = "353899525318"; // digits only, incl. country code (no +)
const CURRENCY = "€";

/* Point this at your deployed Cloudflare Worker to switch the order
   page over to on-site Stripe payment (card / Apple Pay / Google Pay).
   While it's empty the site keeps the original WhatsApp flow, so
   nothing breaks until the Worker is live.
   e.g. "https://tiramisu-lab.<your-subdomain>.workers.dev"          */
const CHECKOUT_API = "https://tiramisu-lab.thetiramisulab.workers.dev";

/* Direct Google "write a review" link (opens the star dialog).
   Kept here for later — the QR review banner is currently removed. */
const REVIEW_URL = "https://g.page/r/CcqYdAoQnAT0EAE/review";

/* Days' notice for collection. A day closes at midnight (Dublin time) three
   days ahead: on any date, that day and the next two can't be booked. So at
   midnight on Sunday night, Monday to Wednesday close. The server enforces the
   same rule and sends the first open date with the capacity data. */
const LEAD_DAYS = 3;

/* Today's date in Dublin as yyyy-mm-dd, whatever timezone the visitor is in. */
function dublinTodayISO() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Dublin" }).format(new Date());
}

/* ---- Footer year (all pages) ---- */
const yearEl = document.getElementById("year");
if (yearEl) yearEl.textContent = new Date().getFullYear();

/* ---- Mobile nav toggle (all pages) ---- */
const navToggle = document.querySelector(".nav-toggle");
const navLinks = document.querySelector(".nav-links");
if (navToggle && navLinks) {
  navToggle.addEventListener("click", () => {
    const open = navLinks.classList.toggle("open");
    navToggle.setAttribute("aria-expanded", String(open));
  });
  navLinks.addEventListener("click", (e) => {
    if (e.target.tagName === "A") {
      navLinks.classList.remove("open");
      navToggle.setAttribute("aria-expanded", "false");
    }
  });
}

/* ---- Flavour flip cards (home page) ----
   Flips only on tap/click or keyboard (Enter/Space) — never on hover. */
(function () {
  const cards = document.querySelectorAll(".flavour-card");
  if (!cards.length) return;
  cards.forEach((card) => {
    /* Only one card open at a time: flipping one resets the rest. */
    const toggle = () => {
      const willFlip = !card.classList.contains("flipped");
      cards.forEach((c) => c.classList.remove("flipped"));
      if (willFlip) card.classList.add("flipped");
    };
    card.addEventListener("click", toggle);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        toggle();
      }
    });
  });
})();

/* ===========================================================
   Order & collect page
   =========================================================== */
const orderForm = document.getElementById("orderForm");

if (orderForm) {
  const money = (n) => CURRENCY + n.toFixed(2);

  /* Two sizes per flavour, chosen by the card's toggle. 230 ml = 1 portion,
     1 L = 4 places (capacity and the order limit; it was 3 from 2 Nov to 22 Dec 2026). The 1 L pot costs 4× and comes with
     5 cutlery sets. Size lives on the card's data-size ("single" | "large"). */
  const LARGE_PORTIONS = 4;
  const CUTLERY_SETS_LARGE = 5;
  const SERVES = {
    single: "",
    large: "Serves 5",
  };
  const products = Array.from(document.querySelectorAll(".product")).map((el) => {
    el.dataset.size = "single";
    return {
      el,
      name: el.dataset.name,
      idSingle: el.dataset.idSingle,
      idLarge: el.dataset.idLarge,
      priceSingle: parseFloat(el.dataset.priceSingle),
      priceLarge: parseFloat(el.dataset.priceLarge),
      input: el.querySelector('input[type="number"]'),
    };
  });
  const prodLarge = (p) => p.el.dataset.size === "large";
  const prodPrice = (p) => (prodLarge(p) ? p.priceLarge : p.priceSingle);
  const prodPortions = (p) => (prodLarge(p) ? LARGE_PORTIONS : 1);
  const prodId = (p) => (prodLarge(p) ? p.idLarge : p.idSingle);
  const prodName = (p) => (prodLarge(p) ? p.name + " 1L" : p.name);
  const prodSets = (p) => (prodLarge(p) ? CUTLERY_SETS_LARGE : 1);
  const qtyOf = (p) => parseInt(p.input.value, 10) || 0;
  /* Set a flavour's size and sync its toggle + shown price/descriptor. */
  const applySize = (p, size) => {
    p.el.dataset.size = size === "large" ? "large" : "single";
    const seg = p.el.querySelector(".size-seg");
    if (seg)
      seg.querySelectorAll("button").forEach((b) =>
        b.classList.toggle("on", b.dataset.size === p.el.dataset.size)
      );
    const priceEl = p.el.querySelector("[data-price]");
    if (priceEl) priceEl.textContent = money(prodPrice(p));
    const servesEl = p.el.querySelector("[data-serves]");
    if (servesEl) servesEl.textContent = SERVES[p.el.dataset.size];
  };

  const summaryLines = document.getElementById("summaryLines");
  const summaryTotal = document.getElementById("summaryTotal");
  const flavourCap = document.getElementById("flavourCap");
  const cutleryOpt = document.getElementById("cutleryOpt");
  const cutleryBox = document.getElementById("cutlery");
  const giftBoxOpt = document.getElementById("giftBoxOpt");
  const giftBoxBox = document.getElementById("giftBox");
  const giftBoxLock = document.getElementById("giftBoxLock");
  /* Disposable spoon + napkin, priced per pot. */
  const CUTLERY_EUR = 0.2;
  /* Optional cooler bags — one per 4 230 ml pots (a 1 L pot fills one), €2.50 each. */
  const coolerOpt = document.getElementById("coolerOpt");
  const coolerBox = document.getElementById("coolerBag");
  const COOLER_EUR = 2.5;
  const COOLER_HOLDS = 4;
  /* Gift box: flat €7, only for a whole order of one of these sizes. Includes
     cutlery. */
  const GIFT_BOX_SIZES = [5, 6, 12];
  const GIFT_BOX_EUR = 7;
  /* Gift box: evening collection only (boxes can't be carried into the Office),
     singles only (a 1 L pot won't fit the window box), and a whole order of
     exactly 5/6/12 single pots. */
  const giftBoxEligible = () =>
    !usesOffice() &&
    !cartHasLarge() &&
    GIFT_BOX_SIZES.indexOf(cartSingles()) !== -1;
  /* Why the gift box isn't available right now — shown on the greyed card. */
  const giftBoxLockMsg = () =>
    usesOffice()
      ? "Gift boxes are for evening collection in Clongriffin only."
      : cartHasLarge()
      ? "Gift boxes hold the 230ml pots only."
      : "Gift boxes come in 5, 6 or 12 — adjust your order to add one.";
  const giftBoxOn = () => !!(giftBoxBox && giftBoxBox.checked && giftBoxEligible());
  /* Cutlery is off when a gift box is on (the box already includes it). */
  const cutleryOn = () =>
    !!(cutleryBox && cutleryBox.checked && !giftBoxOn());
  /* A gift box doesn't go in a cooler bag. */
  const coolerOn = () => !!(coolerBox && coolerBox.checked && !giftBoxOn());
  /* True only right after a "+" tap that couldn't add (order already at the
     day's remaining or the per-order max). Drives the cap explanation. */
  let blockedAdd = false;

  /* Most we'll take in one order, in portion-equivalents (a 1 L pot = 4) —
     bigger jobs go through WhatsApp. */
  const MAX_ORDER = 25;
  /* Physical pots in the cart (optionally ignoring one input being edited). */
  const cartQty = (except) =>
    products.reduce((s, p) => s + (p.input === except ? 0 : qtyOf(p)), 0);
  /* Portion-equivalents — a 1 L pot counts as 4. Capacity + the per-order cap
     are measured in PE, so a large pot eats three of the day's slots. */
  const cartUnits = (except) =>
    products.reduce(
      (s, p) => s + (p.input === except ? 0 : qtyOf(p) * prodPortions(p)),
      0
    );
  const cartSingles = () =>
    products.reduce((s, p) => s + (prodLarge(p) ? 0 : qtyOf(p)), 0);
  const cartHasLarge = () => products.some((p) => prodLarge(p) && qtyOf(p) > 0);
  /* Cutlery sets across the cart — 1 per single pot, 5 per 1 L pot. */
  const cartCutlerySets = () =>
    products.reduce((s, p) => s + qtyOf(p) * prodSets(p), 0);
  /* By space, not portions: a 1 L pot fills a whole bag. */
  const cartCoolerBags = () =>
    Math.max(1, Math.ceil(cartSingles() / COOLER_HOLDS) + (cartQty() - cartSingles()));

  /* ---- Collection: weekdays only, LEAD_DAYS notice, location depends on slot ----
     Mobile date/time pickers ignore min/max, so we validate on change too. */
  const SLOTS = {
    daytime: {
      /* 1:30pm and 6:20pm from 1 January 2027; 9am, 1:30pm and 6pm before. */
      label: "Daytime", times: ["13:30", "18:20"], times2026: ["09:00", "13:30", "18:00"], human: "1:30pm or 6:20pm",
      where: "St Stephen’s Green, D2",
    },
    evening: {
      /* 8pm and 10pm from 1 January 2027; 9pm and 10pm before. */
      label: "Evening", times: ["20:00", "22:00"], times2026: ["21:00", "22:00"], human: "8pm or 10pm",
      where: "Clongriffin, D13",
    },
  };

  const dateInput = document.getElementById("date"); // hidden input holding the chosen ISO date
  const dateList = document.getElementById("dateList"); // card list container
  const cartNote = document.getElementById("cartNote");
  const timeToggle = document.getElementById("timeToggle");
  const dateError = document.getElementById("dateError");
  const timeError = document.getElementById("timeError");
  const soldOutNotice = document.getElementById("soldOutNotice");
  const submitBtn = orderForm.querySelector('button[type="submit"]');
  const slotInputs = Array.from(document.querySelectorAll('input[name="slot"]'));
  const firstNameInput = document.getElementById("firstName");
  const phoneInput = document.getElementById("phone");
  const phoneCC = document.getElementById("phoneCC");

  /* Local-time yyyy-mm-dd (toISOString would shift us to UTC) */
  const localISO = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const isWeekend = (d) => d.getDay() === 0 || d.getDay() === 6;

  /* Weekdays we never collect on — shown as "Sold out" in the picker.
     Day numbers: 0=Sun, 1=Mon … 6=Sat. Currently: Mondays off. */
  const CLOSED_WEEKDAYS = new Set([1]);
  const isClosedDay = (d) => CLOSED_WEEKDAYS.has(d.getDay());

  /* Earliest = LEAD_DAYS after today's Dublin date, rolled forward past the
     weekend. Replaced by the server's own figure once the capacity data loads. */
  const rollPastWeekend = (iso) => {
    const d = new Date(iso + "T00:00:00");
    while (isWeekend(d)) d.setDate(d.getDate() + 1);
    return localISO(d);
  };
  const earliest = new Date(dublinTodayISO() + "T00:00:00");
  earliest.setDate(earliest.getDate() + LEAD_DAYS);
  let earliestISO = rollPastWeekend(localISO(earliest));

  /* No fixed booking window — the picker simply shows the next DATE_CARDS
     available dates, however far out they fall. This is only a safety cap so
     the search always terminates (e.g. if almost everything is booked). */
  const HORIZON_DAYS = 120;
  const latest = new Date();
  latest.setHours(0, 0, 0, 0);
  latest.setDate(latest.getDate() + HORIZON_DAYS);
  const latestISO = localISO(latest);

  /* ---- Sold-out dates (holidays / already full) ----
     Loaded from sold-out-dates.txt so they can be edited on GitHub without a deploy. */
  const soldOutDates = new Set();
  const soldOutRanges = [];
  const isSoldOut = (iso) =>
    soldOutDates.has(iso) || soldOutRanges.some(([a, b]) => iso >= a && iso <= b);

  /* Pots still available per day, from the Worker. `dailyCap` is the per-day
     limit; `capLeft[iso]` holds the remaining pots for any day with orders
     (untouched days default to the full cap). */
  let dailyCap = null;
  const capLeft = {};
  /* Show "Only N left" once a day drops below this many pots. */
  const LOW_STOCK_AT = 5;
  /* How many available dates to surface at once — capped to one week (Tue–Fri),
     so bookings don't open two weeks ahead while next week is still wide open.
     Only spills into the following week if next week is partly sold out. */
  const DATE_CARDS = 4;
  const potsLeft = (iso) => {
    if (dailyCap == null) return null; // capacity unknown → don't restrict
    return capLeft[iso] != null ? capLeft[iso] : dailyCap;
  };
  /* Office (daytime, St Stephen's Green — fridge orders too) room per day, from
     the Worker. A limit inside the day's: e.g. 10 office + 10 evening. */
  let officeCap = null;
  const officeLeftMap = {};
  /* Collection slots closed on particular days (by time label, e.g. "6pm"). */
  const closedSlots = {};
  const isSlotClosed = (iso, label) => !!iso && (closedSlots[iso] || []).indexOf(label) !== -1;
  /* Days when the daytime times are handed over in Clongriffin instead of
     St Stephen's Green (and nothing goes to the fridge there). */
  const homeDays = new Set();
  const isHomeDay = (iso) => !!iso && homeDays.has(iso);
  const officeLeft = (iso) => {
    if (isHomeDay(iso)) return 0;
    if (officeCap == null) return null;
    return officeLeftMap[iso] != null ? officeLeftMap[iso] : officeCap;
  };
  /* Does this order go to the Office? (daytime chosen.) */
  const usesOffice = () =>
    ((slotInputs.find((r) => r.checked) || {}).value || "daytime") === "daytime";
  /* Room on a day for this order: the day's room, and for Office pickups the
     office room too — whichever is smaller. */
  const roomOn = (iso, office) => {
    const day = potsLeft(iso);
    const off = office ? officeLeft(iso) : null;
    if (day == null) return off;
    if (off == null) return day;
    return Math.min(day, off);
  };

  /* How many portions this order can still add: the smaller of our per-order
     cap and whatever's left on the chosen day (for its pick-up point). With no
     day picked yet (or no capacity data), only the per-order cap applies. */
  const selectedISO = () => (dateInput && dateInput.value) || "";
  /* Flavours come first: the order is only capped by the per-order max. The
     date picker then greys the days that can't fit it (and drops a chosen day
     that no longer fits), instead of the day blocking the + buttons. */
  function orderLimit() {
    return { limit: MAX_ORDER, reason: "max" };
  }
  /* Trim the cart (in PE) so it never exceeds `limit` (used when the day changes
     to one with less room). Reduces from the last flavour upward; each large pot
     removed frees three PE. */
  function clampCart() {
    let over = cartUnits() - orderLimit().limit;
    if (over <= 0) return false;
    for (let i = products.length - 1; i >= 0 && over > 0; i--) {
      const p = products[i];
      const v = qtyOf(p);
      if (!v) continue;
      const per = prodPortions(p);
      const cut = Math.min(v, Math.ceil(over / per));
      p.input.value = v - cut;
      over -= cut * per;
    }
    return true;
  }

  async function loadSoldOutDates() {
    try {
      const res = await fetch("sold-out-dates.txt?t=" + Date.now(), { cache: "no-store" });
      if (!res.ok) return;
      const text = await res.text();
      /* No clear() here: this runs alongside loadFullDates, which adds the
         full days to the same set — clearing could wipe them if it lands first. */
      /* File uses DD-MM-YYYY; convert to YYYY-MM-DD internally for comparison */
      const toISO = (dmy) => {
        const [d, m, y] = dmy.split("-");
        return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
      };
      const D = "\\d{1,2}-\\d{1,2}-\\d{4}";
      const rangeRe = new RegExp(`^(${D})\\s*\\.\\.\\s*(${D})$`);
      const singleRe = new RegExp(`^(${D})$`);
      text.split(/\r?\n/).forEach((raw) => {
        const line = raw.trim();
        if (!line || line.startsWith("#")) return;
        const range = line.match(rangeRe);
        const single = line.match(singleRe);
        if (range) soldOutRanges.push([toISO(range[1]), toISO(range[2])].sort());
        else if (single) soldOutDates.add(toISO(single[1]));
        /* anything else (a typo) is ignored so the picker never breaks */
      });
    } catch (e) {
      /* fail open — if the list can't load, keep every date available */
    }
  }

  /* Days already at capacity (20 pots), from the Worker's counter.
     Returned as YYYY-MM-DD, so they drop straight into the same set
     and render as "Sold out" exactly like the manual list. */
  async function loadFullDates() {
    if (!CHECKOUT_API) return;
    try {
      const res = await fetch(CHECKOUT_API + "/full-dates", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      (data.full || []).forEach((iso) => soldOutDates.add(iso));
      if (typeof data.cap === "number") dailyCap = data.cap;
      if (data.left) Object.assign(capLeft, data.left);
      if (/^\d{4}-\d{2}-\d{2}$/.test(data.earliest || "")) earliestISO = rollPastWeekend(data.earliest);
      if (typeof data.officeCap === "number") officeCap = data.officeCap;
      if (data.officeLeft) Object.assign(officeLeftMap, data.officeLeft);
      if (data.closedSlots) Object.assign(closedSlots, data.closedSlots);
      (data.homeDays || []).forEach((iso) => homeDays.add(iso));
    } catch (e) {
      /* fail open */
    }
  }

  const currentSlot = () =>
    SLOTS[(slotInputs.find((r) => r.checked) || {}).value] || SLOTS.daytime;

  const showError = (el, msg) => {
    if (!el) return;
    el.hidden = !msg;
    el.textContent = msg || "";
  };

  /* `reveal` = show a "please choose a date" error when nothing is picked.
     We validate manually because the date now lives in a hidden input. */
  function validateDate(reveal) {
    if (!dateInput) return true;
    const v = dateInput.value;
    let msg = "";
    if (v) {
      if (v < earliestISO) {
        msg = `That’s too soon — the earliest we can do is ${prettyDate(earliestISO)}.`;
      } else if (isWeekend(new Date(v + "T00:00:00"))) {
        msg = "We only do collections Tuesday to Friday.";
      } else if (isSoldOut(v) || isClosedDay(new Date(v + "T00:00:00"))) {
        msg = "That date is sold out — please pick another.";
      }
    } else if (reveal) {
      msg = "Please choose a date.";
    }
    showError(dateError, msg);
    return !!v && !msg;
  }

  /* ---- Times: only the specific slots we offer ---- */
  const toMinutes = (hhmm) => {
    const [h, m] = hhmm.split(":").map(Number);
    return h * 60 + m;
  };
  const toLabel = (mins) => {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    const h12 = h % 12 === 0 ? 12 : h % 12;
    const ampm = h < 12 ? "am" : "pm";
    return m === 0 ? `${h12}${ampm}` : `${h12}:${String(m).padStart(2, "0")}${ampm}`;
  };
  const slotTimes = (slot, iso) =>
    ((iso && iso < "2027-01-01" && slot.times2026) || slot.times || []).map((v) => ({ value: v, label: toLabel(toMinutes(v)) }));
  /* The times a pick-up point offers on a day: on a home day Clongriffin takes
     the daytime times as well and St Stephen's Green has none. */
  const slotTimesOn = (slot, iso) =>
    !isHomeDay(iso)
      ? slotTimes(slot, iso)
      : slot === SLOTS.evening
      ? slotTimes(SLOTS.daytime, iso).concat(slotTimes(SLOTS.evening, iso))
      : [];

  const selectedTime = () => {
    const r = orderForm.querySelector('input[name="time"]:checked');
    return r ? r.value : "";
  };
  const selectedTimeLabel = () => {
    const r = orderForm.querySelector('input[name="time"]:checked');
    return r ? r.dataset.label : "";
  };

  /* Show the next DATE_CARDS available dates, grouped by week. We always show
     the current week, then future weeks that have a bookable day, until we've
     surfaced DATE_CARDS available dates (completing the last shown week). Every
     shown week renders Tue–Fri; days that are past, sold out, or too small for
     the current cart are greyed. A week with nothing bookable shows a single
     "Sold out" card — this includes an upcoming week that's closed/sold out
     (e.g. the Sunday auto-close); only entirely-past weeks are skipped. */
  function fillDates() {
    if (!dateInput || !dateList) return;
    const keep = dateInput.value;
    const need = cartUnits(); // portion-equivalents the cart needs to fit

    const mondayOf = (d) => {
      const x = new Date(d);
      x.setHours(0, 0, 0, 0);
      x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
      return x;
    };
    const weekLabel = (o) =>
      o <= 0 ? "This week" : o === 1 ? "Next week" : `In ${o} weeks`;

    /* State of one Tue–Fri collection day. */
    const dayState = (d) => {
      const iso = localISO(d);
      const past = iso < earliestISO;
      const manual = isSoldOut(iso) || isClosedDay(d);
      /* Evening is always a choice, so a day stays open while the day itself
         has room (the Office option greys out instead). */
      const left = past || manual ? null : roomOn(iso, false);
      const full = left != null && left <= 0;
      const tooSmall = left != null && left > 0 && need > 0 && need > left;
      let state = "open";
      if (past) state = "past";
      else if (manual || full) state = "soldout";
      else if (tooSmall) state = "tight";
      return {
        iso,
        wd: d.toLocaleDateString("en-IE", { weekday: "short" }),
        num: d.getDate(),
        mon: d.toLocaleDateString("en-IE", { month: "short" }),
        left,
        state,
      };
    };

    const chip = (day) => {
      const open = day.state === "open";
      const selected = open && day.iso === keep;
      let cls = "daychip",
        label = "Available";
      if (open) {
        if (day.left != null && day.left < LOW_STOCK_AT) {
          label = `${day.left} left`;
          cls += day.left <= 2 ? " crit" : " low";
        }
      } else if (day.state === "tight") {
        cls += " off";
        label = `${day.left} left`;
      } else {
        cls += " off";
        label = "Sold out"; // full, closed, or in the past
      }
      if (selected) cls += " sel";
      const tag = open ? "button" : "span";
      const attrs = open
        ? `type="button" data-iso="${day.iso}" role="radio" aria-checked="${selected ? "true" : "false"}"`
        : `aria-hidden="true" data-day="${day.iso}"`;
      return `<${tag} class="${cls}" data-state="${day.state}" ${attrs}><span class="wd">${day.wd}</span><span class="num">${day.num}<small>${day.mon}</small></span><span class="st">${label}</span></${tag}>`;
    };

    const today0 = new Date();
    today0.setHours(0, 0, 0, 0);
    const curWeek = mondayOf(today0);
    const openIsos = [];
    let stockCount = 0,
      anyTight = false,
      html = "";

    for (let w = new Date(curWeek); localISO(w) <= latestISO; w.setDate(w.getDate() + 7)) {
      const offset = Math.round((w - curWeek) / (7 * 86400000));
      const days = [1, 2, 3, 4].map((i) => {
        const d = new Date(w);
        d.setDate(d.getDate() + i); // Tue..Fri
        return dayState(d);
      });
      /* "Stock" = a day with at least one pot free — bookable, or too small for
         the current cart but not sold out. We surface the next DATE_CARDS dates
         with any stock, then grey the ones the cart can't fit. */
      const weekStock = days.filter((x) => x.state === "open" || x.state === "tight").length;
      /* A week with nothing bookable: skip it if it's entirely in the past, but
         DO show an upcoming week that's fully sold out / closed as a single
         "Sold out" card (so customers can see next week is shut). Stop once
         we've already surfaced enough available dates. */
      if (weekStock === 0) {
        const allPast = days.every((x) => x.state === "past");
        if (allPast || stockCount >= DATE_CARDS) {
          if (stockCount >= DATE_CARDS) break;
          continue;
        }
      }
      /* A day is "dead" (unbookable) when it's sold out or in the past. Drop a
         whole row (Tue–Wed or Thu–Fri) when both its days are dead, and collapse
         a fully-dead week to a single "Sold out" card. We render row by row and
         stop after a complete pair once we've surfaced enough stock dates — so
         the list lands on up to one week of tidy two-per-row dates, never a lone card. */
      const dead = (x) => x.state === "soldout" || x.state === "past";
      let content = "",
        capped = false;
      if (days.every(dead)) {
        content = `<div class="week-empty">Sold out</div>`;
      } else {
        const rows = [[days[0], days[1]], [days[2], days[3]]].filter(
          (r) => !(dead(r[0]) && dead(r[1]))
        );
        const parts = [];
        for (const r of rows) {
          parts.push(chip(r[0]) + chip(r[1]));
          for (const x of r) {
            if (x.state === "open") openIsos.push(x.iso);
            if (x.state === "tight") anyTight = true;
            if (x.state === "open" || x.state === "tight") stockCount++;
          }
          if (stockCount >= DATE_CARDS - 1) {
            capped = true;
            break;
          }
        }
        content = parts.join("");
      }
      html += `<div class="week">
          <div class="week-head"><span class="week-title">${weekLabel(offset)}</span></div>
          <div class="week-days">${content}</div>
        </div>`;
      if (capped) break;
    }

    dateList.innerHTML = html;
    /* Sold-out (or past) days before the first one with room aren't shown. */
    for (const c of dateList.querySelectorAll(".daychip")) {
      if (c.dataset.state === "open" || c.dataset.state === "tight") break;
      c.classList.add("lead-out");
    }

    /* Drop the selection if the chosen day is no longer bookable. */
    if (openIsos.indexOf(keep) === -1) dateInput.value = "";

    if (cartNote) {
      const show = need > 0 && anyTight;
      cartNote.hidden = !show;
      if (show)
        cartNote.innerHTML = `Some days can’t fit your order — they’re greyed out. Pick another day, or trim the order.`;
    }

    if (soldOutNotice) soldOutNotice.hidden = openIsos.length > 0;
    updateSubmitState();
  }

  function fillTimes() {
    if (!timeToggle) return;
    const keep = selectedTime();
    const iso = selectedISO();
    /* Times closed for the chosen day are shown but can't be picked. */
    const times = slotTimesOn(currentSlot(), iso).map((t) => Object.assign(t, { shut: isSlotClosed(iso, t.label) }));
    const openTimes = times.filter((t) => !t.shut);
    /* If there's only one time, pre-select it so there's nothing to tap */
    const preselect = openTimes.length === 1 ? openTimes[0].value : openTimes.some((t) => t.value === keep) ? keep : "";
    timeToggle.innerHTML = times
      .map((t) => {
        const on = !t.shut && t.value === preselect;
        return `<label class="time-opt${on ? " on" : ""}${t.shut ? " time-opt--off" : ""}">
            <input type="radio" name="time" value="${t.value}" data-label="${t.label}"${on ? " checked" : ""}${t.shut ? " disabled" : ""} />
            <span>${t.label}</span>
          </label>`;
      })
      .join("");
  }

  function validateTime(reveal) {
    const has = !!selectedTime();
    showError(timeError, has || !reveal ? "" : "Please choose a time.");
    return has;
  }

  /* First name + a plausible phone for the person collecting. The number is a
     country-code dropdown + the local number; we store them combined, e.g.
     "+353 85 123 4567". Validity checks the local part (≥7 digits). */
  const contactName = () => (firstNameInput ? firstNameInput.value.trim() : "");
  const contactDial = () => (phoneCC ? phoneCC.value : "");
  const contactLocal = () => (phoneInput ? phoneInput.value.trim() : "");
  const contactPhone = () => {
    const local = contactLocal();
    return local ? (contactDial() ? contactDial() + " " : "") + local : "";
  };
  const contactOk = () =>
    contactName().length > 0 && contactLocal().replace(/\D/g, "").length >= 7;

  /* ---- Order journey: anonymous step counts ----
     So we can see where people stop, the form tells the Worker "someone got
     this far": opened, added a tiramisu, picked a day, picked a time, filled
     in name + number, pressed pay. Each is sent once per page view and is only
     added to a daily total: no cookie, no id, nothing about the order or the
     person. Switched on after the saved state is restored (see below), and
     left off on a page brought back after a Stripe "back". */
  function jSource() {
    try {
      const named = (v) =>
        /instagram|^ig$/.test(v) ? "instagram" : /tiktok/.test(v) ? "tiktok" : /facebook|^fb$|messenger/.test(v) ? "facebook" : /google/.test(v) ? "google" : "";
      const utm = (new URLSearchParams(location.search).get("utm_source") || "").toLowerCase();
      if (utm) return named(utm) || "other";
      const ua = navigator.userAgent || "";
      if (/Instagram/i.test(ua)) return "instagram";
      if (/TikTok|musical_ly|Bytedance/i.test(ua)) return "tiktok";
      if (/FBAN|FBAV|FB_IAB/.test(ua)) return "facebook";
      if (!document.referrer) return "direct";
      const r = new URL(document.referrer);
      const bare = (h) => h.replace(/^www\./, "");
      if (bare(r.host) === bare(location.host)) {
        const pg = r.pathname.replace(/\.html$/, "").replace(/\/+$/, "");
        if (pg === "" || pg === "/index") return "home";
        if (/^\/(classic|pistachio|biscoff|nutella|kitkat|oreo|ingredients)$/.test(pg) || pg.indexOf("/i/") === 0) return "flavour";
        if (pg.indexOf("/free-tiramisu") === 0) return "card";
        return "site";
      }
      return named(r.host) || "other";
    } catch (e) {
      return "other";
    }
  }
  /* One of our own devices (see count.js): nothing from it is counted. */
  function jOff() {
    try {
      return localStorage.getItem("tl_nocount") === "1";
    } catch (e) {
      return false;
    }
  }
  function jSend(o) {
    if (!CHECKOUT_API || jOff()) return;
    try {
      const body = JSON.stringify(o);
      if (navigator.sendBeacon && navigator.sendBeacon(CHECKOUT_API + "/j", body)) return;
      fetch(CHECKOUT_API + "/j", { method: "POST", body, keepalive: true, mode: "no-cors" }).catch(() => {});
    } catch (e) {
      /* counting must never get in the way of an order */
    }
  }
  function jStep(step) {
    const seen = jStep.seen;
    if (!seen || seen[step]) return;
    seen[step] = 1;
    jSend(step === "open" ? { s: step, src: jSource() } : { s: step });
  }
  /* A tap on a greyed day: which day, and whether it was sold out or just too
     small for this order. */
  function jBlockedDay(iso, why) {
    const seen = jStep.seen;
    if (!seen || !iso || seen["x" + iso]) return;
    seen["x" + iso] = 1;
    jSend({ s: "x", d: iso, w: why === "tight" ? "tight" : "full" });
  }

  /* Enable the submit button only once the order is actually placeable:
     at least one pot, a collection date, a time, and who's collecting. */
  function updateSubmitState() {
    if (!submitBtn) return;
    const timeOk = !!selectedTime();
    const pots = cartQty() > 0;
    const day = !!selectedISO();
    const who = contactOk();
    submitBtn.disabled = !(pots && day && timeOk && who);
    if (pots) jStep("add");
    if (pots && day) jStep("day");
    if (pots && day && timeOk) jStep("time");
    if (pots && day && timeOk && who) jStep("who");
  }

  function syncSlot() {
    slotInputs.forEach((r) => {
      const card = r.closest(".slot");
      if (card) card.classList.toggle("slot--on", r.checked);
    });
    fillTimes();
    validateTime();
    updateSubmitState();
  }

  /* ---- Office limit ----
     On the chosen day, grey out the Office (daytime) option when it can't fit
     this order (or is already full), and move the order to evening if it was on
     daytime. */
  const officeNotice = document.getElementById("officeNotice");
  function syncOffice() {
    const day = slotInputs.find((r) => r.value === "daytime");
    const eve = slotInputs.find((r) => r.value === "evening");
    if (!day || !eve) {
      if (officeNotice) officeNotice.hidden = true;
      const card = day && day.closest(".slot");
      if (card) card.classList.remove("slot--full");
      return;
    }
    const iso = selectedISO();
    const off = iso ? officeLeft(iso) : null;
    const full = off != null && off < Math.max(1, cartUnits());
    /* A pick-up point is unavailable when every one of its times is closed that day. */
    const home = isHomeDay(iso);
    const allShut = (slot) => !!iso && slotTimesOn(slot, iso).every((t) => isSlotClosed(iso, t.label));
    const dayShut = allShut(SLOTS.daytime);
    const eveShut = allShut(SLOTS.evening);
    const dayOff = home || ((full || dayShut) && !eveShut);
    const eveOff = eveShut && !dayShut;
    day.disabled = dayOff;
    eve.disabled = eveOff;
    const card = day.closest(".slot");
    if (card) card.classList.toggle("slot--full", dayOff);
    const eveCard = eve.closest(".slot");
    if (eveCard) eveCard.classList.toggle("slot--full", eveOff);
    if (dayOff && day.checked) {
      eve.checked = true;
      syncSlot();
    } else if (eveOff && eve.checked) {
      day.checked = true;
      syncSlot();
    } else {
      fillTimes(); // the chosen day may have closed times
      validateTime();
      updateSubmitState();
    }
    if (officeNotice) {
      /* Closed slots just grey out quietly; only the Office limit gets a note. */
      officeNotice.hidden = !(full && !dayShut && !eveShut);
      if (!officeNotice.hidden)
        officeNotice.textContent =
          off > 0
            ? `📍 St Stephen’s Green pick-ups only have room for ${off} more portion${
                off === 1 ? "" : "s"
              } on ${prettyDate(iso)} — evening collection in Clongriffin is still available.`
            : `📍 St Stephen’s Green pick-ups are full on ${prettyDate(iso)} — evening collection in Clongriffin is still available.`;
    }
  }

  /* ---- Keep the selection across a Stripe round-trip ----
     We hand off to Stripe with a full-page navigation, so hitting "back"
     reloads this page fresh and would otherwise wipe the order. Stash the
     choice in sessionStorage just before redirecting and pull it back on load.
     sessionStorage is per-tab and clears when the tab closes, so it never
     leaks a stale order into a brand-new visit. */
  const ORDER_STATE_KEY = "tl_order_v1";
  function saveState() {
    try {
      const qty = {};
      const sizes = {};
      products.forEach((p) => {
        const v = parseInt(p.input.value, 10) || 0;
        if (v) qty[p.name] = v;
        if (prodLarge(p)) sizes[p.name] = "large";
      });
      sessionStorage.setItem(
        ORDER_STATE_KEY,
        JSON.stringify({
          qty,
          sizes,
          slot: (slotInputs.find((r) => r.checked) || {}).value || "",
          date: dateInput ? dateInput.value : "",
          time: selectedTime(),
          name: contactName(),
          cc: contactDial(),
          phone: contactLocal(),
          cutlery: !!(cutleryBox && cutleryBox.checked),
          giftBox: !!(giftBoxBox && giftBoxBox.checked),
          coolerBag: !!(coolerBox && coolerBox.checked),
          news: !!(newsBox && newsBox.checked),
        })
      );
    } catch (e) {
      /* storage disabled (private mode / quota) — just skip persistence */
    }
  }
  function restoreState() {
    let s;
    try {
      s = JSON.parse(sessionStorage.getItem(ORDER_STATE_KEY) || "null");
    } catch (e) {
      return null;
    }
    if (!s) return null;
    if (s.sizes) products.forEach((p) => { if (s.sizes[p.name]) applySize(p, s.sizes[p.name]); });
    if (s.qty) products.forEach((p) => { if (s.qty[p.name]) p.input.value = s.qty[p.name]; });
    if (s.slot) {
      const r = slotInputs.find((x) => x.value === s.slot);
      if (r) r.checked = true;
    }
    if (s.date && dateInput) dateInput.value = s.date;
    if (s.cutlery && cutleryBox) cutleryBox.checked = true;
    if (s.giftBox && giftBoxBox) giftBoxBox.checked = true;
    if (s.coolerBag && coolerBox) coolerBox.checked = true;
    if (s.news && newsBox) newsBox.checked = true;
    if (s.name && firstNameInput) firstNameInput.value = s.name;
    if (s.cc && phoneCC) phoneCC.value = s.cc;
    if (s.phone && phoneInput) phoneInput.value = s.phone;
    return s;
  }

  /* ---- Remember the collector across visits (returning customers) ----
     Unlike the sessionStorage order above (one Stripe round-trip), this uses
     localStorage so it survives closing the tab — a repeat customer doesn't
     retype their name + number. Front-end only for now; it stays on their own
     device and is written only when they actually place an order. */
  const CONTACT_KEY = "tl_contact_v1";
  function saveContact() {
    try {
      localStorage.setItem(
        CONTACT_KEY,
        JSON.stringify({ name: contactName(), cc: contactDial(), phone: contactLocal() })
      );
    } catch (e) {
      /* storage disabled — skip */
    }
  }
  function loadContact() {
    let c;
    try {
      c = JSON.parse(localStorage.getItem(CONTACT_KEY) || "null");
    } catch (e) {
      return;
    }
    if (!c) return;
    /* Only fill fields that are still empty, so a Stripe-return restore wins. */
    if (firstNameInput && !firstNameInput.value && c.name) firstNameInput.value = c.name;
    if (phoneInput && !phoneInput.value && c.phone) {
      phoneInput.value = c.phone;
      if (phoneCC && c.cc) phoneCC.value = c.cc;
    }
  }

  /* Lab Notes (the monthly email): one small tick line. Hidden on a device
     that already ticked it — the thank-you page sets the flag once the order
     is paid, and clears it if they have since unsubscribed. */
  const NEWS_KEY = "tl_news_v1";
  const newsOpt = document.getElementById("newsOpt");
  const newsBox = document.getElementById("news");
  try {
    if (newsOpt && localStorage.getItem(NEWS_KEY) === "1") newsOpt.hidden = true;
  } catch (e) {
    /* storage disabled — the line just stays */
  }

  /* Bring back any order saved just before a Stripe redirect. Must run before
     the first paint so slot/date/qty are already in place. The time radios are
     rendered by fillTimes (below), so we re-check the saved time afterwards. */
  const restored = restoreState();
  loadContact(); // prefill name/phone for returning customers (empties only)
  if (!restored) {
    jStep.seen = {};
    jStep("open");
  }

  if (dateInput && dateList) {
    fillDates();
    dateList.addEventListener("click", (e) => {
      const card = e.target.closest(".daychip");
      if (card && card.dataset.day) jBlockedDay(card.dataset.day, card.dataset.state);
      if (!card || card.disabled || !card.dataset.iso) return;
      dateInput.value = card.dataset.iso;
      validateDate(true);
      syncOffice(); // if the Office can't fit it that day, switch to evening
      recalc(); // re-renders the cards (selection) + summary
    });
  }
  if (timeToggle) {
    timeToggle.addEventListener("change", () => {
      timeToggle.querySelectorAll(".time-opt").forEach((l) =>
        l.classList.toggle("on", l.querySelector("input").checked)
      );
      validateTime();
      updateSubmitState();
    });
  }
  /* The pick-up point changes how much fits (Office has its own limit), so
     re-total after switching. */
  slotInputs.forEach((r) =>
    r.addEventListener("change", () => {
      syncSlot();
      recalc();
    })
  );
  syncSlot();

  /* Name/phone: no inline error — just keep the submit button state live. */
  [firstNameInput, phoneInput].forEach((el) => {
    if (el) el.addEventListener("input", updateSubmitState);
  });
  if (phoneCC) phoneCC.addEventListener("change", updateSubmitState);
  if (cutleryBox) cutleryBox.addEventListener("change", recalc);
  if (coolerBox) coolerBox.addEventListener("change", recalc);
  if (giftBoxBox) giftBoxBox.addEventListener("change", recalc);

  /* Re-check the saved time now that syncSlot/fillTimes has rendered the
     radios for the restored slot. */
  if (restored && restored.time && timeToggle) {
    timeToggle.querySelectorAll(".time-opt").forEach((l) => {
      const inp = l.querySelector("input");
      const on = inp.value === restored.time;
      inp.checked = on;
      l.classList.toggle("on", on);
    });
  }

  /* Pull in the sold-out dates + any full days, then rebuild the picker.
     A restored date can't be validated until this data is in, and the first
     (data-less) fillDates may have dropped it — so re-apply it here and let
     recalc validate it against real capacity (clearing it only if it's now
     genuinely sold out). */
  Promise.all([loadSoldOutDates(), loadFullDates()]).then(() => {
    if (restored && restored.date && dateInput && !dateInput.value) {
      dateInput.value = restored.date;
    }
    recalc();
    /* A restored time that only exists on a home day can be ticked now. */
    if (restored && restored.time && timeToggle && !selectedTime()) {
      const inp = Array.from(timeToggle.querySelectorAll("input")).find((x) => x.value === restored.time && !x.disabled);
      if (inp) {
        inp.checked = true;
        inp.dispatchEvent(new Event("change", { bubbles: true }));
      }
    }
  });

  /* In Stripe mode, relabel the primary action + hide the WhatsApp note */
  if (CHECKOUT_API) {
    if (submitBtn) submitBtn.textContent = "Continue to payment";
    const note = document.getElementById("submitNote");
    if (note) note.hidden = true;
    const slotHint = document.querySelector(".slot-options + .hint");
    if (slotHint) slotHint.textContent = "";
    recalc();
    updateSubmitState();
  }

  /* For the page layout script: is this time closed on that day? */
  orderForm.slotClosed = (iso, label, slot) => isSlotClosed(iso, label) || (slot === "daytime" && isHomeDay(iso));
  /* A place's own times on a day, for the preview in the card that isn't chosen. */
  orderForm.slotLabels = (slot, iso) => (SLOTS[slot] ? slotTimes(SLOTS[slot], iso).map((t) => t.label) : []);

  orderForm.validateCollection = () => {
    const okDate = validateDate(true);
    const okTime = validateTime(true);
    return okDate && okTime && contactOk();
  };

  /* Quantity steppers. Room is measured in PE, so one more of a flavour is only
     addable when its portions (1 for a single, 4 for a 1 L) fit what's left. */
  document.querySelectorAll("[data-qty]").forEach((qty) => {
    const input = qty.querySelector("input");
    const prod = products.find((pr) => pr.input === input);
    const maxAddable = () => {
      const roomPE = orderLimit().limit - cartUnits(input);
      return Math.max(0, Math.floor(roomPE / (prod ? prodPortions(prod) : 1)));
    };
    qty.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", () => {
        const step = parseInt(btn.dataset.step, 10);
        const cur = parseInt(input.value, 10) || 0;
        const next = Math.max(0, Math.min(maxAddable(), cur + step));
        /* Only flag a hit when they actually tried to add and couldn't. */
        blockedAdd = step > 0 && next === cur;
        input.value = next;
        recalc();
      });
    });
    input.addEventListener("input", () => {
      let v = parseInt(input.value, 10);
      if (isNaN(v) || v < 0) v = 0;
      const cap = maxAddable();
      if (v > cap) v = cap;
      input.value = v;
      recalc();
    });
  });

  /* Per-flavour size toggle: 230 ml single ⇄ 1 L (serves 5). Switching updates
     the shown price + descriptor and re-totals; a switch to 1 L may overflow the
     day/order limit, so clamp afterwards. */
  products.forEach((p) => {
    const seg = p.el.querySelector(".size-seg");
    if (!seg) return;
    seg.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", () => {
        applySize(p, btn.dataset.size);
        clampCart();
        recalc();
      });
    });
  });

  function currentItems() {
    return products
      .map((p) => {
        const qty = qtyOf(p);
        return {
          id: prodId(p),
          name: prodName(p),
          large: prodLarge(p),
          qty,
          line: qty * prodPrice(p),
        };
      })
      .filter((i) => i.qty > 0);
  }

  /* Recalculate the summary panel */
  function recalc() {
    syncOffice(); // may move the order to evening if the Office can't fit it
    const items = currentItems();
    summaryLines.innerHTML = "";

    if (items.length === 0) {
      const li = document.createElement("li");
      li.className = "empty";
      li.textContent = "Nothing added yet — pick a tiramisu to start.";
      summaryLines.appendChild(li);
    } else {
      items.forEach((i) => {
        const li = document.createElement("li");
        const left = document.createElement("span");
        left.textContent = `${i.qty} × ${i.name}`;
        const right = document.createElement("span");
        right.textContent = money(i.line);
        li.append(left, right);
        summaryLines.appendChild(li);
      });
    }

    let total = items.reduce((s, i) => s + i.line, 0);
    const usedPE = cartUnits();

    /* ---- Gift box: singles-only whole-order upgrade at 5/6/12 pots ---- */
    const boxElig = giftBoxEligible();
    if (giftBoxOpt) {
      giftBoxOpt.hidden = false;
      giftBoxOpt.classList.toggle("off", !boxElig);
      if (giftBoxBox) giftBoxBox.disabled = !boxElig;
      /* An uncheck when it no longer qualifies (count changed, or a 1 L added). */
      if (!boxElig && giftBoxBox && giftBoxBox.checked) giftBoxBox.checked = false;
      /* Show why it's unavailable only once there are pots but they don't qualify. */
      if (giftBoxLock) {
        giftBoxLock.hidden = boxElig || cartQty() === 0;
        if (!giftBoxLock.hidden) giftBoxLock.textContent = giftBoxLockMsg();
      }
      giftBoxOpt.classList.toggle("on", !!(giftBoxBox && giftBoxBox.checked && boxElig));
    }
    const boxOn = !!(giftBoxBox && giftBoxBox.checked && boxElig);

    /* ---- Cutlery: hidden when a box covers it ---- */
    if (cutleryOpt) {
      cutleryOpt.hidden = boxOn;
      cutleryOpt.classList.toggle("on", !!(cutleryBox && cutleryBox.checked));
    }

    /* Cutlery line — 1 set per single pot, 5 per 1 L (skipped when a box is on). */
    if (cutleryOn()) {
      const sets = cartCutlerySets();
      if (sets > 0) {
        const cutleryLine = sets * CUTLERY_EUR;
        total += cutleryLine;
        const li = document.createElement("li");
        li.className = "cutlery-line";
        const left = document.createElement("span");
        left.innerHTML = `Cutlery <small>disposable spoon + napkin · ${sets} × €0.20</small>`;
        const right = document.createElement("span");
        right.textContent = "+" + money(cutleryLine);
        li.append(left, right);
        summaryLines.appendChild(li);
      }
    }

    /* Cooler bags: hidden for gift boxes; the label follows the cart
       (7 tiramisu = 2 bags). */
    if (coolerOpt) {
      const bags = cartCoolerBags();
      coolerOpt.hidden = boxOn;
      coolerOpt.classList.toggle("on", !!(coolerBox && coolerBox.checked));
      document.getElementById("coolerName").textContent =
        bags > 1 ? `🧊 ${bags} cooler bags` : "🧊 Cooler bag";
      document.getElementById("coolerHint").textContent = "+" + money(bags * COOLER_EUR);
      if (coolerOn() && cartUnits() > 0) {
        const coolerLine = bags * COOLER_EUR;
        total += coolerLine;
        const li = document.createElement("li");
        li.className = "cutlery-line";
        const left = document.createElement("span");
        left.innerHTML = `Cooler bag <small>${bags} × €2.50</small>`;
        const right = document.createElement("span");
        right.textContent = "+" + money(coolerLine);
        li.append(left, right);
        summaryLines.appendChild(li);
      }
    }

    /* Gift box line — flat €7. */
    if (boxOn) {
      total += GIFT_BOX_EUR;
      const li = document.createElement("li");
      li.className = "giftbox-line";
      const left = document.createElement("span");
      left.innerHTML = `Gift box <small>with cutlery</small>`;
      const right = document.createElement("span");
      right.textContent = "+" + money(GIFT_BOX_EUR);
      li.append(left, right);
      summaryLines.appendChild(li);
    }

    summaryTotal.textContent = money(total);

    /* Cap banner (below the flavours): shown whenever the order has hit the
       limit for what you can still add — the selected day's remaining pots, or
       our per-order max. Cleared as soon as the order drops below it. */
    const { limit, reason } = orderLimit();
    const showCap = cartQty() > 0 && usedPE >= limit;
    const capMsg = !showCap
      ? ""
      : reason === "office"
      ? `That’s all the room left for St Stephen’s Green pick-ups on ${prettyDate(
          selectedISO()
        )} — choose evening collection in Clongriffin for more.`
      : reason === "day"
      ? `That’s all we can fit for ${prettyDate(
          selectedISO()
        )}. Pick another day for more.`
      : `That’s the most we can take per order. For a bigger order, just <a href="https://wa.me/353899525318" target="_blank" rel="noopener">message us on WhatsApp</a>.`;
    if (flavourCap) {
      flavourCap.hidden = !showCap;
      if (showCap) flavourCap.innerHTML = capMsg;
    }

    /* Grey out the steppers at their edges: − when a flavour is at 0, and +
       when one more of THAT flavour won't fit the remaining PE (a 1 L needs 4). */
    const freePE = limit - usedPE;
    products.forEach((p) => {
      const box = p.input.closest("[data-qty]");
      if (!box) return;
      const v = qtyOf(p);
      const minus = box.querySelector('[data-step="-1"]');
      const plus = box.querySelector('[data-step="1"]');
      if (minus) minus.disabled = v <= 0;
      if (plus) plus.disabled = freePE < prodPortions(p);
    });

    /* Keep the date picker in sync: days that can't fit the current cart get
       disabled. */
    fillDates();
    return { items, total };
  }

  /* Format a yyyy-mm-dd date as something readable */
  function prettyDate(value) {
    if (!value) return "—";
    const d = new Date(value + "T00:00:00");
    if (isNaN(d)) return value;
    return d.toLocaleDateString("en-IE", { weekday: "long", day: "numeric", month: "long" });
  }

  /* Compose the WhatsApp order message */
  function buildMessage() {
    const { items, total } = recalc();
    const data = new FormData(orderForm);
    const lines = [];

    lines.push("Hi! I'd like to order for collection:");
    lines.push("");
    items.forEach((i) => lines.push(`• ${i.qty} × ${i.name} — ${money(i.line)}`));
    lines.push("");
    lines.push(`Total: ${money(total)}`);
    lines.push("");
    const timeLabel = selectedTimeLabel() || "—";
    lines.push(`Collection: ${prettyDate(data.get("date"))} at ${timeLabel}`);
    lines.push(`Pick-up: ${currentSlot().where}`);
    return lines.join("\n");
  }

  /* ---- Checkout helpers (Stripe mode) ---- */
  const checkoutError = document.getElementById("checkoutError");
  const setCheckoutError = (msg) => {
    if (!checkoutError) return;
    checkoutError.hidden = !msg;
    checkoutError.textContent = msg || "";
  };
  const savedLabel = submitBtn ? submitBtn.textContent : "";
  const setBusy = (b) => {
    if (!submitBtn) return;
    submitBtn.disabled = b;
    submitBtn.textContent = b ? "Redirecting…" : savedLabel;
  };

  async function startCheckout(items) {
    const data = new FormData(orderForm);
    const payload = {
      items: items.map((i) => ({ id: i.id, qty: i.qty })),
      date: data.get("date"),
      dateLabel: prettyDate(data.get("date")),
      time: selectedTimeLabel(),
      slot: (slotInputs.find((r) => r.checked) || {}).value || "daytime",
      name: contactName(),
      phone: contactPhone(),
      cutlery: cutleryOn(),
      giftBox: giftBoxOn(),
      coolerBag: coolerOn(),
      news: !!(newsBox && newsBox.checked && newsOpt && !newsOpt.hidden),
      src: jOff() ? "" : jSource(),
    };
    jStep("pay");
    setCheckoutError("");
    setBusy(true);
    try {
      const res = await fetch(CHECKOUT_API + "/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.status === 409) {
        let err = {};
        try {
          err = await res.json();
        } catch (e) {}
        setBusy(false);
        setCheckoutError(
          err.error === "office_full"
            ? "Sorry — St Stephen’s Green pick-ups just filled up for that date. Please choose evening collection in Clongriffin or another day."
            : err.error === "too_late"
            ? "Sorry — orders for that date have just closed. Please pick a later day."
            : err.error === "slot_closed"
            ? "Sorry — that collection time isn’t available that day. Please pick another time."
            : "Sorry — that date just sold out. Please pick another."
        );
        loadFullDates().then(recalc);
        return;
      }
      if (!res.ok) throw new Error("checkout failed");
      const { url } = await res.json();
      if (!url) throw new Error("no url");
      saveState(); // so "back" from Stripe restores the order
      window.location = url; // → Stripe hosted checkout
    } catch (err) {
      setBusy(false);
      setCheckoutError(
        "Something went wrong starting checkout. Please try again, or message us on Instagram."
      );
    }
  }

  /* Submit → Stripe checkout if configured, else WhatsApp */
  orderForm.addEventListener("submit", (e) => {
    e.preventDefault();

    const { items } = recalc();
    if (items.length === 0) {
      alert("Please add at least one tiramisu to your order.");
      return;
    }
    if (cartUnits() > MAX_ORDER) {
      alert("That's a big order — for something this size, message us on WhatsApp and we'll sort it.");
      return;
    }
    const okCollection = orderForm.validateCollection ? orderForm.validateCollection() : true;
    if (!orderForm.checkValidity()) {
      orderForm.reportValidity();
      return;
    }
    if (!okCollection) return;

    saveContact(); // remember name/phone for their next visit

    if (CHECKOUT_API) {
      startCheckout(items);
      return;
    }

    /* Fallback: open WhatsApp with the order ready to send */
    const msg = encodeURIComponent(buildMessage());
    window.open(`https://wa.me/${WHATSAPP_NUMBER}?text=${msg}`, "_blank", "noopener");
  });

  /* Initial paint */
  recalc();
}

/* ===========================================================
   Home page: "Earliest available" card — the first Tuesday–Friday from the
   earliest bookable day that isn't full, from the worker's /full-dates.
   =========================================================== */
(function () {
  const card = document.getElementById("nextAvail");
  if (!card || typeof CHECKOUT_API === "undefined" || !CHECKOUT_API) return;
  const out = card.querySelector("[data-next]");
  fetch(CHECKOUT_API + "/full-dates", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d.earliest || "")) return;
      const full = new Set(d.full || []);
      const left = d.left || {};
      const day = new Date(d.earliest + "T12:00:00");
      for (let i = 0; i < 60; i++, day.setDate(day.getDate() + 1)) {
        const wd = day.getDay();
        if (wd < 2 || wd > 5) continue;
        const iso = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
        if (full.has(iso) || (left[iso] != null && left[iso] <= 0)) continue;
        const part = (o) => day.toLocaleDateString("en-IE", o);
        out.textContent = `${part({ weekday: "short" })} ${day.getDate()} ${part({ month: "short" })}`;
        return;
      }
    })
    .catch(() => {});
})();

/* ===========================================================
   Order page layout: one page. On a phone a bottom bar keeps the total in
   reach; its button points at the first thing still missing (a tiramisu, a
   day, a time, your details) and turns into the pay button once the order is
   complete. Reads the form's own state only — all order rules live in the
   block above.
   =========================================================== */
(function () {
  const form = document.getElementById("orderForm");
  if (!form || !form.classList.contains("ol2")) return;
  const qtyInputs = Array.from(form.querySelectorAll(".product input[type=number]"));
  const dateInput = document.getElementById("date");
  const timeToggle = document.getElementById("timeToggle");
  const submitBtn = form.querySelector('button[type="submit"]');
  const barNext = document.getElementById("barNext");
  const barSub = document.getElementById("barSub");
  const barTotal = document.getElementById("barTotal");
  const total = document.getElementById("summaryTotal");
  const sumWhen = document.getElementById("sumWhen");
  const giftOpt = document.getElementById("giftBoxOpt");
  const cutIncl = document.getElementById("cutIncluded");
  const nameInput = document.getElementById("firstName");
  const phoneInput = document.getElementById("phone");
  const section = (n) => form.querySelector(`.ol2-step[data-s="${n}"]`);

  const timeField = timeToggle ? timeToggle.closest(".field") : null;
  const slotCards = Array.from(form.querySelectorAll(".slot-options .slot"));
  /* The time buttons live inside the chosen place's card; the other card
     shows its times as a preview (tapping one picks that place and time). */
  function placeTimes() {
    if (!timeField) return;
    slotCards.forEach((card) => {
      const on = card.querySelector('input[name="slot"]').checked;
      const prev = card.querySelector(".slot-prev");
      if (on && timeField.parentNode !== card.querySelector(".slot-times"))
        card.querySelector(".slot-times").appendChild(timeField);
      if (prev) {
        prev.hidden = on;
        /* The preview follows the chosen day (the times changed on 1 Jan 2027). */
        const labels = form.slotLabels ? form.slotLabels(card.querySelector('input[name="slot"]').value, dateInput.value) : [];
        if (labels.length && labels.join("|") !== Array.from(prev.querySelectorAll("[data-t]"), (t) => t.dataset.t).join("|")) {
          prev.textContent = "";
          labels.forEach((l) => {
            const sp = document.createElement("span");
            sp.dataset.t = l;
            sp.textContent = l;
            prev.appendChild(sp);
          });
        }
        /* Grey the preview times that are closed on the chosen day. */
        prev.querySelectorAll("[data-t]").forEach((t) =>
          t.classList.toggle(
            "off",
            !!(form.slotClosed && form.slotClosed(dateInput.value, t.dataset.t, card.querySelector('input[name="slot"]').value))
          )
        );
      }
    });
  }
  /* Only the times are tappable: a time in the other card switches the place
     to that card and picks the time; the card itself isn't a button. */
  slotCards.forEach((card) =>
    card.addEventListener("click", (e) => {
      const t = e.target.closest(".slot-prev [data-t]");
      if (!t || t.classList.contains("off")) return;
      const radio = card.querySelector('input[name="slot"]');
      if (radio.disabled) return;
      if (!radio.checked) {
        radio.checked = true;
        radio.dispatchEvent(new Event("change", { bubbles: true }));
      }
      placeTimes();
      const inp = timeToggle.querySelector(`input[data-label="${t.dataset.t}"]`);
      if (inp && !inp.disabled) {
        inp.checked = true;
        inp.dispatchEvent(new Event("change", { bubbles: true }));
      }
    })
  );


  const pots = () => qtyInputs.reduce((n, i) => n + (parseInt(i.value, 10) || 0), 0);
  const timeInput = () => form.querySelector('input[name="time"]:checked');
  const slot = () => (form.querySelector('input[name="slot"]:checked') || {}).value || "daytime";
  const contactOk = () =>
    !!(nameInput && nameInput.value.trim()) && !!(phoneInput && phoneInput.value.replace(/\D/g, "").length >= 7);
  const shortDay = (iso) =>
    new Date(iso + "T00:00:00").toLocaleDateString("en-IE", { weekday: "short", day: "numeric", month: "short" });
  const whenText = () => {
    if (!dateInput.value) return "";
    const t = timeInput() ? timeInput().dataset.label : "";
    return shortDay(dateInput.value) + (t ? " · " + t : "");
  };
  const say = (id, msg) => {
    const el = document.getElementById(id);
    if (el) {
      el.hidden = !msg;
      el.textContent = msg || "";
    }
  };
  /* The first thing the order still needs, or "" when it's ready to pay. */
  const missing = () =>
    !pots() ? "pots" : !dateInput.value ? "date" : !timeInput() ? "time" : !contactOk() ? "contact" : "";
  const LABEL = { pots: "Add a tiramisu", date: "Choose a day ↓", time: "Choose a time ↓", contact: "Your details ↓" };

  function sync() {
    placeTimes();
    const n = pots();
    form.querySelectorAll(".product").forEach((p) => {
      p.dataset.count = parseInt(p.querySelector("input[type=number]").value, 10) || 0;
    });
    const w = whenText();
    sumWhen.hidden = !w;
    if (w)
      sumWhen.innerHTML = `<b>${w}</b>${
        timeInput() ? `<span>${slot() === "evening" ? "Clongriffin" : "St Stephen’s Green"}</span>` : ""
      }`;
    cutIncl.hidden = !(giftOpt && !giftOpt.hidden && giftOpt.classList.contains("on"));
    barTotal.textContent = total.textContent;
    barSub.textContent = w || `${n} tiramisu`;
    const m = missing();
    barNext.textContent = m ? LABEL[m] : submitBtn.textContent;
    barNext.disabled = m === "pots" || (!m && submitBtn.disabled);
  }
  const jump = (el) => el && window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 80);
  barNext.addEventListener("click", () => {
    const m = missing();
    if (m === "date" || m === "time") {
      if (m === "date") say("dateError", "Please choose a date.");
      else say("timeError", "Please choose a time.");
      jump(section(2));
    } else if (m === "contact") {
      jump(section(3));
      setTimeout(() => (nameInput.value.trim() ? phoneInput : nameInput).focus({ preventScroll: true }), 400);
    } else if (!m) {
      if (form.requestSubmit) form.requestSubmit(submitBtn);
      else submitBtn.click();
    }
  });
  ["click", "change", "input"].forEach((ev) => form.addEventListener(ev, () => setTimeout(sync, 0)));
  new MutationObserver(sync).observe(total, { childList: true, characterData: true, subtree: true });
  new MutationObserver(sync).observe(submitBtn, { childList: true, attributes: true });
  if (giftOpt) new MutationObserver(sync).observe(giftOpt, { attributes: true });
  sync();
})();

/* ===========================================================
   Thank-you page — reveal the paid order + collection spot
   =========================================================== */
(function () {
  const ty = document.getElementById("thankyou");
  if (!ty) return;

  const showTy = (id) =>
    ["tyLoading", "tyPaid", "tyError"].forEach((x) => {
      const el = document.getElementById(x);
      if (el) el.hidden = x !== id;
    });
  const setText = (id, t) => {
    const el = document.getElementById(id);
    if (el) el.textContent = t;
  };

  const sessionId = new URLSearchParams(location.search).get("session_id");
  if (!CHECKOUT_API || !sessionId) return showTy("tyError");

  fetch(CHECKOUT_API + "/session?id=" + encodeURIComponent(sessionId), {
    cache: "no-store",
  })
    .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
    .then(({ ok, data }) => {
      if (!ok || !data.paid) return showTy("tyError");
      /* Order went through — drop the stashed selection so it won't be
         restored if the order page is reopened in this tab. */
      try { sessionStorage.removeItem("tl_order_v1"); } catch (e) {}
      setText("tyOrderId", data.orderId ? "#" + data.orderId : "—");
      setText("tyItems", data.items || "—");
      const tyCutRow = document.getElementById("tyCutleryRow");
      if (tyCutRow && data.cutlery) tyCutRow.hidden = false;
      const tyBoxRow = document.getElementById("tyGiftBoxRow");
      if (tyBoxRow && data.giftBox) tyBoxRow.hidden = false;
      const tyCoolerRow = document.getElementById("tyCoolerRow");
      if (tyCoolerRow && data.coolerBags) {
        tyCoolerRow.hidden = false;
        setText("tyCooler", `🧊 ${data.coolerBags} cooler bag${data.coolerBags === 1 ? "" : "s"}`);
      }
      /* This order filled a tiramisu card: show the free Classic card. The
         order may not be logged yet when the page loads, so look once more. */
      const showCards = (d) => {
        const el = document.getElementById("tyLoyalty");
        if (!el || !Array.isArray(d.cards) || !d.cards.length) return;
        el.textContent = "⭐ This order completes your tiramisu card. You’ve earned a free Classic.";
        d.cards.forEach((c) => {
          if (!/^https:\/\/(www\.)?thetiramisulab\.ie\/free-tiramisu/.test(String(c.url || ""))) return;
          const a = document.createElement("a");
          a.className = "btn btn-primary ty-card-link";
          a.href = c.url;
          a.textContent = "Your free tiramisu card";
          el.appendChild(document.createElement("br"));
          el.appendChild(a);
        });
        el.hidden = false;
      };
      showCards(data);
      if (!data.saved)
        setTimeout(() => {
          fetch(CHECKOUT_API + "/session?id=" + encodeURIComponent(sessionId), { cache: "no-store" })
            .then((r) => r.json())
            .then((d) => {
              if (!d || !d.paid) return;
              if (d.orderId) setText("tyOrderId", "#" + d.orderId);
              showCards(d);
            })
            .catch(() => {});
        }, 5000);
      setText(
        "tyTotal",
        data.total != null ? "€" + Number(data.total).toFixed(2) : "—"
      );
      setText(
        "tyWhen",
        (data.dateLabel || "—") + (data.time ? " at " + data.time : "")
      );
      setText("tyWhere", data.where || "—");
      const tyInfo = document.getElementById("tyInfo");
      if (tyInfo && data.info) {
        tyInfo.textContent = data.info;
        tyInfo.hidden = false;
      }
      const tyMaps = document.getElementById("tyMaps");
      if (tyMaps && data.maps) {
        tyMaps.href = data.maps;
        tyMaps.hidden = false;
      }
      try {
        if (data.news) localStorage.setItem("tl_news_v1", "1");
        else localStorage.removeItem("tl_news_v1");
      } catch (e) {
        /* storage disabled */
      }
      /* What happens next. A fridge order has its own steps; a returning
         customer (data.returning) knows them, so gets one line instead. */
      const tyNote = document.getElementById("tyNote");
      const tyNext = document.getElementById("tyNext");
      const tySteps = document.getElementById("tySteps");
      const firstName = data.name ? data.name.split(" ")[0] : "";
      if (data.fridge) {
        if (tySteps)
          tySteps.innerHTML =
            "<li>We’ll confirm on WhatsApp.</li><li>On the day we’ll message you when it’s in the fridge.</li><li>Pick it up whenever you like that day.</li>";
        if (tyNote) tyNote.hidden = true; // "Where" already says it
      }
      if (data.returning) {
        if (tyNext) tyNext.hidden = true;
        const tyLead = document.getElementById("tyLead");
        if (tyLead) tyLead.hidden = true;
        if (tyNote) tyNote.hidden = false;
        if (tyNote)
          tyNote.textContent = data.fridge
            ? "We’ll message you on the day, when it’s in the fridge. 🤎"
            : "We’ll send your reminder on the day. See you on " + (data.dateLabel || "the day") + (data.time ? " at " + data.time : "") + ". 🤎";
        setText("tyHeading", "Welcome back" + (firstName ? ", " + firstName : "") + "! Your tiramisu is booked.");
      } else if (firstName) {
        setText("tyHeading", "Grazie, " + firstName + "! Your tiramisu is booked.");
      }
      showTy("tyPaid");
    })
    .catch(() => showTy("tyError"));
})();

/* Reviews are now hardcoded in index.html, each linked to Google to verify —
   so there's no live fetch here anymore. */

/* "New" stamps switch themselves off on the date in data-new-until. */
document.querySelectorAll("[data-new-until]").forEach((el) => {
  if (new Date().toISOString().slice(0, 10) > el.dataset.newUntil) el.remove();
});

/* Flavour page "Back": back to the page they came from. A page opened in its own
   tab (Full info on the order page) closes; anything else (a label QR, a shared
   link) goes to the home page. */
document.querySelectorAll("[data-back]").forEach((a) => {
  a.addEventListener("click", (e) => {
    let fromSite = false;
    try {
      const r = new URL(document.referrer);
      fromSite = r.origin === location.origin && r.pathname.indexOf("/i/") !== 0;
    } catch (_) {}
    if (!fromSite) return;
    e.preventDefault();
    if (history.length > 1) return history.back();
    window.close();
    setTimeout(() => { location.href = a.href; }, 250);
  });
});
