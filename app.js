(() => {
  const { createClient } = window.supabase;
  const db = createClient(window.SUPABASE_CONFIG.url, window.SUPABASE_CONFIG.key);

  const $ = (id) => document.getElementById(id);
  const currentMonth = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  };
  const today = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  let employees = [];
  let records = [];

  const empById = (id) => employees.find((e) => e.id === id);

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[c]));
  }

  let toastTimer;
  function toast(msg, isError = false) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.toggle("toast-error", isError);
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 3000);
  }

  // ---------- 인증 ----------
  $("login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("login-btn");
    const errEl = $("login-error");
    errEl.classList.add("hidden");
    btn.disabled = true;
    btn.textContent = "로그인 중...";

    const { error } = await db.auth.signInWithPassword({
      email: $("login-email").value.trim(),
      password: $("login-password").value,
    });

    btn.disabled = false;
    btn.textContent = "로그인";

    if (error) {
      errEl.textContent = error.message.includes("Invalid login")
        ? "이메일 또는 비밀번호가 올바르지 않습니다."
        : `로그인 실패: ${error.message}`;
      errEl.classList.remove("hidden");
    }
  });

  $("logout-btn").addEventListener("click", async () => {
    await db.auth.signOut();
  });

  db.auth.onAuthStateChange((_event, session) => {
    if (session) {
      $("login-view").classList.add("hidden");
      $("app-view").classList.remove("hidden");
      $("user-email").textContent = session.user.email;
      $("login-password").value = "";
      loadAll();
    } else {
      $("app-view").classList.add("hidden");
      $("login-view").classList.remove("hidden");
      employees = [];
      records = [];
    }
  });

  // ---------- 데이터 로드 ----------
  async function loadAll() {
    const [empRes, recRes] = await Promise.all([
      db.from("employees").select("*").order("name"),
      db.from("attendance_records").select("*").order("work_date", { ascending: false }),
    ]);

    if (empRes.error) return toast(`직원 목록을 불러오지 못했습니다: ${empRes.error.message}`, true);
    if (recRes.error) return toast(`근태 기록을 불러오지 못했습니다: ${recRes.error.message}`, true);

    employees = empRes.data;
    records = recRes.data;

    renderEmployees();
    renderRecords();
    renderSummary();
  }

  // ---------- 탭 ----------
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      $(btn.dataset.tab).classList.add("active");
    });
  });

  // ---------- 직원 ----------
  function renderEmployeeSelects() {
    [$("f-employee"), $("filter-employee")].forEach((sel) => {
      const isFilter = sel.id === "filter-employee";
      const prev = sel.value;
      sel.innerHTML = isFilter ? '<option value="">전체</option>' : "";
      employees.forEach((e) => {
        const opt = document.createElement("option");
        opt.value = e.id;
        opt.textContent = e.name + (e.dept ? ` (${e.dept})` : "");
        sel.appendChild(opt);
      });
      if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
    });
  }

  function renderEmployees() {
    const tbody = $("employees-tbody");
    tbody.innerHTML = "";
    employees.forEach((e) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${escapeHtml(e.name)}</td>
        <td>${escapeHtml(e.dept || "-")}</td>
        <td>${escapeHtml(e.position || "-")}</td>
        <td class="row-actions">
          <button type="button" data-edit="${e.id}">수정</button>
          <button type="button" class="danger" data-del="${e.id}">삭제</button>
        </td>`;
      tbody.appendChild(tr);
    });
    $("employees-empty").classList.toggle("hidden", employees.length > 0);
    renderEmployeeSelects();
  }

  $("employees-tbody").addEventListener("click", async (e) => {
    const editId = e.target.dataset.edit;
    const delId = e.target.dataset.del;
    if (editId) {
      const emp = empById(editId);
      $("emp-id").value = emp.id;
      $("emp-name").value = emp.name;
      $("emp-dept").value = emp.dept || "";
      $("emp-position").value = emp.position || "";
      $("emp-cancel-btn").classList.remove("hidden");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (delId) {
      const emp = empById(delId);
      const related = records.filter((r) => r.employee_id === delId).length;
      const msg = related > 0
        ? `${emp.name} 님을 삭제하면 연결된 근태 기록 ${related}건도 함께 삭제됩니다. 계속할까요?`
        : `${emp.name} 님을 삭제할까요?`;
      if (!confirm(msg)) return;
      const { error } = await db.from("employees").delete().eq("id", delId);
      if (error) return toast(`삭제 실패: ${error.message}`, true);
      toast("삭제했습니다.");
      loadAll();
    }
  });

  $("employee-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("emp-id").value;
    const payload = {
      name: $("emp-name").value.trim(),
      dept: $("emp-dept").value.trim(),
      position: $("emp-position").value.trim(),
    };
    if (!payload.name) return;

    const { error } = id
      ? await db.from("employees").update(payload).eq("id", id)
      : await db.from("employees").insert(payload);

    if (error) return toast(`저장 실패: ${error.message}`, true);
    toast("저장했습니다.");
    resetEmployeeForm();
    loadAll();
  });

  $("emp-cancel-btn").addEventListener("click", resetEmployeeForm);

  function resetEmployeeForm() {
    $("employee-form").reset();
    $("emp-id").value = "";
    $("emp-cancel-btn").classList.add("hidden");
  }

  // ---------- 근태 기록 ----------
  $("f-date").value = today();

  $("record-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!$("f-employee").value) {
      return toast("직원을 먼저 등록하고 선택해주세요.", true);
    }
    const payload = {
      employee_id: $("f-employee").value,
      work_date: $("f-date").value,
      status: $("f-status").value,
      check_in: $("f-checkin").value || null,
      check_out: $("f-checkout").value || null,
      early_flag: $("f-early-flag").checked,
      early_minutes: Number($("f-early-min").value) || 0,
      overtime_hours: Number($("f-overtime").value) || 0,
      note: $("f-note").value.trim(),
    };

    const id = $("record-id").value;
    const { error } = id
      ? await db.from("attendance_records").update(payload).eq("id", id)
      : await db.from("attendance_records")
          .upsert(payload, { onConflict: "employee_id,work_date" });

    if (error) return toast(`저장 실패: ${error.message}`, true);
    toast("저장했습니다.");
    resetRecordForm();
    loadAll();
  });

  $("cancel-edit-btn").addEventListener("click", resetRecordForm);

  function resetRecordForm() {
    $("record-form").reset();
    $("record-id").value = "";
    $("f-date").value = today();
    $("f-overtime").value = 0;
    $("f-early-min").value = 0;
    $("cancel-edit-btn").classList.add("hidden");
    $("submit-btn").textContent = "저장";
  }

  function filteredRecords() {
    const month = $("filter-month").value;
    const empId = $("filter-employee").value;
    return records
      .filter((r) => (month ? r.work_date.startsWith(month) : true))
      .filter((r) => (empId ? r.employee_id === empId : true))
      .sort((a, b) => b.work_date.localeCompare(a.work_date));
  }

  const hhmm = (t) => (t ? t.slice(0, 5) : "");

  function renderRecords() {
    const tbody = $("records-tbody");
    tbody.innerHTML = "";
    const rows = filteredRecords();
    rows.forEach((r) => {
      const emp = empById(r.employee_id);
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${r.work_date}</td>
        <td>${emp ? escapeHtml(emp.name) : "(삭제됨)"}</td>
        <td><span class="status-badge status-${r.status}">${r.status}</span></td>
        <td>${hhmm(r.check_in) || "-"}</td>
        <td>${hhmm(r.check_out) || "-"}</td>
        <td>${r.early_flag ? `예 (${r.early_minutes}분)` : "-"}</td>
        <td>${Number(r.overtime_hours) || 0}</td>
        <td>${escapeHtml(r.note || "-")}</td>
        <td class="row-actions">
          <button type="button" data-edit="${r.id}">수정</button>
          <button type="button" class="danger" data-del="${r.id}">삭제</button>
        </td>`;
      tbody.appendChild(tr);
    });
    $("records-empty").classList.toggle("hidden", rows.length > 0);
  }

  $("records-tbody").addEventListener("click", async (e) => {
    const editId = e.target.dataset.edit;
    const delId = e.target.dataset.del;
    if (editId) {
      const r = records.find((x) => x.id === editId);
      $("record-id").value = r.id;
      $("f-employee").value = r.employee_id;
      $("f-date").value = r.work_date;
      $("f-status").value = r.status;
      $("f-checkin").value = hhmm(r.check_in);
      $("f-checkout").value = hhmm(r.check_out);
      $("f-early-flag").checked = r.early_flag;
      $("f-early-min").value = r.early_minutes || 0;
      $("f-overtime").value = Number(r.overtime_hours) || 0;
      $("f-note").value = r.note || "";
      $("cancel-edit-btn").classList.remove("hidden");
      $("submit-btn").textContent = "수정 저장";
      document.querySelector('[data-tab="daily"]').click();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (delId) {
      if (!confirm("이 근태 기록을 삭제할까요?")) return;
      const { error } = await db.from("attendance_records").delete().eq("id", delId);
      if (error) return toast(`삭제 실패: ${error.message}`, true);
      toast("삭제했습니다.");
      loadAll();
    }
  });

  $("filter-month").addEventListener("change", renderRecords);
  $("filter-employee").addEventListener("change", renderRecords);
  $("filter-reset").addEventListener("click", () => {
    $("filter-month").value = "";
    $("filter-employee").value = "";
    renderRecords();
  });

  // ---------- 월별 집계 ----------
  function buildSummary(month) {
    const monthRecords = records.filter((r) => r.work_date.startsWith(month));
    const stats = new Map();
    employees.forEach((e) => stats.set(e.id, {
      name: e.name, dept: e.dept || "", workDays: 0, late: 0, earlyLeave: 0,
      absence: 0, vacation: 0, earlyCount: 0, earlyMinutes: 0, overtimeHours: 0,
    }));

    monthRecords.forEach((r) => {
      const s = stats.get(r.employee_id);
      if (!s) return;
      if (!["결근", "휴가"].includes(r.status)) s.workDays += 1;
      if (r.status === "지각") s.late += 1;
      if (r.status === "조퇴") s.earlyLeave += 1;
      if (r.status === "결근") s.absence += 1;
      if (r.status === "휴가") s.vacation += 1;
      if (r.early_flag) {
        s.earlyCount += 1;
        s.earlyMinutes += r.early_minutes || 0;
      }
      s.overtimeHours += Number(r.overtime_hours) || 0;
    });
    return [...stats.values()];
  }

  function renderSummary() {
    const month = $("summary-month").value || currentMonth();
    $("summary-month").value = month;
    const tbody = $("summary-tbody");
    tbody.innerHTML = "";

    const rows = buildSummary(month);
    rows.forEach((s) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${escapeHtml(s.name)}</td>
        <td>${s.workDays}</td>
        <td>${s.late}</td>
        <td>${s.earlyLeave}</td>
        <td>${s.absence}</td>
        <td>${s.vacation}</td>
        <td>${s.earlyCount}</td>
        <td>${s.earlyMinutes}</td>
        <td>${Math.round(s.overtimeHours * 100) / 100}</td>`;
      tbody.appendChild(tr);
    });
    $("summary-empty").classList.toggle("hidden", rows.length > 0);
  }

  $("summary-month").addEventListener("change", renderSummary);

  // ---------- 엑셀 내려받기 ----------
  $("export-btn").addEventListener("click", () => {
    const rows = filteredRecords();
    if (rows.length === 0) return toast("내보낼 기록이 없습니다.", true);

    const month = $("filter-month").value;

    // 시트 1: 전체 근태 기록
    const recordSheet = rows
      .slice()
      .sort((a, b) => a.work_date.localeCompare(b.work_date))
      .map((r) => {
        const emp = empById(r.employee_id);
        return {
          "날짜": r.work_date,
          "직원": emp ? emp.name : "(삭제됨)",
          "부서": emp ? emp.dept || "" : "",
          "직급": emp ? emp.position || "" : "",
          "근태 상태": r.status,
          "출근 시간": hhmm(r.check_in),
          "퇴근 시간": hhmm(r.check_out),
          "조출 여부": r.early_flag ? "예" : "아니오",
          "조출 시간(분)": r.early_minutes || 0,
          "연장 근무(시간)": Number(r.overtime_hours) || 0,
          "비고": r.note || "",
        };
      });

    // 시트 2: 월별 집계
    const summarySheet = buildSummary(month || currentMonth()).map((s) => ({
      "직원": s.name,
      "부서": s.dept,
      "근무일수": s.workDays,
      "지각": s.late,
      "조퇴": s.earlyLeave,
      "결근": s.absence,
      "휴가": s.vacation,
      "조출 횟수": s.earlyCount,
      "조출 총시간(분)": s.earlyMinutes,
      "연장 총시간(시간)": Math.round(s.overtimeHours * 100) / 100,
    }));

    // 시트 3: 직원 명단
    const employeeSheet = employees.map((e) => ({
      "이름": e.name,
      "부서": e.dept || "",
      "직급": e.position || "",
    }));

    const wb = XLSX.utils.book_new();
    const addSheet = (data, name) => {
      const ws = XLSX.utils.json_to_sheet(data);
      ws["!cols"] = Object.keys(data[0] || {}).map((k) => ({ wch: Math.max(10, k.length * 2) }));
      XLSX.utils.book_append_sheet(wb, ws, name);
    };
    addSheet(recordSheet, "근태 기록");
    addSheet(summarySheet, "월별 집계");
    addSheet(employeeSheet, "직원 명단");

    const suffix = month || today();
    XLSX.writeFile(wb, `근태현황표_${suffix}.xlsx`);
    toast("엑셀 파일을 내려받았습니다.");
  });

  // ---------- 초기화 ----------
  $("summary-month").value = currentMonth();
})();
