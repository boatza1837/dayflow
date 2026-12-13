(() => {
  const { local, day, add, $ } = window.flow;
  let pinTimer;
  let data,
    selected = 0,
    editing;
  const dialog = $("change"),
    form = $("alarm"),
    fields = form.elements;
  const states = {
    waiting: "รอเตือน",
    sent: "ส่งแล้ว",
    done: "เสร็จแล้ว",
    failed: "ส่งไม่สำเร็จ",
  };
  const cycles = {
    once: "ครั้งเดียว",
    daily: "ทุกวัน",
    weekly: "ทุกสัปดาห์",
    monthly: "ทุกเดือน",
  };
  async function api(body) {
    const res = await fetch(
      "/api/reminders",
      body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : {},
    );
    const result = await res.json();
    if (!res.ok && !(res.status === 401 && !body))
      throw Error(result.error || "กรุณาเข้าสู่ระบบอีกครั้ง");
    return result;
  }
  function button(parent, label, fn, style = "") {
    const btn = add(parent, "button", label);
    btn.className = style;
    btn.onclick = async () => {
      btn.disabled = true;
      $("feedback").textContent = "";
      try {
        await fn();
      } catch (err) {
        $("feedback").textContent = err.message;
        window.scrollTo(0, 0);
      } finally {
        btn.disabled = false;
      }
    };
  }
  function edit(r) {
    form.reset();
    editing = r;
    $("prompt").textContent = r
      ? "เปลี่ยนเวลา · " + (r.grouped ? "กลุ่ม" : "ส่วนตัว")
      : "ตั้งเตือนส่วนตัว";
    $("pick").hidden = !!r || !data.choices.length;
    fields.title.readOnly = fields.cycle.disabled = !!r;
    fields.title.value = r?.title || "";
    fields.cycle.value = r?.cycle || "once";
    fields.time.min = local(Date.now() + 60000);
    fields.time.value = local(r ? +r.at : Date.now() + 3600000);
    form.querySelector("[role=alert]").textContent = "";
    dialog.showModal();
  }
  $("close").onclick = () => dialog.close();
  $("choices").onchange = () => {
    const choice = data.choices[$("choices").value];
    fields.title.value = choice?.title || "";
    fields.time.value = choice?.due || local(Date.now() + 3600000);
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = form.querySelector(".btn-primary");
    btn.disabled = true;
    try {
      await api({
        op: editing ? "edit" : "add",
        id: editing?.id,
        rev: editing?.rev,
        title: fields.title.value,
        time: fields.time.value,
        cycle: fields.cycle.value,
      });
      dialog.close();
      await load();
    } catch (err) {
      form.querySelector("[role=alert]").textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  };
  function draw() {
    $("week").replaceChildren();
    $("agenda").replaceChildren();
    $("pending").replaceChildren();
    for (let i = 0; i < 7; i++) {
      const d = new Date(day(i) + "T12:00:00Z");
      const b = add(
        $("week"),
        "button",
        i ? ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"][d.getUTCDay()] : "วันนี้",
      );
      add(b, "b", d.getUTCDate());
      b.classList.toggle("active", selected === i);
      b.onclick = () => {
        selected = i;
        draw();
      };
    }
    const rows = data.rows || [];
    const today = rows.filter((r) => local(+r.at).startsWith(day(selected)));
    $("count").textContent = today.length + " รายการ";
    function row(r, parent) {
      const slot = add(parent, "div", "");
      slot.className = "slot";
      const date = local(+r.at);
      add(slot, "time", date.slice(11));
      const info = add(slot, "article", "");
      if (r.grouped) info.style.setProperty("--dot", "#9373cf");
      add(info, "b", r.title);
      add(
        info,
        "small",
        (parent === $("pending") ? date.slice(0, 10) + " · " : "") +
          (r.grouped ? "กลุ่ม" : "ส่วนตัว") +
          " · " +
          cycles[r.cycle] +
          " · " +
          states[r.state],
      );
      if (r.state === "done" || !data.linked) return;
      const controls = add(info, "div", "");
      controls.className = "flowActions";
      button(controls, "เปลี่ยนเวลา", () => edit(r));
      for (const [op, label] of [
        ["done", "เสร็จแล้ว"],
        ["cancel", "ยกเลิก"],
      ]) {
        button(controls, label, async () => {
          if (
            !confirm(
              label +
                " “" +
                r.title +
                "”" +
                (r.cycle !== "once" ? " และหยุดเตือนซ้ำ" : "") +
                "?",
            )
          )
            return;
          await api({ op, id: r.id, rev: r.rev });
          await load();
        });
      }
    }
    today.forEach((r) => row(r, $("agenda")));
    if (!today.length)
      add(
        $("agenda"),
        "div",
        data.signedIn ? "วันนี้ยังไม่มีรายการเตือน" : "เข้าสู่ระบบเพื่อดูรายการเตือนของคุณ",
      ).className = "flowEmpty";
    rows
      .filter((r) => r.state === "waiting" || r.state === "failed")
      .forEach((r) => row(r, $("pending")));
    $("upcoming").hidden = !$("pending").children.length;
  }
  async function load() {
    try {
      const wasSignedIn = data?.signedIn;
      data = await api();
      if (wasSignedIn && !data.signedIn) {
        location.reload();
        return;
      }
      const actions = $("actions");
      actions.replaceChildren();
      draw();
      if (!data.signedIn) {
        $("status").textContent = "ใช้บัญชี Dayflow เพื่อเชื่อม LINE และจัดการเวลาเตือน";
        const link = add(actions, "a", "เข้าสู่ตารางส่วนตัว");
        link.href = "/personal";
        link.className = "btn btn-primary";
        link.onclick = () => sessionStorage.setItem("df.return", "line");
        return;
      }
      $("choices").length = 1;
      data.choices.forEach(
        (c, i) =>
          (add(
            $("choices"),
            "option",
            c.title + " · " + c.due.replace("T", " "),
          ).value = i),
      );
      if (!data.ready) {
        $("status").textContent =
          "รอผู้ดูแลเชื่อม LINE OA ลองดูตัวอย่างการ์ดด้านล่างได้เลย";
        return;
      }
      if (!data.linked) {
        $("status").textContent =
          "เมื่อเชื่อมแล้ว ระบบจะเตือนงานส่วนรวมและส่วนตัวล่วงหน้า 1 ชั่วโมงในแชตตรง ส่งเลข 8 หลักในแชตส่วนตัวกับ LINE OA ของ Dayflow เท่านั้น ใช้ได้ครั้งเดียวใน 5 นาที ขอใหม่แล้วรหัสเดิมจะหมดอายุ";
        button(
          actions,
          "ขอรหัสเชื่อม LINE",
          async () => {
            const { pin } = await api({ op: "pair" });
            const message = pin;
            $("paircode").textContent = message + " ";
            clearTimeout(pinTimer);
            pinTimer = setTimeout(() => {
              if ($("paircode").textContent.startsWith(message)) $("paircode").textContent = "รหัสหมดอายุแล้ว กดขอรหัสใหม่";
            }, 300000);
            button(
              $("paircode"),
              "คัดลอก",
              async () => {
                await navigator.clipboard.writeText(message);
                $("feedback").textContent = "คัดลอกแล้ว";
              },
              "btn btn-light",
            );
          },
          "btn btn-primary",
        );
        button(actions, "ตรวจการเชื่อมต่อ", load, "btn btn-light");
      } else {
        $("paircode").replaceChildren();
        $("status").textContent =
          "เชื่อม LINE แล้ว · เตือนทั้งสองตารางล่วงหน้า 1 ชั่วโมงในแชตส่วนตัว งานที่เหลือไม่ถึงชั่วโมงจะเตือนทันที ตั้งเตือนกลุ่มได้ในห้องที่มีบอต";
        button(actions, "＋ ตั้งเตือน", () => edit(null), "btn btn-primary");
        button(
          actions,
          "ยกเลิกการเชื่อมต่อ",
          async () => {
            if (confirm("หยุดรายการเตือนทั้งหมดที่คุณตั้ง รวมถึงในกลุ่ม?")) {
              await api({ op: "unlink" });
              await load();
            }
          },
          "btn btn-light",
        );
      }
    } catch (err) {
      $("status").textContent = "โหลดการแจ้งเตือนไม่สำเร็จ กรุณารีเฟรช";
    }
  }
  load();
  setInterval(() => {
    if (!document.hidden && !dialog.open && data?.signedIn) load();
  }, 60000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !dialog.open) load();
  });
})();
