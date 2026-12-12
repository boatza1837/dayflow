export const local = (ms) =>
  new Date(Number(ms) + 25200000).toISOString().slice(0, 16);
export const stamp = (s) =>
  /^20\d\d-\d\d-\d\dT\d\d:\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s + "+07:00")) &&
  local(Date.parse(s + "+07:00")) === s
    ? Date.parse(s + "+07:00")
    : 0;
export const cycles = {
  once: "ครั้งเดียว",
  daily: "ทุกวัน",
  weekly: "ทุกสัปดาห์",
  monthly: "ทุกเดือน",
};
const pad = (n) => String(n).padStart(2, "0");
export function nextTime(at, cycle, anchor, now = Date.now()) {
  if (cycle === "once") return null;
  const step = cycle === "daily" ? 86400000 : 604800000;
  if (cycle !== "monthly")
    return at + Math.max(1, Math.floor((now - at) / step) + 1) * step;
  const d = new Date(Math.max(at, now) + 25200000);
  for (let i = 0; i < 3; i++) {
    const last = new Date(
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + i + 1, 0),
    ).toISOString();
    const value = stamp(
      last.slice(0, 8) +
        pad(Math.min(anchor, +last.slice(8, 10))) +
        local(at).slice(10),
    );
    if (value > Math.max(now, at)) return value;
  }
}
export function parse(input, now = Date.now()) {
  let s = input
    .trim()
    .replace(/^เตือน(กลุ่ม)?/, "")
    .trim();
  const relative = s.match(/อีก\s*(\d{1,5})\s*(นาที|ชั่วโมง)/);
  if (relative) {
    const title = s.replace(relative[0], "").trim();
    if (title && +relative[1])
      return {
        title,
        at:
          now + Number(relative[1]) * (relative[2] === "นาที" ? 60000 : 3600000),
        cycle: "once",
      };
    return;
  }
  const day = s.match(
    /ทุกวันที่\s*(\d{1,2})|ทุกวัน(?:จันทร์|อังคาร|พุธ|พฤหัสบดี|ศุกร์|เสาร์|อาทิตย์)?|ทุกสัปดาห์|ทุกเดือน|วันนี้|พรุ่งนี้|มะรืน|20\d\d-\d\d-\d\d|(?:วัน)?(?:จันทร์|อังคาร|พุธ|พฤหัสบดี|ศุกร์|เสาร์|อาทิตย์)/,
  );
  if (day) s = s.replace(day[0], " ");
  const clock = s.match(
    /(?:เวลา\s*)?(?<!\d)(\d{1,2})(?:[:.](\d{2})\s*(?:น\.)?|\s*(ทุ่ม|โมง|นาฬิกา))(?!\d)/,
  );
  if (!clock && day?.[1]) return parse(input + " 09:00", now);
  if (!clock) return;
  const h = +clock[1] + (clock[3] === "ทุ่ม" ? 18 : 0),
    m = +(clock[2] || 0);
  const title = s
    .replace(clock[0], " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^เตือน(ให้)?/, "")
    .trim();
  if (
    !title ||
    h > 23 ||
    m > 59 ||
    /วันนี้|พรุ่งนี้|มะรืน|\d{1,2}:\d{2}|\d{1,2}\/\d{1,2}/.test(title)
  )
    return;
  const name = day?.[0] || "",
    today = local(now).slice(0, 10);
  let at = stamp(today + "T" + pad(h) + ":" + pad(m)),
    cycle = "once";
  const dow = [
    "อาทิตย์",
    "จันทร์",
    "อังคาร",
    "พุธ",
    "พฤหัสบดี",
    "ศุกร์",
    "เสาร์",
  ].findIndex((x) => name.endsWith(x));
  if (day?.[1]) {
    const n = +day[1];
    if (!n || n > 31) return;
    cycle = "monthly";
    for (let i = 0; i < 3; i++) {
      const d = new Date(
        Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1 + i, n),
      );
      if (d.getUTCDate() !== n) continue;
      const t = stamp(d.toISOString().slice(0, 10) + local(at).slice(10));
      if (t > now) {
        at = t;
        break;
      }
    }
  } else if (dow >= 0) {
    at += ((dow - new Date(today).getUTCDay() + 7) % 7) * 86400000;
    if (at <= now) at += 604800000;
    if (name.startsWith("ทุก")) cycle = "weekly";
  } else if (name.startsWith("20")) at = stamp(name + local(at).slice(10));
  else if (name.startsWith("ทุก")) {
    cycle =
      name === "ทุกวัน" ? "daily" : name === "ทุกเดือน" ? "monthly" : "weekly";
    if (at <= now) at = nextTime(at, cycle, +today.slice(8), now);
  } else if (name === "พรุ่งนี้" || name === "มะรืน")
    at += name === "พรุ่งนี้" ? 86400000 : 172800000;
  if (at > now) return { title, at, cycle };
}
export const when = (at) =>
  new Date(+at).toLocaleString("th-TH", {
    timeZone: "Asia/Bangkok",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
const txt = (text, size = "sm", color = "#374037", bold = false) => ({
  type: "text",
  text,
  size,
  color,
  wrap: true,
  ...(bold ? { weight: "bold" } : {}),
});
const box = (contents, props = {}) => ({
  type: "box",
  layout: "vertical",
  contents,
  ...props,
});
const button = (label, action, primary = false) => ({
  type: "button",
  style: primary ? "primary" : "link",
  color: primary ? "#397228" : "#416331",
  height: "sm",
  action: { label, ...action },
});
export function flex(label, title, lines = [], buttons = []) {
  return {
    type: "flex",
    altText: (label + " · " + title + " " + lines.join(" ")).slice(0, 390),
    contents: {
      type: "bubble",
      size: "mega",
      header: box(
        [txt("✦   DAYFLOW    /    " + label, "xs", "#34501A", true)],
        { backgroundColor: "#DFFA9D", paddingAll: "18px" },
      ),
      body: box(
        [
          txt(title, "xl", "#20291C", true),
          ...lines.map((l, i) =>
            txt(l, i ? "sm" : "lg", i ? "#63705B" : "#47741B", !i),
          ),
        ],
        { spacing: "md", backgroundColor: "#FFFEF8" },
      ),
      ...(buttons.length ? { footer: box(buttons, { spacing: "sm" }) } : {}),
    },
  };
}
export const openWeb = button("เปิด Dayflow", {
  type: "uri",
  uri: "https://dayflow-blue.vercel.app/reminders",
});
export function card(r, label, draft = false) {
  const action = (op, type = "postback") => ({
    type,
    data: op + ":" + r.id + ":" + r.rev,
    ...(type === "datetimepicker" ? { mode: "datetime" } : {}),
  });
  const buttons = draft
    ? [button("ยืนยันตั้งเตือน", action("confirm"), true)]
    : [
        button(
          r.cycle === "once" ? "เสร็จแล้ว" : "หยุดเตือนซ้ำ",
          action("done"),
          true,
        ),
        button("เลื่อน 10 นาที", action("later")),
      ];
  return flex(
    label,
    r.title,
    [
      when(r.at) + " น.",
      (r.group_id ? "กลุ่มนี้" : "ส่วนตัว") +
        "   •   " +
        cycles[r.cycle] +
        "   •   เวลาไทย",
    ],
    [
      ...buttons,
      button("เปลี่ยนเวลา", action("edit", "datetimepicker")),
      button("ยกเลิก", action("cancel")),
      openWeb,
    ],
  );
}
