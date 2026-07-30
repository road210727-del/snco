(() => {
  const EMP_KEY = "attendance.employees";
  const REC_KEY = "attendance.records";

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  const load = (key) => {
    try {
      return JSON.parse(localStorage.getItem(key)) || [];
    } catch {
      return [];
    }
  };
  const save = (key, data) => localStorage.setItem(key, JSON.stringify(data));

  let employees = load(EMP_KEY);
  let records = load(REC_KEY);

  const $ = (id) => document.getElementById(id);
  const empById = (id) => employees.find((e) => e.id === id);
  const currentMonth = () => new Date().toISOString().slice(0, 7);

  // ---------- Tabs ----------
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      $(btn.dataset.tab).classList.add("active");
    });
  });

  // ---------- Employee select population ----------
  function renderEmployeeSelects() {
    const selects = [$("f-employee"), $("filter-employee")];
    selects.forEach((sel) => {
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

  // ---------- Employee management ----------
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

  $("employees-tbody").addEventListener("click", (e) => {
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
      const relatedCount = records.filter((r) => r.employeeId === delId).length;
      const msg = relatedCount > 0
        ? `${emp.name} 님을 삭제하면 연결된 근태 기록 ${relatedCount}건도 함께 삭제됩니다. 계속할까요?`
        : `${emp.name} 님을 삭제할까요?`;
      if (!confirm(msg)) return;
      employees = employees.filter((x) => x.id !== delId);
      records = records.filter((r) => r.employeeId !== delId);
      save(EMP_KEY, employees);
      save(REC_KEY, records);
      renderEmployees();
      renderRecords();
      renderSummary();
    }
  });

  $("employee-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const id = $("emp-id").value;
    const data = {
      name: $("emp-name").value.trim(),
      dept: $("emp-dept").value.trim(),
      position: $("emp-position").value.trim(),
    };
    if (!data.name) return;
    if (id) {
      Object.assign(empById(id), data);
    } else {
      employees.push({ id: uid(), ...data });
    }
    save(EMP_KEY, employees);
    resetEmployeeForm();
    renderEmployees();
  });

  $("emp-cancel-btn").addEventListener("click", resetEmployeeForm);

  function resetEmployeeForm() {
    $("employee-form").reset();
    $("emp-id").value = "";
    $("emp-cancel-btn").classList.add("hidden");
  }

  // ---------- Record form ----------
  $("f-date").value = new Date().toISOString().slice(0, 10);

  $("record-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!$("f-employee").value) {
      alert("직원을 먼저 등록하고 선택해주세요.");
      return;
    }
    const id = $("record-id").value;
    const data = {
      employeeId: $("f-employee").value,
      date: $("f-date").value,
      status: $("f-status").value,
      checkIn: $("f-checkin").value,
      checkOut: $("f-checkout").value,
      earlyFlag: $("f-early-flag").checked,
      earlyMinutes: Number($("f-early-min").value) || 0,
      overtimeHours: Number($("f-overtime").value) || 0,
      note: $("f-note").value.trim(),
    };
    if (id) {
      Object.assign(records.find((r) => r.id === id), data);
    } else {
      records.push({ id: uid(), ...data });
    }
    save(REC_KEY, records);
    resetRecordForm();
    renderRecords();
    renderSummary();
  });

  $("cancel-edit-btn").addEventListener("click", resetRecordForm);

  function resetRecordForm() {
    $("record-form").reset();
    $("record-id").value = "";
    $("f-date").value = new Date().toISOString().slice(0, 10);
    $("f-overtime").value = 0;
    $("f-early-min").value = 0;
    $("cancel-edit-btn").classList.add("hidden");
    $("submit-btn").textContent = "저장";
  }

  // ---------- Records table ----------
  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[c]));
  }

  function filteredRecords() {
    const month = $("filter-month").value;
    const empId = $("filter-employee").value;
    return records
      .filter((r) => (month ? r.date.startsWith(month) : true))
      .filter((r) => (empId ? r.employeeId === empId : true))
      .sort((a, b) => b.date.localeCompare(a.date));
  }

  function renderRecords() {
    const tbody = $("records-tbody");
    tbody.innerHTML = "";
    const rows = filteredRecords();
    rows.forEach((r) => {
      const emp = empById(r.employeeId);
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${r.date}</td>
        <td>${emp ? escapeHtml(emp.name) : "(삭제됨)"}</td>
        <td><span class="status-badge status-${r.status}">${r.status}</span></td>
        <td>${r.checkIn || "-"}</td>
        <td>${r.checkOut || "-"}</td>
        <td>${r.earlyFlag ? `예 (${r.earlyMinutes}분)` : "-"}</td>
        <td>${r.overtimeHours || 0}</td>
        <td>${escapeHtml(r.note || "-")}</td>
        <td class="row-actions">
          <button type="button" data-edit="${r.id}">수정</button>
          <button type="button" class="danger" data-del="${r.id}">삭제</button>
        </td>`;
      tbody.appendChild(tr);
    });
    $("records-empty").classList.toggle("hidden", rows.length > 0);
  }

  $("records-tbody").addEventListener("click", (e) => {
    const editId = e.target.dataset.edit;
    const delId = e.target.dataset.del;
    if (editId) {
      const r = records.find((x) => x.id === editId);
      $("record-id").value = r.id;
      $("f-employee").value = r.employeeId;
      $("f-date").value = r.date;
      $("f-status").value = r.status;
      $("f-checkin").value = r.checkIn || "";
      $("f-checkout").value = r.checkOut || "";
      $("f-early-flag").checked = r.earlyFlag;
      $("f-early-min").value = r.earlyMinutes || 0;
      $("f-overtime").value = r.overtimeHours || 0;
      $("f-note").value = r.note || "";
      $("cancel-edit-btn").classList.remove("hidden");
      $("submit-btn").textContent = "수정 저장";
      document.querySelector('[data-tab="daily"]').click();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (delId) {
      if (!confirm("이 근태 기록을 삭제할까요?")) return;
      records = records.filter((x) => x.id !== delId);
      save(REC_KEY, records);
      renderRecords();
      renderSummary();
    }
  });

  $("filter-month").addEventListener("change", renderRecords);
  $("filter-employee").addEventListener("change", renderRecords);
  $("filter-reset").addEventListener("click", () => {
    $("filter-month").value = "";
    $("filter-employee").value = "";
    renderRecords();
  });

  // ---------- Monthly summary ----------
  function renderSummary() {
    const month = $("summary-month").value || currentMonth();
    $("summary-month").value = month;
    const tbody = $("summary-tbody");
    tbody.innerHTML = "";

    const monthRecords = records.filter((r) => r.date.startsWith(month));
    const stats = new Map();
    employees.forEach((e) => stats.set(e.id, {
      name: e.name, workDays: 0, late: 0, earlyLeave: 0, absence: 0,
      vacation: 0, earlyCount: 0, earlyMinutes: 0, overtimeHours: 0,
    }));

    monthRecords.forEach((r) => {
      const s = stats.get(r.employeeId);
      if (!s) return;
      if (!["결근", "휴가"].includes(r.status)) s.workDays += 1;
      if (r.status === "지각") s.late += 1;
      if (r.status === "조퇴") s.earlyLeave += 1;
      if (r.status === "결근") s.absence += 1;
      if (r.status === "휴가") s.vacation += 1;
      if (r.earlyFlag) {
        s.earlyCount += 1;
        s.earlyMinutes += r.earlyMinutes || 0;
      }
      s.overtimeHours += r.overtimeHours || 0;
    });

    let hasRows = false;
    stats.forEach((s) => {
      hasRows = true;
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
        <td>${s.overtimeHours}</td>`;
      tbody.appendChild(tr);
    });
    $("summary-empty").classList.toggle("hidden", hasRows);
  }

  $("summary-month").addEventListener("change", renderSummary);

  // ---------- Init ----------
  $("summary-month").value = currentMonth();
  renderEmployees();
  renderRecords();
  renderSummary();
})();
