(() => {
  const cfg = window.APP_CONFIG;
  const db = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);
  const STATUSES = ["정상출근", "지각", "조퇴", "결근", "휴가", "재택근무", "출장"];

  const $ = (id) => document.getElementById(id);
  const pad = (n) => String(n).padStart(2, "0");
  const currentMonth = () => {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  };
  const today = () => {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };

  let employees = [];
  let records = [];

  const empById = (id) => employees.find((e) => e.id === id);
  const hhmm = (t) => (t ? String(t).slice(0, 5) : "");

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
    toastTimer = setTimeout(() => el.classList.add("hidden"), 3600);
  }

  // ---------- 인증 ----------
  let authMode = "login";
  const domainText = cfg.allowedDomains.map((d) => `@${d}`).join(", ");

  document.querySelectorAll(".auth-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      authMode = tab.dataset.mode;
      document.querySelectorAll(".auth-tab").forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      $("auth-submit").textContent = authMode === "login" ? "로그인" : "가입하기";
      $("auth-password").setAttribute(
        "autocomplete", authMode === "login" ? "current-password" : "new-password"
      );
      const hint = $("auth-hint");
      hint.textContent = `${domainText} 이메일만 가입할 수 있습니다. 비밀번호는 8자 이상.`;
      hint.classList.toggle("hidden", authMode !== "signup");
      $("auth-msg").classList.add("hidden");
    });
  });

  function showAuthMsg(text, isError = true) {
    const el = $("auth-msg");
    el.textContent = text;
    el.classList.toggle("auth-msg-error", isError);
    el.classList.remove("hidden");
  }

  $("auth-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = $("auth-email").value.trim().toLowerCase();
    const password = $("auth-password").value;
    const btn = $("auth-submit");
    $("auth-msg").classList.add("hidden");

    if (authMode === "signup") {
      const domain = email.split("@")[1] || "";
      if (!cfg.allowedDomains.includes(domain)) {
        return showAuthMsg(`${domainText} 이메일만 가입할 수 있습니다.`);
      }
    }

    btn.disabled = true;
    btn.textContent = authMode === "login" ? "로그인 중..." : "가입 중...";

    const { data, error } = authMode === "login"
      ? await db.auth.signInWithPassword({ email, password })
      : await db.auth.signUp({ email, password });

    btn.disabled = false;
    btn.textContent = authMode === "login" ? "로그인" : "가입하기";

    if (error) {
      const m = error.message || "";
      if (m.includes("Invalid login")) {
        showAuthMsg("이메일 또는 비밀번호가 올바르지 않습니다.");
      } else if (m.includes("already registered") || m.includes("already been registered")) {
        showAuthMsg("이미 가입된 이메일입니다. 로그인 탭에서 로그인해주세요.");
      } else if (m.includes("허용되지 않은") || m.includes("Database error")) {
        showAuthMsg(`${domainText} 이메일만 가입할 수 있습니다.`);
      } else if (m.includes("Password should be")) {
        showAuthMsg("비밀번호는 8자 이상이어야 합니다.");
      } else {
        showAuthMsg(`${authMode === "login" ? "로그인" : "가입"} 실패: ${m}`);
      }
      return;
    }

    if (authMode === "signup" && data.user && !data.session) {
      showAuthMsg("가입 확인 메일을 보냈습니다. 메일함을 확인해주세요.", false);
    }
  });

  $("logout-btn").addEventListener("click", () => db.auth.signOut());

  db.auth.onAuthStateChange((_event, session) => {
    if (session) {
      $("auth-view").classList.add("hidden");
      $("app-view").classList.remove("hidden");
      $("user-email").textContent = session.user.email;
      $("auth-password").value = "";
      loadAll();
    } else {
      $("app-view").classList.add("hidden");
      $("auth-view").classList.remove("hidden");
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
    renderAll();
  }

  function renderAll() {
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

  $("refresh-btn").addEventListener("click", async () => {
    await loadAll();
    toast("최신 내용을 불러왔습니다.");
  });

  // ---------- 월별 집계 ----------
  function buildSummary(month) {
    const monthRecords = records.filter((r) => r.work_date.startsWith(month));
    const stats = new Map();
    employees.forEach((e) => stats.set(e.id, {
      name: e.name, dept: e.dept || "", position: e.position || "",
      workDays: 0, late: 0, earlyLeave: 0, absence: 0, vacation: 0,
      earlyCount: 0, earlyMinutes: 0, overtimeHours: 0,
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

    const summarySheet = buildSummary(month || currentMonth()).map((s) => ({
      "직원": s.name, "부서": s.dept,
      "근무일수": s.workDays, "지각": s.late, "조퇴": s.earlyLeave,
      "결근": s.absence, "휴가": s.vacation,
      "조출 횟수": s.earlyCount, "조출 총시간(분)": s.earlyMinutes,
      "연장 총시간(시간)": Math.round(s.overtimeHours * 100) / 100,
    }));

    const employeeSheet = employees.map((e) => ({
      "이름": e.name, "부서": e.dept || "", "직급": e.position || "",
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

    XLSX.writeFile(wb, `근태현황표_${month || today()}.xlsx`);
    toast("엑셀 파일을 내려받았습니다.");
  });

  // ---------- 엑셀 가져오기 ----------
  const COLUMN_ALIASES = {
    name: ["이름", "성명", "직원", "직원명", "사원명", "사원", "사용자", "사용자명", "회원명", "대상자", "name"],
    date: ["날짜", "일자", "근무일", "근무일자", "출근일", "근태일자", "일시", "date"],
    checkIn: ["출근", "출근시간", "출근시각", "출근일시", "최초출근", "입실", "최초입실", "시작시간", "업무시작", "checkin"],
    checkOut: ["퇴근", "퇴근시간", "퇴근시각", "퇴근일시", "최종퇴근", "퇴실", "최종퇴실", "종료시간", "업무종료", "checkout"],
    status: ["상태", "근태", "근태상태", "근태구분", "근무상태", "구분", "근태유형", "status"],
    earlyMinutes: ["조출시간", "조출분", "조기출근시간", "조출"],
    overtimeHours: ["연장근무", "연장근로", "연장시간", "초과근무", "초과근로", "시간외근무", "연장", "overtime"],
    dept: ["부서", "소속", "부서명", "팀", "dept"],
    position: ["직급", "직위", "직책", "position"],
    note: ["비고", "메모", "특이사항", "note"],
  };

  const LABELS = {
    name: "이름 (필수)", date: "날짜 (필수)", checkIn: "출근 시간",
    checkOut: "퇴근 시간", status: "근태 상태", earlyMinutes: "조출 시간(분)",
    overtimeHours: "연장 근무(시간)", dept: "부서", position: "직급", note: "비고",
  };

  const normalizeHeader = (h) => String(h).replace(/[\s()[\]/_·.-]/g, "").toLowerCase();

  function detectColumns(headers) {
    const map = {};
    const used = new Set();
    for (const exact of [true, false]) {
      for (const [field, aliases] of Object.entries(COLUMN_ALIASES)) {
        if (map[field]) continue;
        for (const alias of aliases) {
          const a = normalizeHeader(alias);
          const found = headers.find((h) => {
            if (used.has(h)) return false;
            const n = normalizeHeader(h);
            return exact ? n === a : n.includes(a);
          });
          if (found) { map[field] = found; used.add(found); break; }
        }
      }
    }
    return map;
  }

  function parseDate(v) {
    if (v == null || v === "") return null;
    if (v instanceof Date && !isNaN(v)) {
      return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
    }
    const s = String(v).trim();
    let m = s.match(/(\d{4})\D{0,2}(\d{1,2})\D{0,2}(\d{1,2})/);
    if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
    m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    return null;
  }

  function parseTime(v) {
    if (v == null || v === "") return "";
    if (v instanceof Date && !isNaN(v)) return `${pad(v.getHours())}:${pad(v.getMinutes())}`;
    if (typeof v === "number") {
      if (v >= 0 && v < 1) {
        const total = Math.round(v * 24 * 60);
        return `${pad(Math.floor(total / 60) % 24)}:${pad(total % 60)}`;
      }
      const s4 = String(Math.trunc(v)).padStart(4, "0");
      return s4.length === 4 ? `${s4.slice(0, 2)}:${s4.slice(2)}` : "";
    }
    const s = String(v).trim();
    let m = s.match(/(\d{1,2})\s*:\s*(\d{2})/);
    if (m) return `${pad(Math.min(23, +m[1]))}:${m[2]}`;
    m = s.match(/^(\d{2})(\d{2})$/);
    if (m) return `${m[1]}:${m[2]}`;
    return "";
  }

  function parseNumber(v) {
    if (v == null || v === "") return 0;
    if (typeof v === "number") return v;
    const s = String(v).trim();
    const hm = s.match(/(\d+(?:\.\d+)?)\s*시간(?:\s*(\d+)\s*분)?/);
    if (hm) return Number(hm[1]) + (hm[2] ? Number(hm[2]) / 60 : 0);
    const onlyMin = s.match(/^(\d+(?:\.\d+)?)\s*분$/);
    if (onlyMin) return Number(onlyMin[1]) / 60;
    const hhmmM = s.match(/^(\d{1,2}):(\d{2})$/);
    if (hhmmM) return Number(hhmmM[1]) + Number(hhmmM[2]) / 60;
    const n = parseFloat(s.replace(/[^\d.-]/g, ""));
    return isNaN(n) ? 0 : n;
  }

  function parseMinutes(v) {
    if (v == null || v === "") return 0;
    if (typeof v === "number") return v > 0 && v < 1 ? Math.round(v * 24 * 60) : Math.round(v);
    const s = String(v).trim();
    const hm = s.match(/(\d+)\s*시간(?:\s*(\d+)\s*분)?/);
    if (hm) return Number(hm[1]) * 60 + (hm[2] ? Number(hm[2]) : 0);
    const onlyMin = s.match(/^(\d+)\s*분$/);
    if (onlyMin) return Number(onlyMin[1]);
    const hhmmM = s.match(/^(\d{1,2}):(\d{2})$/);
    if (hhmmM) return Number(hhmmM[1]) * 60 + Number(hhmmM[2]);
    const n = parseFloat(s.replace(/[^\d.-]/g, ""));
    return isNaN(n) ? 0 : Math.round(n);
  }

  function normalizeStatus(v) {
    if (v == null || v === "") return null;
    const s = String(v).trim();
    if (STATUSES.includes(s)) return s;
    const n = normalizeHeader(s);
    const table = [
      ["정상출근", ["정상", "정상근무", "출근", "근무"]],
      ["지각", ["지각", "늦음"]],
      ["조퇴", ["조퇴", "조기퇴근"]],
      ["결근", ["결근", "무단결근", "미출근"]],
      ["휴가", ["휴가", "연차", "반차", "월차", "휴무", "유급휴가"]],
      ["재택근무", ["재택", "재택근무", "원격"]],
      ["출장", ["출장", "외근"]],
    ];
    for (const [status, keys] of table) {
      if (keys.some((k) => n.includes(normalizeHeader(k)))) return status;
    }
    return null;
  }

  let workbook = null;
  let pendingRows = null;

  $("import-file").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        workbook = XLSX.read(new Uint8Array(ev.target.result), { type: "array", cellDates: true });
      } catch (err) {
        return toast(`엑셀 파일을 읽지 못했습니다: ${err.message}`, true);
      }
      const picker = $("import-sheet");
      picker.innerHTML = "";
      workbook.SheetNames.forEach((n) => {
        const opt = document.createElement("option");
        opt.value = n;
        opt.textContent = n;
        picker.appendChild(opt);
      });
      $("sheet-picker").classList.toggle("hidden", workbook.SheetNames.length < 2);
      analyzeSheet(workbook.SheetNames[0]);
    };
    reader.readAsArrayBuffer(file);
  });

  $("import-sheet").addEventListener("change", (e) => analyzeSheet(e.target.value));

  function analyzeSheet(sheetName) {
    const ws = workbook.Sheets[sheetName];
    // blankrows를 유지해야 행 번호가 실제 시트와 일치한다
    const grid = XLSX.utils.sheet_to_json(ws, { header: 1, blankrows: true, defval: "", raw: false });
    if (grid.length === 0) {
      $("import-result").classList.add("hidden");
      return toast("시트가 비어 있습니다.", true);
    }

    let headerRow = 0, bestScore = -1;
    grid.slice(0, 10).forEach((row, i) => {
      const cells = row.map((c) => normalizeHeader(c || ""));
      let score = 0;
      Object.values(COLUMN_ALIASES).forEach((aliases) => {
        if (aliases.some((a) => cells.some((c) => c && c.includes(normalizeHeader(a))))) score += 1;
      });
      if (score > bestScore) { bestScore = score; headerRow = i; }
    });

    const rowsJson = XLSX.utils.sheet_to_json(ws, { range: headerRow, defval: "", blankrows: false });
    if (rowsJson.length === 0) {
      $("import-result").classList.add("hidden");
      return toast("데이터 행을 찾지 못했습니다.", true);
    }

    const colMap = detectColumns(Object.keys(rowsJson[0]));

    const mapTbody = $("mapping-tbody");
    mapTbody.innerHTML = "";
    Object.entries(LABELS).forEach(([field, label]) => {
      const tr = document.createElement("tr");
      const found = colMap[field];
      tr.innerHTML = `<td>${label}</td><td>${found
        ? `<span class="ok">${escapeHtml(found)}</span>`
        : '<span class="muted">인식 안 됨</span>'}</td>`;
      mapTbody.appendChild(tr);
    });

    const warnings = [];
    if (!colMap.name) warnings.push("<strong>이름</strong> 열을 찾지 못했습니다. 엑셀의 열 제목을 <code>이름</code> 또는 <code>성명</code>으로 바꿔주세요.");
    if (!colMap.date) warnings.push("<strong>날짜</strong> 열을 찾지 못했습니다. 열 제목을 <code>날짜</code> 또는 <code>일자</code>로 바꿔주세요.");

    const parsed = [];
    let skippedNoName = 0, skippedNoDate = 0;
    rowsJson.forEach((row) => {
      const name = colMap.name ? String(row[colMap.name] ?? "").trim() : "";
      const date = colMap.date ? parseDate(row[colMap.date]) : null;
      if (!name) { skippedNoName += 1; return; }
      if (!date) { skippedNoDate += 1; return; }

      const checkIn = colMap.checkIn ? parseTime(row[colMap.checkIn]) : "";
      const checkOut = colMap.checkOut ? parseTime(row[colMap.checkOut]) : "";
      const rawStatus = colMap.status ? normalizeStatus(row[colMap.status]) : null;
      const earlyMinutes = colMap.earlyMinutes ? parseMinutes(row[colMap.earlyMinutes]) : 0;

      parsed.push({
        name, date,
        dept: colMap.dept ? String(row[colMap.dept] ?? "").trim() : "",
        position: colMap.position ? String(row[colMap.position] ?? "").trim() : "",
        status: rawStatus || (checkIn ? "정상출근" : "결근"),
        statusGuessed: !rawStatus,
        checkIn, checkOut,
        earlyFlag: earlyMinutes > 0,
        earlyMinutes,
        overtimeHours: colMap.overtimeHours
          ? Math.round(parseNumber(row[colMap.overtimeHours]) * 100) / 100 : 0,
        note: colMap.note ? String(row[colMap.note] ?? "").trim() : "",
      });
    });

    const dedup = new Map();
    parsed.forEach((r) => dedup.set(`${r.name}|${r.date}`, r));
    const finalRows = [...dedup.values()];

    if (skippedNoName > 0) warnings.push(`이름이 비어 있어 건너뛴 행: ${skippedNoName}건`);
    if (skippedNoDate > 0) warnings.push(`날짜를 인식하지 못해 건너뛴 행: ${skippedNoDate}건`);
    if (parsed.length !== finalRows.length) {
      warnings.push(`같은 직원·같은 날짜가 중복된 행 ${parsed.length - finalRows.length}건은 마지막 값만 사용합니다.`);
    }
    if (!colMap.status && finalRows.length > 0) {
      warnings.push("근태 상태 열이 없어 <strong>출근 시간이 있으면 정상출근, 없으면 결근</strong>으로 자동 판단했습니다. 적용 후 확인해주세요.");
    }
    const newNames = [...new Set(finalRows.map((r) => r.name))]
      .filter((n) => !employees.some((e) => e.name === n));
    if (newNames.length > 0) {
      warnings.push(`명단에 없는 직원 ${newNames.length}명이 새로 추가됩니다: ${escapeHtml(newNames.slice(0, 10).join(", "))}${newNames.length > 10 ? " 외" : ""}`);
    }

    $("import-warnings").innerHTML = warnings.length
      ? `<ul class="warn-list">${warnings.map((w) => `<li>${w}</li>`).join("")}</ul>` : "";

    const previewTbody = $("preview-tbody");
    previewTbody.innerHTML = "";
    finalRows.slice(0, 10).forEach((r) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${r.date}</td>
        <td>${escapeHtml(r.name)}</td>
        <td>${r.status}${r.statusGuessed ? '<span class="muted"> (추정)</span>' : ""}</td>
        <td>${r.checkIn || "-"}</td>
        <td>${r.checkOut || "-"}</td>
        <td>${r.earlyMinutes || 0}</td>
        <td>${r.overtimeHours || 0}</td>
        <td>${escapeHtml(r.note || "-")}</td>`;
      previewTbody.appendChild(tr);
    });
    $("preview-count").textContent = finalRows.length
      ? `총 ${finalRows.length}건 중 앞 ${Math.min(10, finalRows.length)}건` : "";

    pendingRows = finalRows;
    $("apply-import-btn").disabled = finalRows.length === 0;
    $("import-result").classList.remove("hidden");
  }

  $("apply-import-btn").addEventListener("click", async () => {
    if (!pendingRows || pendingRows.length === 0) return;
    const btn = $("apply-import-btn");
    btn.disabled = true;
    btn.textContent = "가져오는 중...";

    try {
      // 1) 명단에 없는 직원 먼저 추가
      const byName = new Map(employees.map((e) => [e.name, e]));
      const newOnes = [];
      const seen = new Set();
      pendingRows.forEach((r) => {
        if (byName.has(r.name) || seen.has(r.name)) return;
        seen.add(r.name);
        newOnes.push({ name: r.name, dept: r.dept, position: r.position });
      });

      if (newOnes.length > 0) {
        const { data, error } = await db.from("employees").insert(newOnes).select();
        if (error) throw error;
        data.forEach((e) => byName.set(e.name, e));
      }

      // 2) 근태 기록 upsert (같은 직원·날짜는 덮어쓰기)
      const payload = pendingRows.map((r) => ({
        employee_id: byName.get(r.name).id,
        work_date: r.date,
        status: r.status,
        check_in: r.checkIn || null,
        check_out: r.checkOut || null,
        early_flag: r.earlyFlag,
        early_minutes: r.earlyMinutes,
        overtime_hours: r.overtimeHours,
        note: r.note,
      }));

      const CHUNK = 500;
      for (let i = 0; i < payload.length; i += CHUNK) {
        const { error } = await db.from("attendance_records")
          .upsert(payload.slice(i, i + CHUNK), { onConflict: "employee_id,work_date" });
        if (error) throw error;
      }

      await loadAll();
      resetImport();
      toast(`가져오기 완료 — 근태 ${payload.length}건, 새 직원 ${newOnes.length}명`);
      document.querySelector('[data-tab="records"]').click();
    } catch (err) {
      toast(`가져오기 실패: ${err.message}`, true);
    } finally {
      btn.disabled = false;
      btn.textContent = "가져오기 적용";
    }
  });

  $("cancel-import-btn").addEventListener("click", resetImport);

  function resetImport() {
    workbook = null;
    pendingRows = null;
    $("import-file").value = "";
    $("import-result").classList.add("hidden");
    $("sheet-picker").classList.add("hidden");
  }

  // ---------- 초기화 ----------
  $("summary-month").value = currentMonth();
  document.querySelector('.auth-tab[data-mode="login"]').classList.add("active");
})();
