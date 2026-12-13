(() => {
  const $ = (id) => document.getElementById(id);
  const local = (ms) => new Date(ms + 25200000).toISOString().slice(0, 16);
  const day = (i) => local(Date.now() + i * 86400000).slice(0, 10);
  const clock = () => {
    $("now").textContent = local(Date.now()).slice(11);
    $("dateNow").textContent =
      new Date().toLocaleDateString("th-TH", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "Asia/Bangkok",
      }) + "  ·  เวลาไทย";
  };
  clock();
  setInterval(clock, 10000);
  const add = (parent, tag, text) => {
    const el = document.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  };
  window.flow = { local, day, add, $ };
  if ($("grid")) {
    $("agenda").textContent = "กำลังโหลดตาราง…";
    window.showPublicDay = (items) => {
      const rows = items
        .filter((i) => i.date === day(0))
        .sort((a, b) => a.time.localeCompare(b.time));
      $("agenda").replaceChildren();
      $("count").textContent = rows.length + " รายการ";
      for (const i of rows) {
        const slot = add($("agenda"), "button", "");
        slot.onclick = () => window.openPublicItem(i, rows);
        slot.className = "slot";
        add(slot, "time", i.time);
        const info = add(slot, "span", "");
        info.className = "agenda-info";
        info.style.setProperty(
          "--dot",
          { exam: "#ee9037", event: "#9786de" }[i.kind] || "#80a82b",
        );
        add(info, "b", i.title);
        add(
          info,
          "small",
          { exam: "สอบ", task: "ส่งงาน", event: "นัดหมาย" }[i.kind] +
            " · " +
            i.course,
        );
      }
      if (!rows.length) {
        add($("agenda"), "div", "วันนี้ยังไม่มีรายการในปฏิทินรวม").className =
          "flowEmpty";
      }
      const btn = add($("agenda"), "button", "＋ เพิ่มรายการส่วนรวม");
      btn.className = "pillnav leaf";
      btn.onclick = () => window.addToday();
    };
  }
  const samples = [
    [
      "งานส่ง",
      "เตือนส่ง Lab พรุ่งนี้ 16:00",
      "ส่ง Lab",
      "พรุ่งนี้ 16:00",
      "ส่วนตัว · ครั้งเดียว",
    ],
    ["อ่านหนังสือ", "ทุกวัน 2 ทุ่ม เตือนอ่านหนังสือ", "อ่านหนังสือ", "20:00", "ส่วนตัว · ทุกวัน"],
    [
      "งานกลุ่ม",
      "เตือนกลุ่มประชุมพรุ่งนี้ 10:00",
      "ประชุม",
      "พรุ่งนี้ 10:00",
      "กลุ่มนี้ · ครั้งเดียว",
    ],
    [
      "ค่าหอ",
      "ทุกวันที่ 25 เวลา 09:00 จ่ายค่าหอ",
      "จ่ายค่าหอ",
      "วันที่ 25 เวลา 09:00",
      "ส่วนตัว · ทุกเดือน",
    ],
  ];
  samples.forEach(([name, msg, title, time, scope], i) => {
    const btn = add($("examples"), "button", name);
    btn.onclick = () => {
      for (const b of $("examples").children)
        b.classList.toggle("active", b === btn);
      $("exampleMsg").textContent = msg;
      const show = (label, hour) => {
        const card = $("card");
        card.replaceChildren();
        add(card, "header", "✦  DAYFLOW   /   " + label);
        add(card, "b", title);
        add(card, "div", hour + " น.").className = "leaf";
        add(card, "small", scope);
        const actions = add(card, "div", "");
        if (label === "ยกเลิกแล้ว") {
          add(actions, "button", "ลองใหม่").onclick = btn.onclick;
          return;
        }
        add(
          actions,
          "button",
          label === "ตรวจสอบก่อนตั้ง" ? "ยืนยันตั้งเตือน" : "เลื่อน 10 นาที",
        ).onclick = () =>
          show(
            "ตั้งเตือนแล้ว",
            label === "ตรวจสอบก่อนตั้ง"
              ? hour
              : hour.replace(
                  /(\d+):(\d+)$/,
                  (_, h, m) =>
                    String((+h + Math.floor((+m + 10) / 60)) % 24).padStart(
                      2,
                      "0",
                    ) +
                    ":" +
                    String((+m + 10) % 60).padStart(2, "0"),
                ),
          );
        add(actions, "button", "ยกเลิก").onclick = () => show("ยกเลิกแล้ว", hour);
      };
      show("ตรวจสอบก่อนตั้ง", time);
    };
    if (!i) btn.click();
  });
})();
